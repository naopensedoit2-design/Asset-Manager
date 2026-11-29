import { test } from "node:test";
import assert from "node:assert/strict";
import { contatoPorNome, semAcento } from "./nome.ts";

const lista = [
  { id: 1, name: "Gemaire- Claudiomiro" },
  { id: 2, name: "Debora" },
  { id: 3, name: "", clientName: "Letícia e Marcello" },
];

test("acento e maiúscula não atrapalham: \"Débora\" acha \"Debora\"", () => {
  assert.equal(contatoPorNome(lista, "Débora")?.id, 2);
  assert.equal(contatoPorNome(lista, "DEBORA")?.id, 2);
  assert.equal(contatoPorNome(lista, "debóra ")?.id, 2);
});

test("o contrário também: busca sem acento acha nome com acento", () => {
  assert.equal(contatoPorNome(lista, "leticia")?.id, 3);
  assert.equal(contatoPorNome(lista, "Marcello")?.id, 3);
});

test("sem busca ou sem resultado: null, e vale o primeiro da lista (o mais recente)", () => {
  assert.equal(contatoPorNome(lista, "   "), null);
  assert.equal(contatoPorNome(lista, "Fulana"), null);
  assert.equal(contatoPorNome([{ id: 9, name: "Ana" }, { id: 8, name: "Ana Paula" }], "ana")?.id, 9);
});

test("semAcento", () => {
  assert.equal(semAcento("  Ação É Ñandú "), "acao e nandu");
});
