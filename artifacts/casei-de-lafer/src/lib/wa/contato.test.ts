import { test } from "node:test";
import assert from "node:assert/strict";
import { avisoNomePedido, listaDeNomes, momentoDoContato, pedeNome, procuraDonaAntiga, soCumprimento } from "./contato.ts";

// Nomes fictícios: os de verdade ficam em Regras.
const NOMES = listaDeNomes("Fulana, Fulaninha; Fu\nDona Beltrana");

test("lista de nomes: vírgula, ponto e vírgula ou linha; nome curto demais não entra", () => {
  assert.deepEqual(NOMES, ["Fulana", "Fulaninha", "Dona Beltrana"]);
  assert.deepEqual(listaDeNomes(""), []);
});

test("só cumprimento", () => {
  for (const t of ["Oi", "oii", "Tudo bem?", "Olá, boa tarde! Tudo bem?", "Boa noite 😊", "Oi, tudo bem com você?", "Bom dia Margot"]) {
    assert.equal(soCumprimento([t]), true, t);
  }
  assert.equal(soCumprimento(["Oi", "Tudo bem?"]), true);
  for (const t of ["Quero um orçamento", "Oi, qual o valor?", "Oi, é da empresa do carro?", "[image]", "Oi Fulana", "12/12", ""]) {
    assert.equal(soCumprimento([t]), false, t);
  }
  assert.equal(soCumprimento([]), false);
});

test("quem procura a dona antiga do número é engano", () => {
  for (const t of ["Oi Fulana", "Oi, Fulana! Tudo bem?", "Boa tarde fulaninha, consegue me atender amanhã?", "Fulana, tudo bem?", "É a Fulana?", "Oi, esse número é da Fulana?", "Oi\nFulana?"]) {
    assert.equal(procuraDonaAntiga([t], NOMES), true, t);
  }
  assert.equal(procuraDonaAntiga(["Oi", "Tudo bem?", "Fulana?"], NOMES), true);
});

test("cliente de verdade segue para a Margot, mesmo que erre o nome ou se chame assim", () => {
  for (const t of [
    "Oi Fulana, quero o carro para o meu casamento",
    "Oi Fulana, quero um orçamento",
    "Oi, aqui é a Fulana",
    "Oi, Fulana aqui",
    "Oi, sou a Fulana e vi o anúncio",
    "Oi, é a Fulana, queria uma informação",
    "Boa tarde, quem me indicou foi a Fulana",
    "Oi, tudo bem?",
  ]) {
    assert.equal(procuraDonaAntiga([t], NOMES), false, t);
  }
  assert.equal(procuraDonaAntiga(["Oi Fulana", "Vocês alugam o carro?"], NOMES), false);
  assert.equal(procuraDonaAntiga(["Oi Fulana"], []), false, "sem nomes em Regras, nada muda");
});

test("momento do contato: o cumprimento sozinho não pede a apresentação completa", () => {
  const m = (firstContact: boolean, soCumprimentoAgora: boolean, soCumprimentoAntes: boolean) =>
    momentoDoContato({ firstContact, soCumprimentoAgora, soCumprimentoAntes });
  assert.match(m(true, true, false), /saudação curta/);
  assert.match(m(true, false, false), /Siga o passo 1: saudação, apresentação, site/);
  assert.match(m(false, false, true), /não se apresente de novo.*site/);
  assert.match(m(false, true, true), /responda curto/);
  assert.match(m(false, false, false), /Vocês já conversaram/);
});

test("conta os pedidos do nome do casal, sem confundir com o contrato nem com o nome do lugar", () => {
  assert.equal(pedeNome("Para montar a proposta, *qual é o nome do casal*?"), true);
  assert.equal(pedeNome("Só preciso saber *o nome de vocês*."), true);
  assert.equal(pedeNome("Pode me dizer o nome do casal"), true);
  assert.equal(pedeNome("Para o termo, me passe o nome completo, o CPF e o endereço."), false);
  assert.equal(pedeNome("*Qual é o nome do lugar* da cerimônia?"), false);
  assert.equal(pedeNome("Obrigada, já anotei o nome de vocês."), false);
  assert.equal(avisoNomePedido(0, "Ana"), "");
  assert.match(avisoNomePedido(2, "Ana"), /já pediu 2 vezes\. Não peça de novo.*"Ana"/);
  assert.match(avisoNomePedido(1, ""), /"Cliente do WhatsApp"/);
});
