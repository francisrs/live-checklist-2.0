// Leitura da foto de produto/etiqueta de preço pelo Gemini.
// Mesma chave e mesmo rodízio de modelos da leitura de encarte;
// a chave mora só na Vercel (GEMINI_API_KEY), nunca no aplicativo.
const PROMPT = `Analise a foto de um produto de supermercado e/ou da etiqueta de preço dele e retorne APENAS um array JSON válido com objetos contendo: nome, quantidade, unidade e preco.
- Extraia TODOS os produtos com preço visíveis na foto. Se houver um só, retorne um item só. Se não houver nenhum produto ou preço legível, retorne [].
- O campo unidade DEVE ser estritamente um destes valores: "unidade", "quilo (kg)", "grama (g)", "litro (L)", "ml", "pacote", "caixa", "dúzia", "lata", "garrafa", "bandeja", "saco".
- Regra de preço e quantidade: o preco corresponde exatamente a 1 quantidade da unidade escolhida.
- Produto de embalagem fechada: inclua marca e peso/volume no nome, quantidade 1 e a unidade da embalagem. Ex.: "Arroz Branco 5kg" R$ 24,99 -> {"nome": "Arroz Branco 5kg", "quantidade": 1, "unidade": "pacote", "preco": 24.99}.
- Se a etiqueta mostrar o preço cheio da embalagem e também o preço por quilo ou por litro ("por quilo sai R$ X", "R$ X/kg", "o litro sai R$ X"), IGNORE o preço por quilo/litro e extraia o preço cheio da embalagem.
- Produto vendido a granel/peso, com preço por quilo em destaque e sem embalagem fechada: quantidade 1, unidade "quilo (kg)" e o preço do quilo. Ex.: "Banana Prata kg" R$ 6,49 -> {"nome": "Banana Prata", "quantidade": 1, "unidade": "quilo (kg)", "preco": 6.49}.
- Se a etiqueta mostrar dois preços (varejo e atacado/clube), extraia o MENOR; se exigir quantidade mínima ou clube, acrescente a condição no fim do nome, ex.: "Leite Integral 1L (mín. 6 un)" ou "Leite Integral 1L (Clube)".
- Em promoção "Leve X Pague Y", calcule o preço unitário final (valor pago dividido por X) e acrescente "(Leve X Pague Y)" no nome.
- Corrija erros de leitura, ignore código de barras, textos institucionais e elementos da interface do celular. Não invente produto nem preço que não estejam na foto.`;

const UNIDADES = [
  "unidade", "quilo (kg)", "grama (g)", "litro (L)", "ml", "pacote",
  "caixa", "dúzia", "lata", "garrafa", "bandeja", "saco",
];

const MODELOS_PADRAO = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.8-flash",
];

// Uma foto por vez; teto igual ao da rota de encarte para ficar
// abaixo do limite padrão de 4,5 MB das Vercel Functions.
const MAX_BASE64_POR_IMAGEM = 1_150_000;

function responder(res, status, corpo) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(corpo));
}

function aplicarCors(req, res) {
  // O APK carrega a página de um arquivo local e a página pública
  // roda no GitHub Pages: chamada entre origens, sem cookies.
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

module.exports = async function lerProduto(req, res) {
  aplicarCors(req, res);

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method !== "POST") {
    responder(res, 405, { erro: "Use POST para ler a foto do produto." });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    responder(res, 503, {
      erro: "A leitura da foto do produto ainda não foi configurada no servidor.",
    });
    return;
  }

  let corpo;
  try {
    corpo = await lerCorpo(req);
  } catch {
    responder(res, 400, { erro: "Não consegui receber a foto do produto." });
    return;
  }

  const imagem = normalizarImagem(corpo.imagem || (Array.isArray(corpo.imagens) ? corpo.imagens[0] : null));
  if (!imagem) {
    responder(res, 400, {
      erro: "A foto está inválida ou grande demais. Tire outra foto e tente de novo.",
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

  const corpoGemini = JSON.stringify({
    contents: [
      {
        role: "user",
        parts: [
          { text: PROMPT },
          { inlineData: { mimeType: imagem.mimeType, data: imagem.data } },
        ],
      },
    ],
    generationConfig: {
      maxOutputTokens: 4096,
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
          "Gemini recusou a leitura do produto:",
          modelo,
          respostaGemini.status,
          dados?.error?.status || "",
          String(dados?.error?.message || "").slice(0, 300)
        );
        if (respostaGemini.status === 429 || respostaGemini.status === 503) continue;
        responder(res, 502, {
          erro: "O leitor da foto não respondeu. Tente novamente em instantes.",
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
      res.setHeader("X-Modelo-Usado", modelo);
      responder(res, 200, produtos);
      return;
    } catch (erro) {
      if (erro?.name === "AbortError") {
        responder(res, 504, {
          erro: "A leitura da foto demorou demais. Tente de novo.",
        });
        return;
      }
      responder(res, 502, {
        erro: "Não consegui falar com o leitor da foto. Confira a internet e tente de novo.",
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
    erro: "O leitor da foto está indisponível agora. Tente novamente em instantes.",
  });
};
