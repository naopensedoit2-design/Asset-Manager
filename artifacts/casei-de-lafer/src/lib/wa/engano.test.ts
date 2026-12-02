import { test } from "node:test";
import assert from "node:assert/strict";
import { ENGANO_TEXTO, enganoObvio } from "./engano.ts";
import { looksLikeLead, triageInbound } from "./triage.ts";

test("mensagem de engano: apresenta a Margot e a empresa, diz que pode ser engano e convida a voltar", () => {
  assert.match(ENGANO_TEXTO, /número errado/);
  assert.match(ENGANO_TEXTO, /^Olá! Este número agora é da Eu Casei de Lafer/, "diz que o número mudou de dono");
  assert.match(ENGANO_TEXTO, /Margot/);
  assert.match(ENGANO_TEXTO, /Eu Casei de Lafer/);
  assert.match(ENGANO_TEXTO, /nossa equipe/);
  assert.doesNotMatch(ENGANO_TEXTO, /R\$|\d{2,}/); // sem preço nem número
  assert.doesNotMatch(ENGANO_TEXTO, /inesquec|sonho|conto de fadas/i);
  assert.ok(ENGANO_TEXTO.length < 400, "curta");
});

test("depois do engano, quem responde falando de casamento volta a ser atendido", () => {
  const ignorada = { isNew: false, isOwner: false, isClient: false, ignored: true, reason: "engano" };
  const msg = (text: string) => ({ type: "text", text, forwarded: false });
  assert.equal(triageInbound(ignorada, msg("Sim, é para o meu casamento")).change, "reativar");
  assert.equal(triageInbound(ignorada, msg("Quero a entrega da noiva")).change, "reativar");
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
