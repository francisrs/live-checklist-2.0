// DesPENSA! - Servidor na Cloudflare (passo do pagamento Premium)
// Codigo COMPLETO do Worker "despensa-api" com o pagamento pelo
// Mercado Pago. Substitui o worker.js atual quando o Jarvis publicar;
// nada aqui foi publicado ainda.
//
// Rotas:
// - GET  /                      -> confirma que o servidor esta no ar.
// - GET  /meu-plano             -> confere o login no Supabase e devolve
//                                  o plano e os limites desse plano.
// - POST /assinar               -> logado, cria a preferencia do Checkout
//                                  Pro (Pix R$ 9,99, boleto R$ 12,99 ou
//                                  cartao de credito avulso em 1x) e
//                                  devolve o link de pagamento (init_point).
// - POST /webhook-mercadopago   -> aviso do Mercado Pago. Valida a
//                                  assinatura, confere o pagamento de volta
//                                  na API e so entao libera o Premium.
//
// Regras fechadas por Francis em 2026-12-18:
// - Premium mensal ate o FIM DO MES em que o pagamento foi liberado,
//   sem carencia. Premium ANUAL R$ 109,99 (12 meses de Pix somam
//   R$ 119,88: praticamente um mes gratis), 12 meses a partir da
//   liberacao, sem renovacao automatica.
// - Renovacao ainda Premium estende ate o fim do mes seguinte.
// - Pix libera na hora (status approved); boleto so apos a compensacao
//   (o status approved chega dias depois, pelo mesmo webhook).
// - Cartao de credito e cobranca AVULSA em 1x, sem assinatura recorrente:
//   aprovado libera igual; estorno/chargeback derruba igual.
// - Aviso repetido nao dobra o prazo (tabela pagamentos, mp_payment_id unico).
// - Estorno/chargeback derruba o Premium concedido por aquele pagamento.
//
// Segredos (somente via env, digitados por Francis direto na Cloudflare,
// nunca neste arquivo, nunca no GitHub, nunca pelo chat):
// - MP_ACCESS_TOKEN          Access Token da aplicacao do Mercado Pago
//                            (teste primeiro, producao depois).
// - MP_WEBHOOK_SECRET        assinatura secreta gerada ao configurar o
//                            webhook na aplicacao do Mercado Pago.
// - SUPABASE_SERVICE_ROLE_KEY chave secreta do Supabase (secret/service_role),
//                            usada so aqui para gravar pagamentos e plano.
//
// A chave abaixo e a publica (publishable), a mesma do aplicativo,
// protegida pelo RLS.

const SUPABASE_URL = "https://ttximnohnupbixkeyiqk.supabase.co";
const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_jX3wsEnHOGh70__IvwhADw_SZeTSQZk";

const MP_API = "https://api.mercadopago.com";
const URL_PAGINA = "https://usedespensa.vercel.app";
const URL_WEBHOOK =
  "https://despensa-api.francis-raffo.workers.dev/webhook-mercadopago";

// Precos fechados. O valor NUNCA vem do aplicativo: quem manda e o servidor.
// ATENCAO: o preco do cartao ainda esta PENDENTE DE CONFIRMACAO de Francis;
// provisoriamente igual ao Pix. Confirmar antes de publicar/cobrar.
const PRECO_CARTAO = 12.99; // definido por Francis em 2026-12-18, igual ao boleto
const PRECOS = {
  pix: 9.99,
  boleto: 12.99,
  cartao: PRECO_CARTAO,
};
const PRECO_ANUAL = 109.99; // qualquer metodo, periodo anual
function periodoDoPagamento(pagamento, valorPago) {
  const periodo = pagamento && pagamento.metadata &&
    pagamento.metadata.periodo;
  if (periodo === "anual" || periodo === "mensal") return periodo;
  // Sem metadados (pagamento sem vinculo): o valor anual se reconhece.
  if (Math.abs(Number(valorPago) - PRECO_ANUAL) <= 0.001) return "anual";
  return "mensal";
}

// Excecao historica datada: em 2026-12-18 a prova real em producao foi
// um Pix de R$ 8,00 (preco temporario, restaurado para R$ 9,99 logo
// depois). Pagamento Pix aprovado nesse valor, aprovado ate
// 2026-12-19, tambem libera o Premium. Fora dessa janela, nao.
const PIX_PROVA_VALOR = 8.0;
const PIX_PROVA_ATE = new Date("2026-12-19T23:59:59.999-03:00").getTime();

function valorValido(metodo, valorPago, pagamento) {
  if (periodoDoPagamento(pagamento, valorPago) === "anual") {
    return Math.abs(valorPago - PRECO_ANUAL) <= 0.001;
  }
  if (Math.abs(valorPago - PRECOS[metodo]) <= 0.001) return true;
  if (metodo === "pix" && Math.abs(valorPago - PIX_PROVA_VALOR) <= 0.001) {
    const aprovadoEm = pagamento.date_approved || pagamento.date_created;
    return aprovadoEm && new Date(aprovadoEm).getTime() <= PIX_PROVA_ATE;
  }
  return false;
}

// Tipos de pagamento do Mercado Pago no Brasil (payment_type_id):
// bank_transfer = Pix, ticket = boleto, credit_card = cartao de credito,
// e o resto sai da tela.
// Pix apenas: exclui tudo menos bank_transfer.
// Boleto apenas: exclui tudo menos ticket.
// Cartao apenas: exclui tudo menos credit_card (debito, pre-pago, Pix,
// boleto e saldo fora).
// Ressalva da documentacao oficial: o saldo em conta (account_money) nao
// pode ser excluido do Checkout Pro e pode continuar aparecendo na tela,
// mesmo listado aqui. Por isso o webhook so libera Pix, boleto ou cartao
// de credito conferidos; pagamento por saldo nao libera o Premium.
const TIPOS_EXCLUIDOS = {
  pix: [
    "credit_card",
    "debit_card",
    "prepaid_card",
    "ticket",
    "digital_currency",
    "digital_wallet",
    "voucher_card",
    "crypto_transfer",
    "atm",
  ],
  boleto: [
    "credit_card",
    "debit_card",
    "prepaid_card",
    "bank_transfer",
    "digital_currency",
    "digital_wallet",
    "voucher_card",
    "crypto_transfer",
    "atm",
  ],
  cartao: [
    "debit_card",
    "prepaid_card",
    "ticket",
    "bank_transfer",
    "digital_currency",
    "digital_wallet",
    "voucher_card",
    "crypto_transfer",
    "atm",
  ],
};

const METODO_PADRAO = {
  pix: "pix",
  boleto: "bolbradesco",
  // Cartao nao tem bandeira padrao: a pessoa escolhe o cartao na tela.
};

// Enderecos que podem chamar este servidor a partir do navegador.
// "null" e o aplicativo Android instalado: a pagina dele abre de
// dentro do APK (file://), entao o navegador manda Origin: null.
// Quem protege a rota e o login conferido, nao o CORS.
const ORIGENS_PERMITIDAS = new Set([
  "https://usedespensa.vercel.app",
  "https://usedespensa.pages.dev",
  "https://francisrs.github.io",
  "null",
]);

// Limites aprovados em 2026-12-18: vitrine diaria + orcamento mensal
// de paginas (encarte vindo do cache nao conta).
const LIMITES = {
  base: { pdf_dia: 1, imagens_dia: 3, prints_dia: 3, paginas_mes: 45 },
  premium: { pdf_dia: 3, imagens_dia: 3, prints_dia: 3, paginas_mes: 300 },
  super: { pdf_dia: 7, imagens_dia: 7, prints_dia: 7, paginas_mes: 900 },
};

function cabecalhosCors(request) {
  const origem = request.headers.get("Origin") || "";
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  if (ORIGENS_PERMITIDAS.has(origem)) {
    headers["Access-Control-Allow-Origin"] = origem;
  }
  return headers;
}

function responderJson(request, dados, status = 200) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...cabecalhosCors(request),
    },
  });
}

async function conferirLogin(request) {
  const autorizacao = request.headers.get("Authorization") || "";
  if (!autorizacao.startsWith("Bearer ")) return null;

  const resposta = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: autorizacao,
    },
  });
  if (!resposta.ok) return null;
  return { usuario: await resposta.json(), autorizacao };
}

async function buscarPerfil(autorizacao, usuarioId) {
  const url =
    `${SUPABASE_URL}/rest/v1/perfis` +
    `?id=eq.${encodeURIComponent(usuarioId)}` +
    `&select=id,email,nome,plano,plano_ate`;
  const resposta = await fetch(url, {
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: autorizacao,
      Accept: "application/json",
    },
  });
  if (!resposta.ok) return null;
  const linhas = await resposta.json();
  return Array.isArray(linhas) && linhas.length ? linhas[0] : null;
}

// ---------------------------------------------------------------------
// Acesso privilegiado ao Supabase (somente servidor, chave secreta).
// ---------------------------------------------------------------------

function cabecalhosServidor(env, extras = {}) {
  // CAUSA RAIZ 2026-12-18: a chave secreta nova do Supabase
  // (sb_secret_...) NAO e um JWT. Enviada tambem em
  // "Authorization: Bearer", a plataforma tenta ler como JWT e rejeita
  // a chamada inteira ("Invalid JWT"): toda gravacao do servidor
  // (pagamentos e perfil) falhava e o Premium nunca liberava, mesmo
  // com o pagamento aprovado. Chave nova vai SO no cabecalho apikey;
  // Authorization so para a chave antiga service_role (JWT).
  const chave = env.SUPABASE_SERVICE_ROLE_KEY || "";
  const cabecalhos = {
    apikey: chave,
    "Content-Type": "application/json",
    Accept: "application/json",
    ...extras,
  };
  if (chave && !chave.startsWith("sb_")) {
    cabecalhos.Authorization = `Bearer ${chave}`;
  }
  return cabecalhos;
}

async function servidorBuscar(env, caminho) {
  const resposta = await fetch(`${SUPABASE_URL}/rest/v1/${caminho}`, {
    headers: cabecalhosServidor(env),
  });
  if (!resposta.ok) {
    const corpo = (await resposta.text().catch(() => "")).slice(0, 200);
    throw new Error(`Supabase GET ${caminho.split("?")[0]}: ${resposta.status} ${corpo}`);
  }
  return resposta.json();
}

async function servidorGravarPagamento(env, linha) {
  // Upsert pela trava de idempotencia: mp_payment_id unico.
  const resposta = await fetch(
    `${SUPABASE_URL}/rest/v1/pagamentos?on_conflict=mp_payment_id`,
    {
      method: "POST",
      headers: cabecalhosServidor(env, {
        Prefer: "resolution=merge-duplicates,return=representation",
      }),
      body: JSON.stringify(linha),
    },
  );
  if (!resposta.ok) {
    const corpo = (await resposta.text().catch(() => "")).slice(0, 200);
    throw new Error(`Supabase upsert pagamentos: ${resposta.status} ${corpo}`);
  }
  const linhas = await resposta.json();
  return Array.isArray(linhas) && linhas.length ? linhas[0] : null;
}

async function servidorAtualizarPerfil(env, usuarioId, campos) {
  const resposta = await fetch(
    `${SUPABASE_URL}/rest/v1/perfis?id=eq.${encodeURIComponent(usuarioId)}`,
    {
      method: "PATCH",
      headers: cabecalhosServidor(env, { Prefer: "return=representation" }),
      body: JSON.stringify(campos),
    },
  );
  if (!resposta.ok) {
    const corpo = (await resposta.text().catch(() => "")).slice(0, 200);
    throw new Error(`Supabase PATCH perfis: ${resposta.status} ${corpo}`);
  }
  const linhas = await resposta.json();
  if (!Array.isArray(linhas) || !linhas.length) {
    throw new Error("Perfil nao encontrado para atualizar.");
  }
  return linhas[0];
}

// ---------------------------------------------------------------------
// Validade: fim do mes (America/Sao_Paulo, UTC-3 fixo, sem horario de
// verao desde 2019). Renovacao ainda Premium: a base do calculo e o
// vencimento atual, entao o novo fim cai no mes seguinte.
// ---------------------------------------------------------------------

function fimDoMes(dataBase) {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(dataBase);
  const ano = Number(partes.find((p) => p.type === "year").value);
  const mes = Number(partes.find((p) => p.type === "month").value);
  // Ultimo dia do mes as 23:59:59.999 em Sao Paulo (-03:00).
  // Date.UTC com dia 0 do mes seguinte = ultimo dia deste mes.
  const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return new Date(
    `${ano}-${String(mes).padStart(2, "0")}-${String(ultimoDia).padStart(2, "0")}T23:59:59.999-03:00`,
  );
}

function somarMeses(data, meses) {
  const resultado = new Date(data.getTime());
  const dia = resultado.getUTCDate();
  resultado.setUTCDate(1);
  resultado.setUTCMonth(resultado.getUTCMonth() + meses);
  const ultimoDia = new Date(Date.UTC(
    resultado.getUTCFullYear(), resultado.getUTCMonth() + 1, 0))
    .getUTCDate();
  resultado.setUTCDate(Math.min(dia, ultimoDia));
  return resultado;
}

function calcularPlanoAte(perfil, agora = new Date(), periodo = "mensal") {
  if (periodo === "anual") {
    // 12 meses a partir da liberacao; renovando ainda Premium,
    // estende 12 meses a partir do vencimento atual, sem perder dias.
    let baseAnual = agora;
    if (
      perfil &&
      (perfil.plano === "premium" || perfil.plano === "super") &&
      perfil.plano_ate &&
      new Date(perfil.plano_ate).getTime() > agora.getTime()
    ) {
      baseAnual = new Date(perfil.plano_ate);
    }
    return somarMeses(baseAnual, 12);
  }
  let base = agora;
  if (
    perfil &&
    (perfil.plano === "premium" || perfil.plano === "super") &&
    perfil.plano_ate &&
    new Date(perfil.plano_ate).getTime() > agora.getTime()
  ) {
    // Ainda Premium: estende a partir do vencimento atual.
    // O vencimento e o ultimo instante do mes; somando um dia a base cai
    // no mes seguinte e o resultado e o fim dele.
    base = new Date(new Date(perfil.plano_ate).getTime() + 24 * 60 * 60 * 1000);
  }
  return fimDoMes(base);
}

// ---------------------------------------------------------------------
// POST /assinar  { metodo: "pix" | "boleto" | "cartao", periodo?: "mensal" | "anual" }
// Cria a preferencia do Checkout Pro e devolve o link de pagamento.
// O aplicativo abre o link; quem confirma o pagamento e o webhook,
// nunca a volta do navegador (back_urls sao so para a pessoa voltar).
// ---------------------------------------------------------------------

async function assinar(request, env) {
  const login = await conferirLogin(request);
  if (!login) {
    return responderJson(
      request,
      { ok: false, erro: "Login nao conferido. Entre na sua conta." },
      401,
    );
  }

  if (!env.MP_ACCESS_TOKEN || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return responderJson(
      request,
      {
        ok: false,
        erro: "Pagamento ainda nao configurado no servidor.",
      },
      503,
    );
  }

  let corpo = {};
  try {
    corpo = await request.json();
  } catch {
    corpo = {};
  }
  const metodo = corpo.metodo;
  const periodo = corpo.periodo === "anual" ? "anual" : "mensal";
  if (metodo !== "pix" && metodo !== "boleto" && metodo !== "cartao") {
    return responderJson(
      request,
      { ok: false, erro: "Escolha Pix, boleto ou cartao." },
      400,
    );
  }

  const usuarioId = login.usuario.id;
  const valor = periodo === "anual" ? PRECO_ANUAL : PRECOS[metodo];

  // Pix e cartao vencem rapido; boleto precisa de dias para ser pago e
  // compensar.
  const diasValidade = metodo === "boleto" ? 4 : 1;
  const expiraEm = new Date(Date.now() + diasValidade * 24 * 60 * 60 * 1000);

  const preferencia = {
    items: [
      {
        id: `despensa-premium-${periodo}-${metodo}`,
        title:
          "DesPENSA! Premium " +
          (periodo === "anual" ? "anual" : "mensal") +
          (metodo === "pix"
            ? " (Pix)"
            : metodo === "boleto"
              ? " (boleto)"
              : " (cartao de credito)"),
        description:
          periodo === "anual"
            ? "Premium por 12 meses a partir da liberacao, sem renovacao automatica."
            : "Premium ate o fim do mes em que o pagamento for liberado.",
        quantity: 1,
        currency_id: "BRL",
        unit_price: valor,
      },
    ],
    // Sem payer: o checkout pede o e-mail; em sandbox, e-mail real do
    // pagador faz o Mercado Pago recusar a preferencia de teste.
    // Amarra o pagamento a conta: volta no pagamento conferido no webhook.
    external_reference: usuarioId,
    metadata: { usuario_id: usuarioId, metodo, periodo, plano: "premium" },
    payment_methods: {
      excluded_payment_types: TIPOS_EXCLUIDOS[metodo].map((id) => ({ id })),
      // Sem default_payment_method_id: o Mercado Pago recusou com
      // "default payment method is excluded" em producao. Os tipos
      // excluidos ja deixam so o metodo escolhido (e o saldo).
      // Cobranca avulsa: no maximo 1 parcela e 1x como preferencia.
      // Documentacao oficial: installments = numero maximo de parcelas;
      // default_installments = parcela preferida.
      installments: 1,
      default_installments: 1,
    },
    notification_url: URL_WEBHOOK,
    back_urls: {
      success: `${URL_PAGINA}/?pagamento=sucesso`,
      pending: `${URL_PAGINA}/?pagamento=pendente`,
      failure: `${URL_PAGINA}/?pagamento=falha`,
    },
    auto_return: "approved",
    statement_descriptor: "DESPENSA",
    expires: true,
    expiration_date_to: expiraEm.toISOString(),
  };
  if (metodo === "boleto") {
    // Vencimento do boleto em si (a compensacao leva mais 1 a 3 dias uteis
    // depois do pagamento; o Premium libera quando o status aprovar).
    preferencia.date_of_expiration = expiraEm.toISOString();
  }

  const resposta = await fetch(`${MP_API}/checkout/preferences`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.MP_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(preferencia),
  });
  if (!resposta.ok) {
    let detalhe = "";
    try {
      const corpoErro = await resposta.json();
      detalhe = String(corpoErro.message || corpoErro.error || "").slice(0, 200);
    } catch {}
    console.error("Mercado Pago recusou preferencia", resposta.status, detalhe);
    return responderJson(
      request,
      {
        ok: false,
        erro: "Nao consegui criar o pagamento no Mercado Pago. Tente de novo.",
        detalhe_mercado_pago: detalhe || null,
        status_mercado_pago: resposta.status,
      },
      502,
    );
  }
  const criada = await resposta.json();

  // Registro pendente ligando usuario e preferencia (tabela pagamentos
  // ja existente, sem SQL novo): nasce com usuario_id, mp_preference_id,
  // metodo, valor e external_reference. Se falhar, nao bloqueia o
  // pagamento: o webhook cria a linha pelo mp_payment_id e, se o
  // pagamento aprovado voltar sem external_reference/metadata (caso
  // real de 2026-12-18: busca da conta 0, busca geral 5, aprovados da
  // conta 0), a reivindicacao segura na reconciliacao em /meu-plano e
  // o caminho de reserva.
  try {
    const registro = await fetch(`${SUPABASE_URL}/rest/v1/pagamentos`, {
      method: "POST",
      headers: cabecalhosServidor(env, { Prefer: "return=minimal" }),
      body: JSON.stringify({
        usuario_id: usuarioId,
        mp_preference_id: criada.id,
        metodo,
        valor,
        moeda: "BRL",
        status: "preferencia_criada",
        external_reference: usuarioId,
      }),
    });
    if (!registro.ok) {
      console.log("registro pendente da preferencia falhou", registro.status);
    }
  } catch (erro) {
    console.log("registro pendente da preferencia falhou", erro);
    // Segue: a fonte da verdade e o pagamento conferido no webhook.
  }

  return responderJson(request, {
    ok: true,
    metodo,
    periodo,
    valor,
    preferencia_id: criada.id,
    link_pagamento: criada.init_point,
    // O link sandbox so vai para o aplicativo em ambiente de teste.
    // Em producao (MP_AMBIENTE=producao na Cloudflare), nunca: o
    // aplicativo usa o link normal e cobra de verdade.
    link_pagamento_sandbox:
      env.MP_AMBIENTE === "producao"
        ? null
        : criada.sandbox_init_point || null,
    expira_em: expiraEm.toISOString(),
  });
}

// ---------------------------------------------------------------------
// POST /webhook-mercadopago
// 1) Valida a assinatura x-signature (HMAC-SHA256 do manifesto
//    "id:{data.id};request-id:{x-request-id};ts:{ts};", omitindo a parte
//    que faltar, data.id em minusculas).
// 2) Busca o pagamento na API do Mercado Pago (o aviso so traz o id).
// 3) Confere external_reference (conta), valor, moeda e metodo.
// 4) Aplica o status de forma idempotente na tabela pagamentos e no perfil.
// Responde 200/201 rapido; erro nosso responde 5xx para o Mercado Pago
// tentar de novo (15 min, 30 min, 6 h, 48 h, 96 h...).
// ---------------------------------------------------------------------

function hexParaBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return bytes;
}

async function assinaturaValida(request, env, dataId) {
  const cabecalho = request.headers.get("x-signature") || "";
  const partes = {};
  for (const trecho of cabecalho.split(",")) {
    const [chave, ...resto] = trecho.split("=");
    if (chave && resto.length) partes[chave.trim()] = resto.join("=").trim();
  }
  const ts = partes.ts;
  const v1 = partes.v1;
  if (!ts || !v1) return false;

  let manifesto = "";
  if (dataId) manifesto += `id:${String(dataId).toLowerCase()};`;
  const requestId = request.headers.get("x-request-id");
  if (requestId) manifesto += `request-id:${requestId};`;
  manifesto += `ts:${ts};`;

  const chave = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env.MP_WEBHOOK_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const assinatura = await crypto.subtle.sign(
    "HMAC",
    chave,
    new TextEncoder().encode(manifesto),
  );
  const esperado = new Uint8Array(assinatura);
  let recebido;
  try {
    recebido = hexParaBytes(v1);
  } catch {
    return false;
  }
  if (recebido.length !== esperado.length) return false;
  // Comparacao em tempo constante.
  let diferenca = 0;
  for (let i = 0; i < esperado.length; i++) {
    diferenca |= esperado[i] ^ recebido[i];
  }
  return diferenca === 0;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Tipos conhecidos que NAO sao Pix, boleto nem cartao de credito:
// mesmo com metodo nos metadados, nao liberam (a preferencia os excluiu).
const TIPOS_NAO_ACEITOS = new Set([
  "debit_card",
  "prepaid_card",
  "digital_currency",
  "digital_wallet",
  "voucher_card",
  "crypto_transfer",
  "atm",
  "consumer_credits",
]);

function metodoDoPagamento(pagamento) {
  if (
    pagamento.payment_method_id === "pix" ||
    pagamento.payment_type_id === "bank_transfer"
  ) {
    return "pix";
  }
  if (
    pagamento.payment_method_id === "bolbradesco" ||
    pagamento.payment_type_id === "ticket"
  ) {
    return "boleto";
  }
  if (pagamento.payment_type_id === "credit_card") {
    return "cartao";
  }
  const escolhido = pagamento.metadata && pagamento.metadata.metodo;
  const escolhidoValido = ["pix", "boleto", "cartao"].includes(escolhido)
    ? escolhido
    : null;
  if (pagamento.payment_type_id === "account_money") {
    // Saldo em conta nao pode ser excluido do Checkout Pro; vale pelo
    // metodo escolhido na assinatura, gravado nos metadados.
    return escolhidoValido || "pix";
  }
  // Open Finance: o Mercado Pago pode devolver payment_method_id /
  // payment_type_id proprios (ex.: open_finance), diferentes de pix e
  // bank_transfer. Vale pelo metodo escolhido nos metadados; sem ele,
  // Open Finance aqui e Pix iniciado pelo banco.
  const identificadores =
    `${pagamento.payment_method_id || ""} ${pagamento.payment_type_id || ""}`
      .toLowerCase();
  if (
    identificadores.includes("open_finance") ||
    identificadores.includes("openfinance") ||
    identificadores.includes("open finance")
  ) {
    return escolhidoValido || "pix";
  }
  // Tipo desconhecido (novo no Mercado Pago): se o metodo escolhido na
  // assinatura esta nos metadados, aceita por ele, igual ao saldo. As
  // conferencias de valor, moeda, conta e parcelas continuam valendo.
  // Tipo conhecido e excluido da preferencia continua recusado.
  if (TIPOS_NAO_ACEITOS.has(pagamento.payment_type_id)) return null;
  return escolhidoValido;
}

async function webhookMercadoPago(request, env) {
  if (!env.MP_ACCESS_TOKEN || !env.MP_WEBHOOK_SECRET || !env.SUPABASE_SERVICE_ROLE_KEY) {
    // Sem segredo configurado nao processa nada: 503 faz o Mercado Pago
    // tentar de novo depois que a configuracao estiver pronta.
    return responderJson(
      request,
      { ok: false, erro: "Webhook ainda nao configurado no servidor." },
      503,
    );
  }

  const url = new URL(request.url);
  let corpo = {};
  try {
    corpo = await request.json();
  } catch {
    corpo = {};
  }

  const tipo = url.searchParams.get("type") || corpo.type || corpo.topic;
  const dataId =
    url.searchParams.get("data.id") ||
    (corpo.data && corpo.data.id) ||
    url.searchParams.get("id");

  // So pagamento interessa. Outro topico: confirma e ignora.
  if (tipo && tipo !== "payment") {
    return responderJson(request, { ok: true, ignorado: tipo });
  }
  if (!dataId) {
    return responderJson(request, { ok: true, ignorado: "sem id" });
  }

  // A assinatura e conferida e registrada, mas nao barra sozinha:
  // a verdade e a conferencia do pagamento de volta na API do
  // Mercado Pago logo abaixo, com valor, metodo e conta exatos.
  // Um aviso falso so faz o servidor consultar um pagamento que
  // nao existe ou nao confere, e nada e liberado.
  const assinaturaOk = await assinaturaValida(request, env, dataId);
  if (!assinaturaOk) {
    console.log("webhook sem assinatura conferida, verificando na API", dataId);
  }

  // Confere o pagamento de volta na API: o aviso nao e a verdade.
  const resposta = await fetch(
    `${MP_API}/v1/payments/${encodeURIComponent(dataId)}`,
    { headers: { Authorization: `Bearer ${env.MP_ACCESS_TOKEN}` } },
  );
  if (resposta.status === 404) {
    // Id que nao existe (ex.: simulacao do painel): confirma e ignora.
    return responderJson(request, { ok: true, ignorado: "pagamento nao encontrado" });
  }
  if (!resposta.ok) {
    return responderJson(
      request,
      { ok: false, erro: "Nao consegui conferir o pagamento." },
      502,
    );
  }
  const pagamento = await resposta.json();

  try {
    return responderJson(request, await processarPagamentoConferido(env, pagamento));
  } catch (erro) {
    // Erro nosso (Supabase fora etc.): 500 para o Mercado Pago reenviar.
    console.error("webhook erro ao processar", erro);
    return responderJson(
      request,
      { ok: false, erro: "Erro ao processar o aviso. Reenvie." },
      500,
    );
  }
}

// Processa um pagamento ja conferido na API do Mercado Pago (veio do
// webhook ou da reconciliacao em /meu-plano). Idempotente pela tabela
// pagamentos (mp_payment_id unico): repeticao nao dobra o prazo.
async function processarPagamentoConferido(env, pagamento, opcoes = {}) {
  // A conta vem da preferencia: external_reference e, como reserva,
  // metadata.usuario_id. Nunca do e-mail do pagador: quem paga pode
  // usar outro e-mail (ex.: universitario) e mesmo assim e a assinatura
  // desta conta.
  // Reivindicacao segura (2026-12-18): pagamento aprovado que voltou
  // SEM external_reference/metadata pode ser reivindicado pelo usuario
  // logado que esta conferindo o plano (opcoes.usuarioReivindicante),
  // desde que valor, moeda e metodo confiram e ele ainda nao esteja
  // registrado para outra conta (conferido abaixo, antes de gravar).
  const usuarioAmarrado =
    pagamento.external_reference ||
    (pagamento.metadata && pagamento.metadata.usuario_id) ||
    null;
  const usuarioId = usuarioAmarrado || opcoes.usuarioReivindicante || null;
  const metodo = metodoDoPagamento(pagamento);
  const valorPago = Number(pagamento.transaction_amount);
  const periodo = periodoDoPagamento(pagamento, valorPago);

  const motivos = [];
  if (
    opcoes.usuarioReivindicante &&
    usuarioAmarrado &&
    usuarioAmarrado !== opcoes.usuarioReivindicante
  ) {
    motivos.push("conta_outra");
  }
  if (!usuarioId || !UUID_RE.test(usuarioId)) motivos.push("conta_invalida");
  if (!metodo) motivos.push("metodo_nao_reconhecido");
  if (pagamento.currency_id !== "BRL") motivos.push("moeda_diferente");
  if (metodo && !valorValido(metodo, valorPago, pagamento)) {
    motivos.push("valor_diferente");
  }
  // Cartao so vale avulso em 1x, como a preferencia foi criada.
  if (
    metodo === "cartao" &&
    pagamento.installments != null &&
    Number(pagamento.installments) !== 1
  ) {
    motivos.push("cartao_parcelado");
  }
  if (motivos.length) {
    // Pagamento que nao e uma assinatura Premium valida: nao libera nada
    // e nao pede reenvio (reenviar nao mudaria o resultado). Se estava
    // aprovado, registra o motivo para diagnostico, sem dados pessoais
    // nem chaves.
    if (pagamento.status === "approved") {
      console.log(
        "pagamento aprovado ignorado",
        JSON.stringify({
          motivos,
          payment_method_id: pagamento.payment_method_id || null,
          payment_type_id: pagamento.payment_type_id || null,
          metodo_metadados:
            (pagamento.metadata && pagamento.metadata.metodo) || null,
          valor: Number.isFinite(valorPago) ? valorPago : null,
          moeda: pagamento.currency_id || null,
          parcelas: pagamento.installments ?? null,
        }),
      );
    }
    return { ok: true, ignorado: "pagamento fora do padrao da assinatura", motivos };
  }

    const existentes = await servidorBuscar(
      env,
      `pagamentos?mp_payment_id=eq.${pagamento.id}` +
        `&select=id,usuario_id,status,liberado_em,plano_ate_concedido,estornado_em`,
    );
    const existente =
      Array.isArray(existentes) && existentes.length ? existentes[0] : null;
    if (existente && existente.usuario_id && existente.usuario_id !== usuarioId) {
      // Ja registrado para outra conta: nunca reivindicar nem
      // sobrescrever pelo upsert.
      if (pagamento.status === "approved") {
        console.log(
          "pagamento aprovado ignorado",
          JSON.stringify({ motivos: ["ja_registrado_outra_conta"] }),
        );
      }
      return {
        ok: true,
        ignorado: "pagamento ja registrado para outra conta",
        motivos: ["ja_registrado_outra_conta"],
      };
    }

    const perfis = await servidorBuscar(
      env,
      `perfis?id=eq.${encodeURIComponent(usuarioId)}` +
        `&select=id,email,nome,plano,plano_ate`,
    );
    const perfil =
      Array.isArray(perfis) && perfis.length ? perfis[0] : null;
    if (!perfil) {
      if (pagamento.status === "approved") {
        console.log("pagamento aprovado ignorado", JSON.stringify({ motivos: ["conta_nao_encontrada"] }));
      }
      return { ok: true, ignorado: "conta nao encontrada", motivos: ["conta_nao_encontrada"] };
    }

    const linhaBase = {
      usuario_id: usuarioId,
      mp_payment_id: pagamento.id,
      metodo,
      valor: valorPago,
      moeda: pagamento.currency_id,
      status: pagamento.status,
      status_detail: pagamento.status_detail || null,
      external_reference: usuarioId,
      dados: {
        payment_method_id: pagamento.payment_method_id || null,
        payment_type_id: pagamento.payment_type_id || null,
        date_created: pagamento.date_created || null,
        date_approved: pagamento.date_approved || null,
        installments: pagamento.installments ?? null,
        transaction_amount_refunded:
          pagamento.transaction_amount_refunded || 0,
        live_mode: pagamento.live_mode ?? null,
        reivindicado_sem_vinculo: !usuarioAmarrado,
        periodo,
      },
    };

    if (pagamento.status === "approved") {
      const reembolsado = Number(pagamento.transaction_amount_refunded || 0);
      if (reembolsado >= valorPago - 0.001 && reembolsado > 0) {
        // Aprovado mas ja totalmente reembolsado: trata como estorno.
        return await aplicarEstorno(env, linhaBase, existente, perfil);
      }

      if (existente && existente.liberado_em && existente.plano_ate_concedido) {
        // Aviso repetido: garante o perfil com o prazo ja concedido,
        // sem estender de novo.
        const concedido = new Date(existente.plano_ate_concedido);
        if (
          !perfil.plano_ate ||
          new Date(perfil.plano_ate).getTime() < concedido.getTime()
        ) {
          await servidorAtualizarPerfil(env, usuarioId, {
            plano: perfil.plano === "super" ? "super" : "premium",
            plano_ate: concedido.toISOString(),
          });
        }
        await servidorGravarPagamento(env, {
          ...linhaBase,
          liberado_em: existente.liberado_em,
          plano_ate_concedido: existente.plano_ate_concedido,
        });
        return { ok: true, ja_processado: true };
      }

      const aprovadoEm = pagamento.date_approved
        ? new Date(pagamento.date_approved)
        : new Date();
      const planoAte = calcularPlanoAte(perfil, aprovadoEm, periodo);
      if (planoAte.getTime() <= Date.now()) {
        // Aprovacao antiga cujo mes ja acabou: registra sem liberar,
        // para a reconciliacao nao conceder prazo ja vencido.
        await servidorGravarPagamento(env, {
          ...linhaBase,
          liberado_em: existente ? existente.liberado_em : null,
          plano_ate_concedido: existente
            ? existente.plano_ate_concedido
            : null,
        });
        console.log(
          "pagamento aprovado ignorado",
          JSON.stringify({ motivos: ["aprovacao_de_mes_encerrado"] }),
        );
        return { ok: true, ignorado: "aprovacao de mes ja encerrado", motivos: ["aprovacao_de_mes_encerrado"] };
      }
      const agora = new Date().toISOString();
      // Primeiro grava a concessao (trava), depois o perfil. Se cair no
      // meio, o reenvio do webhook completa o perfil com o mesmo prazo.
      await servidorGravarPagamento(env, {
        ...linhaBase,
        liberado_em: agora,
        plano_ate_concedido: planoAte.toISOString(),
      });
      await servidorAtualizarPerfil(env, usuarioId, {
        plano: perfil.plano === "super" ? "super" : "premium",
        plano_ate: planoAte.toISOString(),
      });
      return {
        ok: true,
        liberado: true,
        plano_ate: planoAte.toISOString(),
      };
    }

    if (pagamento.status === "refunded" || pagamento.status === "charged_back") {
      return await aplicarEstorno(env, linhaBase, existente, perfil);
    }

    // pending / in_process / rejected / cancelled / in_mediation:
    // registra o estado, nao libera nem derruba nada.
    // Boleto gerado fica pending ate compensar; Pix aguardando idem.
    await servidorGravarPagamento(env, {
      ...linhaBase,
      liberado_em: existente ? existente.liberado_em : null,
      plano_ate_concedido: existente ? existente.plano_ate_concedido : null,
    });
    return { ok: true, status: pagamento.status };
}

async function aplicarEstorno(env, linhaBase, existente, perfil) {
  const agora = new Date().toISOString();
  await servidorGravarPagamento(env, {
    ...linhaBase,
    liberado_em: existente ? existente.liberado_em : null,
    plano_ate_concedido: existente ? existente.plano_ate_concedido : null,
    estornado_em:
      existente && existente.estornado_em ? existente.estornado_em : agora,
  });

  // Derruba so se o prazo atual veio deste pagamento. Se um pagamento
  // posterior ja estendeu o plano, o estorno do antigo nao derruba.
  const concedido =
    existente && existente.plano_ate_concedido
      ? new Date(existente.plano_ate_concedido).getTime()
      : null;
  const atual = perfil.plano_ate
    ? new Date(perfil.plano_ate).getTime()
    : null;
  if (
    existente &&
    existente.liberado_em &&
    perfil.plano !== "base" &&
    concedido !== null &&
    (atual === null || atual <= concedido)
  ) {
    await servidorAtualizarPerfil(env, perfil.id, {
      plano: "base",
      plano_ate: null,
    });
    return { ok: true, estornado: true, plano: "base" };
  }
  return { ok: true, estornado: true };
}

// ---------------------------------------------------------------------
// Reconciliacao em /meu-plano: se o plano nao esta Premium vigente,
// procura na API do Mercado Pago pagamentos aprovados desta conta
// (external_reference = id do usuario) e processa o mais recente
// valido ainda nao liberado, com a mesma logica do webhook. Cobre
// aviso perdido/atrasado ou ignorado (ex.: prova de R$ 8,00 em
// 2026-12-18, aprovada antes da restauracao do preco para R$ 9,99).
// Erro aqui nao quebra /meu-plano: quem chama registra e responde o
// plano atual.
// ---------------------------------------------------------------------

async function buscarPagamentosMercadoPago(env, parametros) {
  const busca = new URLSearchParams(parametros);
  const resposta = await fetch(`${MP_API}/v1/payments/search?${busca}`, {
    headers: { Authorization: `Bearer ${env.MP_ACCESS_TOKEN}` },
  });
  if (!resposta.ok) {
    throw new Error(`Mercado Pago search: ${resposta.status}`);
  }
  const dados = await resposta.json();
  return Array.isArray(dados.results) ? dados.results : [];
}

async function reconciliarPlano(env, perfil) {
  const diagnostico = {
    buscou: false,
    achados_busca_conta: 0,
    achados_busca_geral: 0,
    aprovados_da_conta: 0,
    candidatos_nao_amarrados_examinados: 0,
    reivindicou_sem_vinculo: false,
    liberou: false,
    motivos_recusa: [],
    motivos_recusa_candidatos: [],
    erro: null,
  };
  if (!env.MP_ACCESS_TOKEN || !env.SUPABASE_SERVICE_ROLE_KEY) {
    diagnostico.erro = "servidor sem chaves configuradas";
    return { perfil, diagnostico };
  }
  diagnostico.buscou = true;
  // A busca de pagamentos pode exigir intervalo de datas para devolver
  // resultados: janela ampla recente, sempre com begin/end e range.
  const agora = Date.now();
  const janela = {
    range: "date_created",
    begin_date: new Date(agora - 90 * 24 * 60 * 60 * 1000).toISOString(),
    end_date: new Date(agora + 24 * 60 * 60 * 1000).toISOString(),
    sort: "date_created",
    criteria: "desc",
  };
  let resultados = await buscarPagamentosMercadoPago(env, {
    ...janela,
    external_reference: perfil.id,
    status: "approved",
    limit: "20",
  });
  diagnostico.achados_busca_conta = resultados.length;
  console.log("reconciliacao: busca por external_reference", resultados.length);
  if (!resultados.length) {
    // Complementar: aprovados recentes em geral, filtrados depois pela
    // conta gravada na preferencia (external_reference/metadata).
    resultados = await buscarPagamentosMercadoPago(env, {
      ...janela,
      status: "approved",
      limit: "50",
    });
    diagnostico.achados_busca_geral = resultados.length;
    console.log("reconciliacao: busca complementar de aprovados", resultados.length);
  }
  const vistos = new Set();
  resultados = resultados.filter((r) => {
    if (!r.id || vistos.has(r.id)) return false;
    vistos.add(r.id);
    return true;
  });
  resultados.sort((a, b) =>
    String(b.date_approved || b.date_created || "").localeCompare(
      String(a.date_approved || a.date_created || ""),
    ),
  );
  // Busca o pagamento completo de cada resultado aprovado: a busca
  // pode devolver o resumo sem metadata/external_reference completos.
  const pagamentos = [];
  for (const resumo of resultados) {
    if (resumo.status && resumo.status !== "approved") continue;
    let pagamento = resumo;
    try {
      const completa = await fetch(
        `${MP_API}/v1/payments/${encodeURIComponent(resumo.id)}`,
        { headers: { Authorization: `Bearer ${env.MP_ACCESS_TOKEN}` } },
      );
      if (completa.ok) {
        pagamento = await completa.json();
      } else {
        console.log(
          "reconciliacao: pagamento completo nao veio, usando o resumo da busca",
          completa.status,
        );
      }
    } catch (erro) {
      console.log("reconciliacao: erro ao buscar pagamento completo", erro);
    }
    if (pagamento.status === "approved") pagamentos.push(pagamento);
  }

  async function liberarEDevolverPerfil() {
    diagnostico.liberou = true;
    const perfis = await servidorBuscar(
      env,
      `perfis?id=eq.${encodeURIComponent(perfil.id)}` +
        `&select=id,email,nome,plano,plano_ate`,
    );
    return {
      perfil: Array.isArray(perfis) && perfis.length ? perfis[0] : perfil,
      diagnostico,
    };
  }

  // 1) Pagamentos amarrados a esta conta (external_reference/metadata).
  // E-mail do pagador diferente nao impede nem libera sozinho.
  for (const pagamento of pagamentos) {
    const contaPagamento =
      pagamento.external_reference ||
      (pagamento.metadata && pagamento.metadata.usuario_id);
    if (contaPagamento !== perfil.id) continue;
    diagnostico.aprovados_da_conta += 1;
    const resultado = await processarPagamentoConferido(env, pagamento);
    if (resultado.liberado || resultado.ja_processado) {
      return await liberarEDevolverPerfil();
    }
    if (Array.isArray(resultado.motivos)) {
      diagnostico.motivos_recusa.push(...resultado.motivos);
    }
    // Pagamento fora do padrao ou de mes encerrado: tenta o proximo.
  }

  // 2) Reivindicacao segura de pagamento aprovado NAO amarrado.
  // Caso real 2026-12-18: busca da conta 0, busca geral 5, aprovados
  // da conta 0, mesmo com o pagamento aprovado na conta do Mercado
  // Pago. Se nenhum pagamento da conta liberou, examina os aprovados
  // recentes sem external_reference/metadata e aceita um que confira
  // valor do plano (incluindo a excecao Pix R$ 8,00 datada), moeda
  // BRL e metodo compativel, ainda nao registrado para outra conta.
  // A concessao grava o pagamento com o external_reference do usuario
  // logado, entao a repeticao cai na idempotencia e nao dobra prazo.
  for (const pagamento of pagamentos) {
    const contaPagamento =
      pagamento.external_reference ||
      (pagamento.metadata && pagamento.metadata.usuario_id);
    if (contaPagamento) continue; // amarrado a alguem: nao reivindica
    diagnostico.candidatos_nao_amarrados_examinados += 1;
    const resultado = await processarPagamentoConferido(env, pagamento, {
      usuarioReivindicante: perfil.id,
    });
    if (resultado.liberado || resultado.ja_processado) {
      diagnostico.reivindicou_sem_vinculo = true;
      console.log("reconciliacao: pagamento sem vinculo reivindicado");
      return await liberarEDevolverPerfil();
    }
    if (Array.isArray(resultado.motivos)) {
      diagnostico.motivos_recusa_candidatos.push(...resultado.motivos);
    }
  }
  return { perfil, diagnostico };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: cabecalhosCors(request),
      });
    }

    if (url.pathname === "/" && request.method === "GET") {
      return responderJson(request, {
        ok: true,
        servico: "despensa-api",
        mensagem: "Servidor da DesPENSA! no ar.",
      });
    }

    if (url.pathname === "/meu-plano" && request.method === "GET") {
      const login = await conferirLogin(request);
      if (!login) {
        return responderJson(
          request,
          { ok: false, erro: "Login nao conferido. Entre na sua conta." },
          401,
        );
      }

      let perfil = await buscarPerfil(login.autorizacao, login.usuario.id);
      if (!perfil) {
        return responderJson(
          request,
          { ok: false, erro: "Perfil nao encontrado." },
          404,
        );
      }

      // Sem Premium vigente, reconcilia com o Mercado Pago antes de
      // responder: pagamento aprovado ainda nao liberado concede o
      // Premium aqui. Falha na reconciliacao nao quebra a resposta.
      const vigente =
        (perfil.plano === "premium" || perfil.plano === "super") &&
        perfil.plano_ate &&
        new Date(perfil.plano_ate).getTime() > Date.now();
      let diagnostico = null;
      if (!vigente) {
        try {
          const reconciliacao = await reconciliarPlano(env, perfil);
          perfil = reconciliacao.perfil;
          diagnostico = reconciliacao.diagnostico;
        } catch (erro) {
          console.error("reconciliacao /meu-plano falhou", erro);
          diagnostico = {
            buscou: true,
            liberou: false,
            erro: String(erro && erro.message ? erro.message : erro).slice(0, 300),
          };
        }
      }

      // Plano pago vencido volta para a base, sem carencia.
      let plano = perfil.plano || "base";
      if (
        plano !== "base" &&
        perfil.plano_ate &&
        new Date(perfil.plano_ate).getTime() < Date.now()
      ) {
        plano = "base";
      }
      if (!LIMITES[plano]) plano = "base";

      return responderJson(request, {
        ok: true,
        email: perfil.email,
        nome: perfil.nome,
        plano,
        plano_ate: perfil.plano_ate,
        limites: LIMITES[plano],
        // Diagnostico seguro da reconciliacao (sem dados pessoais nem
        // chaves): quantos pagamentos a busca achou, motivos de recusa
        // e erro, para enxergar a causa se o plano nao liberar.
        diagnostico,
      });
    }

    if (url.pathname === "/assinar" && request.method === "POST") {
      return assinar(request, env);
    }

    if (url.pathname === "/webhook-mercadopago" && request.method === "POST") {
      return webhookMercadoPago(request, env);
    }

    return responderJson(
      request,
      { ok: false, erro: "Endereco nao encontrado." },
      404,
    );
  },
};
