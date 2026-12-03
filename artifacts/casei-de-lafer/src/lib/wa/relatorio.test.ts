import { test } from "node:test";
import assert from "node:assert/strict";
import { contarSituacoes, origemConversa, situacaoConversa } from "./relatorio.ts";

const agora = new Date("2026-12-02T12:00:00Z");
const diasAtras = (d: number) => new Date(agora.getTime() - d * 86_400_000);

test("o pedido manda quando tem decisão", () => {
  assert.equal(situacaoConversa({ pedidoStatus: "reservado", ultimaDe: "in", ultimaEm: agora }, agora), "fechou");
  assert.equal(situacaoConversa({ pedidoStatus: "realizado", ultimaDe: null, ultimaEm: null }, agora), "fechou");
  assert.equal(situacaoConversa({ pedidoStatus: "perdido", ultimaDe: "out", ultimaEm: diasAtras(9) }, agora), "perdido");
  assert.equal(situacaoConversa({ pedidoStatus: "cancelado", ultimaDe: "in", ultimaEm: agora }, agora), "cancelado");
});

test("pessoa falou por último: esperando nossa resposta", () => {
  assert.equal(situacaoConversa({ pedidoStatus: "novo", ultimaDe: "in", ultimaEm: diasAtras(5) }, agora), "esperando nossa resposta");
});

test("nós falamos por último: sumiu só depois de 2 dias", () => {
  assert.equal(situacaoConversa({ ultimaDe: "out", ultimaEm: diasAtras(1) }, agora), "em conversa");
  assert.equal(situacaoConversa({ ultimaDe: "out", ultimaEm: diasAtras(2) }, agora), "sumiu");
});

test("conta cada situação", () => {
  const c = contarSituacoes(["sumiu", "sumiu", "fechou"]);
  assert.equal(c.sumiu, 2);
  assert.equal(c.fechou, 1);
  assert.equal(c.perdido, 0);
});

test("origem: anúncio ou orgânica, sem nada pessoal", () => {
  assert.match(origemConversa({ adSourceId: "", adHeadline: "" }), /orgânica/);
  assert.equal(origemConversa({ adSourceId: "1", adHeadline: "" }), "anúncio");
  assert.equal(origemConversa({ adSourceId: "1", adHeadline: "Chegada" }), "anúncio: Chegada");
});
