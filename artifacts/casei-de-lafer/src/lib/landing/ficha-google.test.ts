import assert from "node:assert/strict";
import { test } from "node:test";
import { fichaGoogle, fichaGoogleJson } from "./ficha-google.ts";

const servicos = [
  { nome: "Carro da Noiva", descricao: "", aPartirDeCents: 260000, adicional: false },
  { nome: "Saída dos Noivos", descricao: "", aPartirDeCents: null, adicional: true },
];

test("a ficha usa o valor-base de Regras e não mostra valor da Saída dos Noivos", () => {
  const [, noiva, saida] = fichaGoogle(servicos)["@graph"];
  assert.match(JSON.stringify(noiva), /"minPrice":2600/);
  assert.doesNotMatch(JSON.stringify(saida), /offers|Price/);
});

test("a ficha não leva endereço nem telefone", () => {
  assert.doesNotMatch(JSON.stringify(fichaGoogle(servicos)), /address|telephone/i);
});

test("texto do painel não consegue fechar a tag script", () => {
  const json = fichaGoogleJson([{ nome: "</script><b>", descricao: "", aPartirDeCents: 100, adicional: false }]);
  assert.doesNotMatch(json, /</);
  assert.equal(JSON.parse(json)["@graph"][1].name, "</script><b>");
});
