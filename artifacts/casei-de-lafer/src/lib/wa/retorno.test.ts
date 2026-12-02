import { test } from "node:test";
import assert from "node:assert/strict";
import { avisoDaPromessa, LEMBRETE_AVISO, prometeRetornoDaEquipe } from "./retorno.ts";

test("acha a promessa de retorno da equipe (casos de 30/11 e 01/12)", () => {
  for (const t of [
    "O Carro da Noiva parte de R$ 2.600,00. Como o valor final depende do trajeto, a nossa equipe o confirma e responde pessoalmente por aqui mesmo.",
    "A cidade fica fora da nossa região de valor-base. Já avisei a nossa equipe, que confirma o valor e responde pessoalmente por aqui mesmo.",
    "Recebi tudo. A nossa equipe confere o trajeto e envia a proposta com o valor exato por aqui mesmo.",
    "A nossa equipe já foi avisada e te responde em breve.",
    "Vou passar para a nossa equipe, tudo bem?",
    "A equipe vai te enviar a proposta.",
    "Nossa equipe confere e confirma a reserva em seguida.",
  ]) {
    assert.equal(prometeRetornoDaEquipe(t), true, t);
  }
});

test("não confunde com o que não é promessa de retorno", () => {
  for (const t of [
    "Boa noite, Ana! Eu sou a Margot, da Eu Casei de Lafer, e vou cuidar do seu atendimento.",
    "Para eu preparar a sua proposta, *qual é a data do casamento*?",
    "Fotos, serviços e como tudo funciona estão em https://www.eucaseidelafer.com.",
    "O próximo passo é falar com a nossa equipe no WhatsApp para o sinal.",
    "Se tiver qualquer dúvida, a nossa equipe está à disposição.",
    "Para passar tudo à equipe, preciso de mais alguns dados. *Qual é o horário da cerimônia*?",
  ]) {
    assert.equal(prometeRetornoDaEquipe(t), false, t);
  }
});

test("o lembrete manda chamar a ferramenta com a ficha ou pedir o que falta, sem prometer", () => {
  assert.match(LEMBRETE_AVISO, /encaminhar_para_equipe/);
  assert.match(LEMBRETE_AVISO, /valor_distancia/);
  assert.match(LEMBRETE_AVISO, /não prometa retorno da equipe/);
  assert.match(LEMBRETE_AVISO, /sem falar deste aviso/);
});

test("aviso do próprio código ao dono: quem, o que a pessoa disse e o que a Margot prometeu", () => {
  const a = avisoDaPromessa({
    nome: "Ana",
    telefone: "+55 (54) 90000-0000",
    pedido: null,
    falaDaPessoa: "16:30\nAna e Beto",
    resposta: "Já tenho tudo. A nossa equipe confirma o valor e responde pessoalmente por aqui mesmo.",
  });
  assert.match(a.text, /^🙋 Ana \(\+55 \(54\) 90000-0000\) espera a nossa equipe\./);
  assert.match(a.text, /Cliente: “16:30 Ana e Beto”/);
  assert.match(a.text, /Margot: “Já tenho tudo/);
  assert.ok(a.summary.length < 200);
  assert.ok(!a.summary.includes("\n"));
});
