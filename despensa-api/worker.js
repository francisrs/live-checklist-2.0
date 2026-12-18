// DesPENSA! - Servidor na Cloudflare (passo 5)
// Cole este codigo inteiro no Worker "despensa-api" quando o Jarvis pedir.
//
// O que esta versao faz:
// - GET /           -> confirma que o servidor esta no ar.
// - GET /meu-plano  -> confere o login no Supabase e devolve o plano
//                      (base, premium ou super) e os limites desse plano.
//
// Nenhuma chave secreta mora aqui. A chave abaixo e a publica
// (publishable), a mesma que vai no aplicativo, protegida pelo RLS.
// A chave secreta do Supabase so entra mais adiante, digitada direto
// na Cloudflare, nunca neste arquivo e nunca pelo chat.

const SUPABASE_URL = "https://ttximnohnupbixkeyiqk.supabase.co";
const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_jX3wsEnHOGh70__IvwhADw_SZeTSQZk";

// Enderecos que podem chamar este servidor a partir do navegador.
// "null" e o aplicativo Android instalado: a pagina dele abre de
// dentro do APK (file://), entao o navegador manda Origin: null.
// Quem protege a rota e o login conferido, nao o CORS.
const ORIGENS_PERMITIDAS = new Set([
  "https://usedespensa.vercel.app",
  "https://francisrs.github.io",
  "null",
]);

// Limites aprovados em 2026-12-18: vitrine diaria + orcamento mensal
// de paginas (encarte vindo do cache nao conta; isso entra na fase
// da leitura de encarte).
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

export default {
  async fetch(request) {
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

      const perfil = await buscarPerfil(login.autorizacao, login.usuario.id);
      if (!perfil) {
        return responderJson(
          request,
          { ok: false, erro: "Perfil nao encontrado." },
          404,
        );
      }

      // Plano pago vencido volta para a base. A carencia de renovacao
      // entra junto da cobranca, numa fase seguinte.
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
      });
    }

    return responderJson(
      request,
      { ok: false, erro: "Endereco nao encontrado." },
      404,
    );
  },
};
