import { test } from "node:test";
import assert from "node:assert/strict";
import {
  avisoNomePedido,
  conversaELead,
  falaDeDocumento,
  falaDoNosso,
  listaDeNomes,
  momentoDoContato,
  pedeNome,
  quemProcura,
  soCumprimento,
} from "./contato.ts";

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
    assert.ok(quemProcura([t], NOMES), t);
  }
  assert.ok(quemProcura(["Oi", "Tudo bem?", "Fulana?"], NOMES));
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
    assert.equal(quemProcura([t], NOMES), null, t);
  }
  assert.equal(quemProcura(["Oi Fulana", "Vocês alugam o carro?"], NOMES), null);
  assert.equal(quemProcura(["Oi Fulana"], []), null, "sem nomes em Regras, nada muda");
});

test("momento do contato: cumprimento é curto e assunto em dúvida vira pergunta, não apresentação", () => {
  const m = (firstContact: boolean, soCumprimentoAgora: boolean, soCumprimentoAntes: boolean, assuntoClaro = true) =>
    momentoDoContato({ firstContact, soCumprimentoAgora, soCumprimentoAntes, assuntoClaro });
  assert.match(m(true, true, false, false), /saudação curta/);
  assert.match(m(true, false, false), /Siga o passo 1: saudação, apresentação, site/);
  assert.match(m(true, false, false, false), /pergunta leve do passo 0, sem apresentação/);
  assert.match(m(false, false, true), /não se apresente de novo.*site/);
  assert.match(m(false, false, true, false), /pergunta leve do passo 0/);
  assert.match(m(false, true, true), /responda curto/);
  assert.match(m(false, false, false), /Vocês já conversaram/);
});

test("o assunto decide, sem depender de nome: música para casamento não é com a gente", () => {
  for (const t of ["Quero saber do carro", "Quanto é o aluguel?", "Quero um orçamento", "Vocês fazem ensaio?", "Vai ter banda, e quero o Lafer para a noiva", "Vi o anúncio"]) {
    assert.equal(falaDoNosso([t]), true, t);
  }
  for (const t of ["Oi Fulana", "Me manda o contrato de novo?", "Queria contratar o cantor para o meu casamento", "Que horas é o ensaio da banda?", "Quanto custa o show?"]) {
    assert.equal(falaDoNosso([t]), false, t);
  }
});

test("documento de algo já combinado; pedir um orçamento novo não entra", () => {
  for (const t of ["me manda o contrato de novo?", "segue o comprovante", "pode reenviar o orçamento que pedi?", "me manda o orçamento de novo"]) {
    assert.equal(falaDeDocumento([t]), true, t);
  }
  for (const t of ["Quero um orçamento", "me manda um orçamento?", "Quero contratar"]) assert.equal(falaDeDocumento([t]), false, t);
});

test("lead é só quem quer o carro", () => {
  const c = (recebidas: string[], nossas: string[] = [], over = {}) => conversaELead({ temPedido: false, veioDeAnuncio: false, recebidas, nossas, ...over });
  assert.equal(c(["Oi"], ["Oii! Como posso ajudar?"]), false);
  assert.equal(c(["Oi Fulana", "me manda o contrato"], ["Você quer falar sobre o aluguel do carro ou está procurando outra pessoa?"]), false);
  assert.equal(c(["quero saber do carro"]), true);
  assert.equal(c(["Quanto fica?", "12/12, em Gramado"], ["*Qual é a data do casamento*?"]), true, "respondeu ao atendimento");
  assert.equal(c(["Oi"], [], { veioDeAnuncio: true }), true);
  assert.equal(c(["Oi"], [], { temPedido: true }), true);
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
