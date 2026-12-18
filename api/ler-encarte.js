const PROMPT =
  "Extraia todos os produtos e preços deste encarte de mercado. " +
  "Retorne um array JSON com: nome (incluindo marca e peso/volume), " +
  "quantidade (padrão 1), unidade (un, kg, g, L, ml, pacote, caixa, " +
  "dúzia, lata, garrafa, bandeja ou saco) e preco (número decimal). " +
  "Corrija erros de leitura e ignore textos institucionais.";

const UNIDADES = [
  "un",
  "kg",
  "g",
  "L",
  "ml",
  "pacote",
  "caixa",
  "dúzia",
  "lata",
  "garrafa",
  "bandeja",
  "saco",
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
      const unidade = UNIDADES.includes(produto.unidade) ? produto.unidade : "un";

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
  if (!imagensBrutas.length || imagensBrutas.length > MAX_IMAGENS_POR_REQUISICAO) {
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

  // Em 18/12/2026 o Gemini respondeu 404 para gemini-2.5-flash em
  // projeto novo e indicou gemini-3.5-flash-lite como substituto.
  const modelo = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const url =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(modelo) +
    ":generateContent";

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 55_000);

  try {
    const respostaGemini = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: PROMPT },
              ...imagens.map((imagem) => ({
                inlineData: {
                  mimeType: imagem.mimeType,
                  data: imagem.data,
                },
              })),
            ],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: {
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
          },
        },
      }),
      signal: controller.signal,
    });

    const dados = await respostaGemini.json().catch(() => null);

    if (!respostaGemini.ok) {
      console.error(
        "Gemini recusou a leitura:",
        respostaGemini.status,
        dados?.error?.status || "",
        String(dados?.error?.message || "").slice(0, 300)
      );
      const status = respostaGemini.status === 429 ? 429 : 502;
      responder(res, status, {
        erro:
          status === 429
            ? "A cota gratuita de leitura foi atingida por agora. Tente novamente mais tarde."
            : "O leitor de encarte não respondeu. Tente novamente em instantes.",
      });
      return;
    }

    const texto = dados?.candidates?.[0]?.content?.parts
      ?.map((parte) => parte.text || "")
      .join("")
      .trim();

    let produtos = null;
    try {
      produtos = normalizarProdutos(JSON.parse(texto || ""));
    } catch {
      produtos = null;
    }

    if (!produtos) {
      responder(res, 502, {
        erro: "O leitor devolveu uma resposta que não consegui interpretar.",
      });
      return;
    }

    responder(res, 200, produtos);
  } catch (erro) {
    responder(res, erro?.name === "AbortError" ? 504 : 502, {
      erro:
        erro?.name === "AbortError"
          ? "A leitura do encarte demorou demais. Tente com menos páginas por vez."
          : "Não consegui falar com o leitor de encarte. Confira a internet e tente de novo.",
    });
  } finally {
    clearTimeout(timeout);
  }
};
