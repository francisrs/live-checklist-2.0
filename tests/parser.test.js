// Testes locais do parser de voz: node tests/parser.test.js
const fs = require("fs");
const path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const parser = html.slice(html.indexOf("// PARSER START"), html.indexOf("// PARSER END"));
var MARKETS = [
  { id: "krolow", name: "Macro Atacado Krolow", say: "Krolow" },
  { id: "povao", name: "Macro Atacadão do Povão", say: "Aldo" },
  { id: "heling", name: "Super Heling", say: "Heling" }
];
function marketById(id) { return MARKETS.find(m => m.id === id) || null; }
function marketExample(m) { return m.say + " arroz 5 quilos a 6 reais"; }
eval(parser);

let falhas = 0;
function caso(frase, esperado) {
  const r = parsePhrase(frase, "krolow");
  for (const [k, v] of Object.entries(esperado)) {
    const ok = typeof v === "number" ? Math.abs(r[k] - v) < 0.001 : r[k] === v;
    if (!ok) { falhas++; console.log("FALHOU:", frase, k, "esperado", v, "veio", r[k], JSON.stringify(r)); }
  }
}
// Bug do Francis: um litro + preço falado sem o "e"
caso("leite um litro a quatro e noventa e nove", { name: "Leite", qty: 1, unit: "L", unitPrice: 4.99 });
caso("leite um litro a quatro noventa e nove", { name: "Leite", qty: 1, unit: "L", unitPrice: 4.99 });
caso("leite um litro unidade a quatro noventa e nove", { name: "Leite", qty: 1, unit: "L", unitPrice: 4.99 });
caso("leite 1 litro a 4,99", { name: "Leite", qty: 1, unit: "L", unitPrice: 4.99 });
caso("leite um litro por quatro noventa e nove", { name: "Leite", qty: 1, unit: "L", unitPrice: 4.99, priceMode: "total" });
caso("leite um litro a quatro noventa e nove reais", { name: "Leite", qty: 1, unit: "L", unitPrice: 4.99 });
caso("leite 1l a 4,99", { name: "Leite", qty: 1, unit: "L", unitPrice: 4.99 });
caso("leite dois litros a quatro noventa e nove", { name: "Leite", qty: 2, unit: "L", unitPrice: 4.99 });
// Casos existentes que não podem quebrar
caso("arroz cinco quilos a seis reais o quilo", { name: "Arroz", qty: 5, unit: "kg", unitPrice: 6 });
caso("arroz 5 quilos a 6 reais", { name: "Arroz", qty: 5, unit: "kg", unitPrice: 6 });
caso("leite 6", { name: "Leite", qty: 6, unit: "un", hasPrice: false });
caso("um quilo de farinha quinze reais", { name: "Farinha", qty: 1, unit: "kg", unitPrice: 15 });
caso("farinha um quilo quinze", { name: "Farinha", qty: 1, unit: "kg", unitPrice: 15 });
caso("cafe quinhentos gramas vinte reais", { name: "Cafe", qty: 500, unit: "g" });
caso("banana uma duzia a oito reais", { name: "Banana", qty: 1, unit: "dz", unitPrice: 8 });
caso("queijo meio quilo vinte e cinco reais", { name: "Queijo", qty: 0.5, unit: "kg", unitPrice: 50 });
caso("leite um litro a 4 e 99", { name: "Leite", qty: 1, unit: "L", unitPrice: 4.99 });
caso("krolow leite um litro a quatro noventa e nove", { market: "krolow", name: "Leite", qty: 1, unit: "L", unitPrice: 4.99 });

console.log(falhas ? falhas + " falha(s)" : "Todos os testes do parser passaram.");
process.exit(falhas ? 1 : 0);
