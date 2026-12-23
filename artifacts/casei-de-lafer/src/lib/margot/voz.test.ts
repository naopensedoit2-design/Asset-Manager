import { test } from "node:test";
import assert from "node:assert/strict";
import { feriVoz, palavrasProibidas, pedidoDeVoz, VOZ_CLIENTE } from "./voz.ts";

test("a voz com clientes fixa saudação, emoji, valor com fatos, sem pressão e o pedido em destaque", () => {
  for (const trecho of [
    'Cumprimente com "Oi", "Oii", "Olá"',
    "pode ser um pouco informal",
    "não se apresente de novo nem peça desculpa pela demora",
    "no máximo um por mensagem",
    "nenhum em mensagem sobre valor, pagamento, data indisponível ou problema",
    "Mostre o valor do serviço com fatos",
    "atendemos um casamento por dia",
    "ninguém passa na sua frente",
    'Fale sempre como "nós" e "nossa equipe"',
  ]) {
    assert.ok(VOZ_CLIENTE.includes(trecho), `falta "${trecho}"`);
  }
  // Nada de número de preço ou porcentagem escrito à mão (valores vêm das Regras) nem o nome do dono (vai no prompt do cliente).
  assert.doesNotMatch(VOZ_CLIENTE, /R\$|\d+ ?%/);
  assert.doesNotMatch(VOZ_CLIENTE, /Leonardo/i);
});

test("palavras que a marca não usa com clientes", () => {
  for (const ruim of [
    "É a chegada que você sonhou",
    "um dia inesquecível",
    "um verdadeiro conto de fadas",
    "As datas acabam rápido, garanta já!",
    "assim ninguém passa na sua frente",
    "uma experiência exclusiva",
  ]) {
    assert.equal(feriVoz(ruim), true, ruim);
  }
  for (const bom of [
    "Buscamos a noiva onde ela se arruma e a levamos até a cerimônia.",
    "Perfeito, Ana. Anotei o horário.",
    "A data está livre na nossa agenda.",
  ]) {
    assert.equal(feriVoz(bom), false, bom);
  }
});

test("resposta do modelo com palavra proibida: o código acha a palavra e pede para reescrever", () => {
  const texto = "Perfeito, Ana. O *Carro da Noiva* é a chegada que você sonhou, num conversível clássico. Um dia Inesquecível!";
  assert.deepEqual(palavrasProibidas(texto), ["sonhou", "inesquec"]);
  const pedido = pedidoDeVoz(texto);
  assert.match(pedido, /"sonhou"/);
  assert.match(pedido, /Não use ferramentas/);
  assert.match(pedido, /mesmas informações/);
});

test("resposta sem palavra proibida não pede reescrita", () => {
  assert.deepEqual(palavrasProibidas("Olá, Ana. *Sábado, 13/02/2027* está livre na nossa agenda."), []);
  assert.deepEqual(palavrasProibidas("Uma Sonhadora? não; 'sonhos' sim"), ["sonhos"]);
});
