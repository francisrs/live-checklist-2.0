const PROMPT = `Analise o encarte de supermercado e retorne APENAS um array JSON válido com objetos contendo: nome, quantidade, unidade e preco.
- O campo unidade DEVE ser estritamente um destes valores: "unidade", "quilo (kg)", "grama (g)", "litro (L)", "ml", "pacote", "caixa", "dúzia", "lata", "garrafa", "bandeja", "saco".
- Regra de preço e quantidade: o preco deve ser o valor unitário correspondente a 1 unidade escolhida.
- Inclua sempre a marca e o peso/volume no nome quando o produto for embalagem fechada.
- Corrija erros de leitura e ignore textos institucionais.
- Regra para DOIS PREÇOS (Varejo vs. Atacado/Clube):
  1. Sempre extraia o MENOR preço anunciado (preço de atacado ou clube).
  2. Se o menor preço exigir quantidade mínima (ex: "a partir de 3 un"), mantenha quantidade: 1, coloque o preço unitário de atacado no preco e adicione a condição no final do nome, ex: "Leite Integral 1L (mín. 6 un)".
  3. Se o menor preço exigir aplicativo/clube da loja, adicione "(Clube)" no final do nome.
  4. Em promoções "Leve X Pague Y", calcule o preço unitário final (valor pago dividido por X) e coloque "(Leve X Pague Y)" no nome.
- Exemplos:
  - "Café Pilão 500g - R$ 18,90" -> {"nome": "Café Pilão 500g", "quantidade": 1, "unidade": "pacote", "preco": 18.90}
  - "Coxão Mole Bovino kg - R$ 36,90" -> {"nome": "Coxão Mole Bovino", "quantidade": 1, "unidade": "quilo (kg)", "preco": 36.90}
  - "Cerveja 350ml Caixa c/ 12 - R$ 39,90" -> {"nome": "Cerveja 350ml c/ 12", "quantidade": 1, "unidade": "caixa", "preco": 39.90}
  - "Ovos Brancos Dúzia - R$ 11,50" -> {"nome": "Ovos Brancos", "quantidade": 1, "unidade": "dúzia", "preco": 11.50}
  - "Refrigerante Coca-Cola 2L - R$ 9,49" -> {"nome": "Refrigerante Coca-Cola 2L", "quantidade": 1, "unidade": "garrafa", "preco": 9.49}
  - "Óleo de Soja 900ml: R$ 6,99 un | Acima de 3 un: R$ 6,29" -> {"nome": "Óleo de Soja 900ml (mín. 3 un)", "quantidade": 1, "unidade": "garrafa", "preco": 6.29}`;

const UNIDADES = [
  "unidade",
  "quilo (kg)",
  "grama (g)",
  "litro (L)",
  "ml",
  "pacote",
  "caixa",
  "dúzia",
  "lata",
  "garrafa",
  "bandeja",
  "saco",
];

const MODELOS_PADRAO = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.8-flash",
];

const MAX_IMAGENS_POR_REQUISICAO = 3;
// Base64 cresce cerca de 33%. Três imagens neste teto mantêm o corpo
// abaixo do limite padrão de 4,5 MB das Vercel Functions no plano gratuito.
const MAX_BASE64_POR_IMAGEM = 1_150_000;

function responder(res, status, corpo) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(corpo));
}

function aplicarCors(req, res) {
  // O APK carrega a página de um arquivo local e a página pública roda
  // no GitHub Pages, portanto a chamada é entre origens diferentes.
  // Não há cookies nem credenciais nesta rota. Antes de abrir para o
  // público premium, acrescente autenticação e limite de uso por usuário:
  // sem isso, qualquer pessoa pode consumir a cota gratuita do Gemini.
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Max-Age", "86400");
  res.setHeader("Access-Control-Expose-Headers", "X-Modelo-Usado");
}

function lerCorpo(req) {
  if (req.body && typeof req.body === "object") return Promise.resolve(req.body);
  if (typeof req.body === "string") {
    try {
      return Promise.resolve(JSON.parse(req.body));
    } catch {
      return Promise.reject(new Error("JSON inválido"));
    }
  }

  return new Promise((resolve, reject) => {
    let texto = "";
    req.setEncoding("utf8");
    req.on("data", (trecho) => {
      texto += trecho;
      if (texto.length > 4_400_000) {
        reject(new Error("corpo grande demais"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(texto ? JSON.parse(texto) : {});
      } catch {
        reject(new Error("JSON inválido"));
      }
    });
    req.on("error", reject);
  });
}

function normalizarImagem(imagem) {
  if (!imagem || typeof imagem !== "object") return null;

  const mimeType = String(imagem.mimeType || imagem.tipo || "image/jpeg").toLowerCase();
  let data = String(imagem.data || imagem.base64 || "").trim();

  const prefixo = data.match(/^data:([^;]+);base64,(.*)$/s);
  if (prefixo) data = prefixo[2].replace(/\s/g, "");

  if (mimeType !== "image/webp" && mimeType !== "image/jpeg") return null;
  if (!data || data.length > MAX_BASE64_POR_IMAGEM) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return null;

  return { mimeType, data };
}

function normalizarProdutos(valor) {
  if (!Array.isArray(valor)) return null;

  return valor
    .map((produto) => {
      if (!produto || typeof produto !== "object") return null;
      const nome = String(produto.nome || "").replace(/\s+/g, " ").trim();
      const quantidade = Number(produto.quantidade);
      const preco = Number(produto.preco);
      const unidade = UNIDADES.includes(produto.unidade) ? produto.unidade : "unidade";

      if (!nome || !Number.isFinite(preco) || preco < 0) return null;
      return {
        nome,
        quantidade: Number.isFinite(quantidade) && quantidade > 0 ? quantidade : 1,
        unidade,
        preco: Math.round(preco * 100) / 100,
      };
    })
    .filter(Boolean);
}

module.exports = async function lerEncarte(req, res) {
  aplicarCors(req, res);

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== "POST") {
    responder(res, 405, { erro: "Use POST para ler o encarte." });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    responder(res, 503, {
      erro: "A leitura rápida do encarte ainda não foi configurada no servidor.",
    });
    return;
  }

  let corpo;
  try {
    corpo = await lerCorpo(req);
  } catch {
    responder(res, 400, { erro: "Não consegui receber as imagens do encarte." });
    return;
  }

  const imagensBrutas = Array.isArray(corpo.imagens) ? corpo.imagens : [];
  const soLegenda = !imagensBrutas.length && String(corpo.legenda || "").trim().length > 0;
  if ((!imagensBrutas.length && !soLegenda) || imagensBrutas.length > MAX_IMAGENS_POR_REQUISICAO) {
    responder(res, 400, {
      erro: `Envie de 1 a ${MAX_IMAGENS_POR_REQUISICAO} imagens por vez.`,
    });
    return;
  }

  const imagens = imagensBrutas.map(normalizarImagem);
  if (imagens.some((imagem) => !imagem)) {
    responder(res, 400, {
      erro: "Uma das imagens está inválida ou grande demais. Redimensione para WebP de até 1280px.",
    });
    return;
  }

  const modelosConfigurados = String(process.env.GEMINI_MODELOS || "")
    .split(",")
    .map((modelo) => modelo.trim())
    .filter(Boolean);
  const modelos = modelosConfigurados.length
    ? modelosConfigurados
    : process.env.GEMINI_MODEL
      ? [process.env.GEMINI_MODEL]
      : MODELOS_PADRAO;

  const incluirValidade = corpo.incluirValidade === true;
  const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
  const legenda = String(corpo.legenda || "").slice(0, 4000);
  const reforco = "\n- Extraia ABSOLUTAMENTE TODOS os produtos e preços visíveis na imagem, do topo até o rodapé, sem pular nenhum item das linhas inferiores. Ignore elementos da interface do celular ou do Instagram (curtidas, ícones, barra de navegação).";
  const promptBase = PROMPT + reforco + "\n- Quando um produto de embalagem fechada (ex: pacote de 1,5kg, 5kg, garrafa de 2L) mostrar o preço principal da embalagem em destaque (ex: R$ 12,99) e um selo secundário informativo dizendo 'POR QUILO SAI R$ 8,66' ou 'O LITRO SAI R$ X', IGNORE o valor proporcional do selo informativo. Extraia SEMPRE o preço cheio da embalagem fechada (R$ 12,99), mantendo quantidade: 1, a unidade da embalagem (ex: 'pacote' ou 'garrafa') e o peso/volume no nome (ex: 'Sobrecoxa de Frango Friato 1,5kg').\n- Varra toda a imagem em grade (linha por linha, da esquerda para a direita, de cima para baixo) e liste TODOS os produtos e preços da página. Uma página de encarte normalmente tem entre 6 e 15 itens — nunca pare no primeiro item.";
  const prompt = incluirValidade
    ? promptBase + "\n- Hoje é " + hoje + " (America/Sao_Paulo). Além dos produtos, identifique a validade das promoções nas imagens" + (legenda ? " e na legenda abaixo" : "") + ": validadeInicio e validadeFim em AAAA-MM-DD, validade igual à data final, texto_validade com o texto original encontrado. Calcule expressões relativas como válido hoje e amanhã, somente neste fim de semana, ofertas de sexta a domingo. Período: início e fim. Sem data: vazios e null." + (legenda ? "\nLegenda do Instagram:\n" + legenda : "")
    : promptBase;
  const schemaProdutos = {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            nome: { type: "STRING" },
            quantidade: { type: "NUMBER" },
            unidade: { type: "STRING", enum: UNIDADES },
            preco: { type: "NUMBER" },
          },
          required: ["nome", "quantidade", "unidade", "preco"],
        },
      };
  const corpoGemini = JSON.stringify({
    contents: [
      {
        role: "user",
        parts: [
          { text: prompt },
          ...imagens.map((imagem) => ({
            inlineData: { mimeType: imagem.mimeType, data: imagem.data },
          })),
        ],
      },
    ],
    generationConfig: {
      maxOutputTokens: 8192,
      responseMimeType: "application/json",
      responseSchema: incluirValidade
        ? {
            type: "OBJECT",
            properties: {
              produtos: schemaProdutos,
              validadeInicio: { type: "STRING" },
              validadeFim: { type: "STRING" }, validade: { type: "STRING" }, texto_validade: { type: "STRING" },
            },
            required: ["produtos", "validadeInicio", "validadeFim"],
          }
        : schemaProdutos,
    },
  });

  let ultimoStatus = 0;
  for (const modelo of modelos) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 55_000);
    try {
      const respostaGemini = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/" +
          encodeURIComponent(modelo) +
          ":generateContent",
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: corpoGemini,
          signal: controller.signal,
        }
      );
      const dados = await respostaGemini.json().catch(() => null);
      ultimoStatus = respostaGemini.status;

      if (!respostaGemini.ok) {
        console.error(
          "Gemini recusou a leitura:",
          modelo,
          respostaGemini.status,
          dados?.error?.status || "",
          String(dados?.error?.message || "").slice(0, 300)
        );
        if (respostaGemini.status === 429 || respostaGemini.status === 503) continue;
        responder(res, 502, {
          erro: "O leitor de encarte não respondeu. Tente novamente em instantes.",
        });
        return;
      }

      const texto = dados?.candidates?.[0]?.content?.parts
        ?.map((parte) => parte.text || "")
        .join("")
        .trim();
      let produtos = null;
      let validadeInicio = "";
      let validadeFim = ""; let textoValidade = "";
      try {
        const parsed = JSON.parse(texto || "");
        if (incluirValidade && parsed && !Array.isArray(parsed)) {
          produtos = normalizarProdutos(parsed.produtos);
          const dataOk = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "";
          validadeInicio = dataOk(parsed.validadeInicio);
          validadeFim = dataOk(parsed.validadeFim) || dataOk(parsed.validade);
          textoValidade = String(parsed.texto_validade || "").slice(0, 200);
        } else {
          produtos = normalizarProdutos(parsed);
        }
      } catch {
        produtos = null;
      }
      if (!produtos) {
        responder(res, 502, {
          erro: "O leitor devolveu uma resposta que não consegui interpretar.",
        });
        return;
      }
      res.setHeader("X-Modelo-Usado", modelo);
      responder(res, 200, incluirValidade ? { produtos, validadeInicio, validadeFim, validade: validadeFim || null, texto_validade: textoValidade || null } : produtos);
      return;
    } catch (erro) {
      if (erro?.name === "AbortError") {
        responder(res, 504, {
          erro: "A leitura do encarte demorou demais. Tente com menos páginas por vez.",
        });
        return;
      }
      responder(res, 502, {
        erro: "Não consegui falar com o leitor de encarte. Confira a internet e tente de novo.",
      });
      return;
    } finally {
      clearTimeout(timeout);
    }
  }

  if (ultimoStatus === 429) {
    responder(res, 429, {
      erro: "Muitas leituras neste minuto. Aguarde 30 segundos e toque em tentar novamente",
    });
    return;
  }
  responder(res, 503, {
    erro: "O leitor de encarte está indisponível agora. Tente novamente em instantes.",
  });
  return;
};
