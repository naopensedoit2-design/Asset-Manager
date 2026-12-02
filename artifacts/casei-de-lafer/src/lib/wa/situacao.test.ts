import { test } from "node:test";
import assert from "node:assert/strict";
import { avisoDeOrcamento, lerDispensa, precisaCobranca, situacao, textoCobranca, type MarcasDaConversa } from "./situacao.ts";

// 15h em São Paulo (18h UTC).
const now = new Date("2026-12-02T18:00:00Z");
const h = (n: number) => new Date(now.getTime() - n * 3_600_000);
const margot = (at: Date) => ({ direction: "out", author: "margot", kind: "", createdAt: at });

const base: MarcasDaConversa = {
  last: margot(h(5)),
  lastInboundAt: h(5.01),
  aviso: null,
  ultimaDoDonoAt: null,
  dispensadaAt: null,
};

test("a Margot respondeu e ninguém foi avisado: ninguém espera", () => {
  const s = situacao(base, now);
  assert.equal(s.clienteEspera, false);
  assert.equal(s.equipeDeve, false);
});

test("caso de 01/12: a Margot prometeu o retorno e avisou o dono; a última mensagem é dela, mas a equipe deve", () => {
  const s = situacao({ ...base, aviso: { at: h(5).getTime(), motivo: "Orçamento: valor por distância\n• Data: 13/02/2027" } }, now);
  assert.equal(s.equipeDeve, true);
  assert.equal(s.clienteEspera, false);
  assert.deepEqual(s.equipeDesde, h(5));
  assert.equal(s.motivo, "Orçamento: valor por distância");
});

test("o dono respondeu à pessoa depois do aviso: a equipe não deve mais", () => {
  const s = situacao({ ...base, aviso: { at: h(5).getTime(), motivo: "x" }, ultimaDoDonoAt: h(1) }, now);
  assert.equal(s.equipeDeve, false);
});

test("aviso velho (mais de 14 dias) não conta", () => {
  const s = situacao({ ...base, aviso: { at: h(15 * 24).getTime(), motivo: "x" } }, now);
  assert.equal(s.equipeDeve, false);
});

test("Dispensar tira a conversa da fila até a pessoa escrever de novo (caso de 30/11: já respondido por fora)", () => {
  const cliente = { direction: "in", author: "cliente", kind: "", createdAt: h(20) };
  const esperando: MarcasDaConversa = { ...base, last: cliente, lastInboundAt: h(20) };
  assert.equal(situacao(esperando, now).clienteEspera, true);
  const dispensada = { ...esperando, dispensadaAt: h(2) };
  assert.equal(situacao(dispensada, now).clienteEspera, false);
  // Ela escreveu de novo depois de dispensada: volta a esperar.
  const voltou = { ...dispensada, last: { ...cliente, createdAt: h(1) }, lastInboundAt: h(1) };
  assert.equal(situacao(voltou, now).clienteEspera, true);
  // Dispensar também resolve o aviso à equipe que veio antes; um aviso novo, depois, volta a valer.
  assert.equal(situacao({ ...base, aviso: { at: h(5).getTime(), motivo: "x" }, dispensadaAt: h(2) }, now).equipeDeve, false);
  assert.equal(situacao({ ...base, aviso: { at: h(1).getTime(), motivo: "x" }, dispensadaAt: h(2) }, now).equipeDeve, true);
});

test("só o acolhimento automático ainda espera a equipe (regra de espera.ts continua)", () => {
  const auto = { direction: "out", author: "sistema", kind: "reserva", createdAt: h(3) };
  assert.equal(situacao({ ...base, last: auto, lastInboundAt: h(3.01) }, now).clienteEspera, true);
});

test("lembrete ao dono: uma vez por aviso, depois de 3 h, entre 8h e 21h", () => {
  const deve = situacao({ ...base, aviso: { at: h(4).getTime(), motivo: "x" } }, now);
  assert.equal(precisaCobranca(deve, null, now), true);
  assert.equal(precisaCobranca(deve, h(4).getTime(), now), false, "já cobrado");
  assert.equal(precisaCobranca(deve, h(30).getTime(), now), true, "cobrança de um aviso anterior não vale para o novo");
  const cedo = situacao({ ...base, aviso: { at: h(2).getTime(), motivo: "x" } }, now);
  assert.equal(precisaCobranca(cedo, null, now), false, "menos de 3 h");
  assert.equal(precisaCobranca(deve, null, new Date("2026-12-03T01:30:00Z")), false, "22h30 local");
  assert.equal(precisaCobranca(situacao(base, now), null, now), false);
  // Aviso de mais de 24 h (antigo, de antes desta regra) não dispara uma leva de lembretes: já está em Hoje e no resumo.
  const velho = situacao({ ...base, aviso: { at: h(30).getTime(), motivo: "x" } }, now);
  assert.equal(velho.equipeDeve, true);
  assert.equal(precisaCobranca(velho, null, now), false);
});

test("texto do lembrete ao dono diz desde quando e até quando dá para responder pelo número da Margot", () => {
  const s = situacao({ ...base, aviso: { at: new Date("2026-12-02T00:41:00Z").getTime(), motivo: "Orçamento: valor por distância" } }, now);
  const aberta = textoCobranca("Ana", s, new Date("2026-12-03T00:40:00Z"), now);
  assert.match(aberta.text, /^⏰ Ana ainda espera a nossa equipe \(desde 01\/12 às 21:41\)\./);
  assert.match(aberta.text, /aberta até 02\/12 às 21:40/);
  const fechada = textoCobranca("Ana", s, h(1), now);
  assert.match(fechada.text, /já fechou: responda pelo seu WhatsApp/);
  assert.ok(!aberta.summary.includes("\n"));
});

test("aviso de orçamento e leitura da marca de dispensa", () => {
  assert.equal(avisoDeOrcamento("Orçamento: valor por distância"), true);
  assert.equal(avisoDeOrcamento("Cliente pede o reenvio do contrato assinado."), false);
  assert.deepEqual(lerDispensa("2026-12-02T10:00:00.000Z"), new Date("2026-12-02T10:00:00.000Z"));
  assert.equal(lerDispensa("lixo"), null);
  assert.equal(lerDispensa(null), null);
});
