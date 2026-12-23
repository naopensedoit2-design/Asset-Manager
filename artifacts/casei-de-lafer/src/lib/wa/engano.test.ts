import { test } from "node:test";
import assert from "node:assert/strict";
import { deQuem, enganoObvio, enganoTexto } from "./engano.ts";
import { feriVoz } from "../margot/voz.ts";
import { looksLikeLead, triageInbound } from "./triage.ts";

test("mensagem de engano: leve, diz que o contato mudou, quem somos e convida a voltar pelo carro", () => {
  for (const t of [enganoTexto(), enganoTexto("da Fulana")]) {
    assert.match(t, /^Oii! Tudo bem\?/);
    assert.match(t, /Margot, da Eu Casei de Lafer/);
    assert.match(t, /Se for sobre o carro/);
    assert.doesNotMatch(t, /R\$|\d{2,}/);
    assert.equal(feriVoz(t), false);
    assert.ok(t.length < 300, "curta");
  }
  assert.match(enganoTexto("da Fulana"), /não é mais da Fulana/);
  assert.match(enganoTexto(), /era para outra pessoa/);
});

test("só cita um nome que pareça nome, e nunca o de alguém da equipe", () => {
  assert.equal(deQuem("fulana"), "da Fulana");
  assert.equal(deQuem("do Beltrano"), "do Beltrano");
  assert.equal(deQuem("Beltrano"), "de Beltrano");
  for (const ruim of ["", "https://x.y", "clique aqui 123", "da Fulana! ligue 99", "o cantor que fez a festa ontem"]) assert.equal(deQuem(ruim), "", ruim);
  assert.equal(deQuem("do Sicrano", "Sicrano da Silva"), "");
  assert.equal(deQuem("Margot"), "");
});

test("depois do engano, quem responde falando de casamento volta a ser atendido", () => {
  const ignorada = { isNew: false, isOwner: false, isClient: false, ignored: true, reason: "engano" };
  const msg = (text: string) => ({ type: "text", text, forwarded: false });
  assert.equal(triageInbound(ignorada, msg("Sim, é para o meu casamento")).change, "reativar");
  assert.equal(triageInbound(ignorada, msg("Quero a entrega da noiva")).change, "reativar");
  assert.equal(triageInbound(ignorada, msg("é sobre o carro sim")).change, "reativar");
  assert.equal(triageInbound(ignorada, msg("é do aluguel")).change, "reativar");
  assert.equal(triageInbound(ignorada, msg("Ah, desculpa! Foi engano mesmo")).ignored, true);
  assert.equal(looksLikeLead("Parabéns por conseguirem retornar ao restaurante"), false);
});

test("engano óbvio antes da IA: pedido de salão no primeiro contato (caso de 01/12)", () => {
  assert.equal(enganoObvio(["Oi Fulana", "Boa tarde", "Tudo bem?", "Quero marcar progressiva e corte com vc"]), true);
  assert.equal(enganoObvio(["Oi, tem horário para fazer as unhas amanhã?"]), true);
  assert.equal(enganoObvio(["Quanto custa a escova?"]), true);
  assert.equal(enganoObvio(["Queria marcar sobrancelha"]), true);
});

test("engano óbvio: casal, carro ou conversa comum seguem para a Margot", () => {
  assert.equal(enganoObvio(["Oi, boa tarde", "Tudo bem?"]), false);
  assert.equal(enganoObvio(["Quero o carro para o meu casamento em 05/12"]), false);
  assert.equal(enganoObvio(["Sou noiva, faço o cabelo no salão e queria saber se vocês me buscam lá"]), false);
  assert.equal(enganoObvio(["Quanto custa?"]), false);
  assert.equal(enganoObvio(["Quero fazer o ensaio pré-wedding e cortar o cabelo antes"]), false);
  assert.equal(enganoObvio(["Vi o anúncio do Lafer"]), false);
});
