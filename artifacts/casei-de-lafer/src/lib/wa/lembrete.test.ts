import { test } from "node:test";
import assert from "node:assert/strict";
import { horaLocal, precisaLembrete, textoLembrete, type ConversaParada } from "./lembrete.ts";

// 15h em São Paulo (18h UTC).
const now = new Date("2026-11-04T18:00:00Z");
const h = (n: number) => new Date(now.getTime() - n * 3_600_000);
const base: ConversaParada = {
  isOwner: false,
  ignored: false,
  paused: false,
  blocked: false,
  lastInboundAt: h(6),
  last: { direction: "out", author: "margot", kind: "", createdAt: h(5.9) },
  lembradoDepois: false,
  pedidoFechado: false,
  pareceLead: true,
};

test("lead quieto há 6 h depois da resposta da Margot recebe lembrete", () => {
  assert.equal(horaLocal(now), 15);
  assert.equal(precisaLembrete(base, now), true);
});

test("não lembra cedo demais, nem com a janela fechando, nem fora do horário", () => {
  assert.equal(precisaLembrete({ ...base, lastInboundAt: h(2) }, now), false);
  assert.equal(precisaLembrete({ ...base, lastInboundAt: h(23.8) }, now), false);
  assert.equal(precisaLembrete(base, new Date("2026-11-05T01:30:00Z")), false); // 22h30 local
  assert.equal(precisaLembrete(base, new Date("2026-11-04T11:00:00Z")), false); // 8h local
});

test("uma vez só, e nunca para dono, ignorada, pausada, pedido fechado ou quem não parece lead", () => {
  assert.equal(precisaLembrete({ ...base, lembradoDepois: true }, now), false);
  assert.equal(precisaLembrete({ ...base, last: { ...base.last!, kind: "lembrete" } }, now), false);
  assert.equal(precisaLembrete({ ...base, last: { ...base.last!, direction: "in" } }, now), false);
  assert.equal(precisaLembrete({ ...base, last: { ...base.last!, author: "leonardo" } }, now), false);
  for (const k of ["isOwner", "ignored", "paused", "blocked", "pedidoFechado"] as const) assert.equal(precisaLembrete({ ...base, [k]: true }, now), false);
  assert.equal(precisaLembrete({ ...base, pareceLead: false }, now), false);
});

test("texto usa o primeiro nome", () => {
  assert.match(textoLembrete("Ana & Beto"), /^Olá, Ana\./);
  assert.match(textoLembrete(""), /^Olá\. Sigo à disposição/);
});

test("lembrete retoma o que ficou pedido em negrito, sem oferecer outra data nem a proposta fora de contexto", () => {
  const t = textoLembrete("Ana", "Boa notícia: *sábado, 13/02/2027* está livre. Para seguirmos, *onde você pretende se arrumar* e *onde será a cerimônia*?");
  assert.equal(t, "Olá, Ana. Para seguirmos com a sua proposta, só preciso saber *onde você pretende se arrumar* e *onde será a cerimônia*. Assim que puder, é só me contar por aqui.");
  assert.match(textoLembrete("Ana", "Para começar, *Qual é a data do casamento*?"), /só preciso saber \*qual é a data do casamento\*\./);
  // Data e valor em negrito não são pedido; sem pedido, o texto é o geral.
  assert.match(textoLembrete("Ana", "O Carro da Noiva custa *a partir de R$ 2.600,00*. *Sábado, 13/02* está livre."), /Sigo à disposição/);
  for (const texto of [textoLembrete("Ana"), textoLembrete("Ana", "*qual é o horário da cerimônia*?")]) {
    assert.doesNotMatch(texto, /outra data|envio a proposta|sonh|inesquec/i);
  }
});

test("lembrete: só depois de 3 h da nossa última mensagem; vale para a mensagem que a secretária mandou pelo dono", () => {
  // O dono respondeu 8 h depois da pessoa: nada de lembrete 10 minutos depois da resposta dele.
  const tarde = { ...base, lastInboundAt: h(8), last: { direction: "out", author: "leonardo", kind: "pelo_leonardo", createdAt: h(0.2) } };
  assert.equal(precisaLembrete(tarde, now), false);
  assert.equal(precisaLembrete({ ...tarde, last: { ...tarde.last, createdAt: h(3.5) } }, now), true);
  // Mensagem do dono pelo painel continua sem lembrete (ela pausa a Margot e é conversa dele).
  assert.equal(precisaLembrete({ ...tarde, last: { ...tarde.last, kind: "", createdAt: h(3.5) } }, now), false);
});

test("quando a nossa equipe deve a resposta, a cliente não recebe lembrete", () => {
  assert.equal(precisaLembrete({ ...base, equipeDeve: true }, now), false);
});

import { falaDoServico } from "./lembrete.ts";

test("a mensagem pronta do anúncio (\"Quero um orçamento\") é lead", () => {
  assert.equal(falaDoServico("Quero um orçamento"), true);
  assert.equal(falaDoServico("Gostaria de um orcamento"), true);
});

test("lead é quem fala do serviço; valor sozinho não conta", () => {
  assert.equal(falaDoServico("oii\nqual o valor da progressiva?"), false);
  assert.equal(falaDoServico("Qual o valor do carro para o casamento?"), true);
  assert.equal(falaDoServico("Oi! Vi o anúncio que o dia 12/12/2026 (sábado) está livre."), false);
  assert.equal(falaDoServico("Oi! Vi no site que o dia 12/12 está livre. Quero saber sobre o MP Lafer para essa data."), true);
  assert.equal(falaDoServico("vocês fazem ensaio pré-wedding?"), true);
  assert.equal(falaDoServico("A NOIVA vai se arrumar no salão"), true);
});

test("o lembrete não pede o nome do casal nem repete o que já tinha sido pedido antes (caso de 12/2026)", () => {
  const generico = textoLembrete("Ana");
  assert.equal(textoLembrete("Ana", "Para seguir, *qual é o nome do casal*?"), generico);
  assert.equal(textoLembrete("Ana", "E *qual é a data do ensaio*?", ["Olá! *Qual é a data do ensaio*?"]), generico);
  assert.match(textoLembrete("Ana", "*Qual é a data do ensaio* e *qual é o nome do casal*?"), /só preciso saber \*qual é a data do ensaio\*\./);
});
