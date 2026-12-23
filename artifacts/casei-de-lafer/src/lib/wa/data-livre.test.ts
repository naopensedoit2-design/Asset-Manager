import { test } from "node:test";
import assert from "node:assert/strict";
import { afirmaDataLivre, DATA_TEXTO_SEGURO, LEMBRETE_DATA } from "./data-livre.ts";
import { feriVoz } from "../margot/voz.ts";
import { prometeRetornoDaEquipe } from "./retorno.ts";

test("afirmar que a data está livre é reconhecido", () => {
  for (const t of [
    "Que bom, a data está livre!",
    "O dia *12/12/2026*, sábado, está disponível.",
    "Temos disponibilidade para essa data.",
    "Sábado, 20/03/2027, está livre e, se quiser, já preparo a proposta.",
    "Boa notícia: a nossa agenda está livre em 20/03.",
  ]) {
    assert.equal(afirmaDataLivre(t), true, t);
  }
});

test("pergunta, conferência, condição e negação não são afirmação", () => {
  for (const t of [
    "Vou conferir se a data está livre.",
    "Se a data estiver livre, preparo a proposta.",
    "Essa data não está disponível.",
    "Essa data está indisponível.",
    "Vocês têm outra data livre?",
    "O traje de chofer está disponível no dia, sem custo.",
    "*Qual é a data do ensaio*?",
  ]) {
    assert.equal(afirmaDataLivre(t), false, t);
  }
});

test("o texto seguro não afirma a data, respeita a voz e promete a equipe (por isso o código avisa o dono)", () => {
  assert.equal(afirmaDataLivre(DATA_TEXTO_SEGURO), false);
  assert.equal(feriVoz(DATA_TEXTO_SEGURO), false);
  assert.equal(prometeRetornoDaEquipe(DATA_TEXTO_SEGURO), true);
  assert.match(LEMBRETE_DATA, /verificar_data/);
});
