import { test } from "node:test";
import assert from "node:assert/strict";
import type { Alert } from "../gestor/rules.ts";
import { agoLabel, approvalSummary, buildQueue, buildStops, conversasRecentes, conversationNeed, daysLabel, etiquetaConversa, queueCounts, type ConversaEntrada, type QueueInput, type WaitingConversation } from "./hoje.ts";

const now = new Date("2026-10-30T10:00:00Z"); // 07:00 em São Paulo
const today = "2026-10-30";
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000).toISOString();

const base: QueueInput = { now, today, alerts: [], approvals: [], conversations: [], bills: [], margotWhatsappOn: true, whatsappConfigured: true };
const conv = (over: Partial<WaitingConversation> = {}): WaitingConversation => ({
  id: 1,
  name: "Camila & Rafael",
  paused: false,
  windowOpen: true,
  waitingSince: minutesAgo(5),
  lastText: "Vocês esperam para as fotos?",
  ...over,
});
const alert = (over: Partial<Alert>): Alert => ({ type: "pagamento_vencendo", severity: "atencao", title: "Sinal vence amanhã", detail: "R$ 1.040,00", orderId: 4, ...over });

// ─── textos de tempo ─────────────────────────────────────────

test("agoLabel: da hora que passou", () => {
  assert.equal(agoLabel(minutesAgo(0), now), "agora há pouco");
  assert.equal(agoLabel(minutesAgo(1), now), "agora há pouco");
  assert.equal(agoLabel(minutesAgo(35), now), "há 35 min");
  assert.equal(agoLabel(minutesAgo(60), now), "há 1 h");
  assert.equal(agoLabel(minutesAgo(5 * 60 + 40), now), "há 5 h");
  assert.equal(agoLabel(minutesAgo(24 * 60), now), "há 1 dia");
  assert.equal(agoLabel(minutesAgo(3 * 24 * 60 + 5), now), "há 3 dias");
  assert.equal(agoLabel(new Date(now.getTime() + 60_000), now), "agora há pouco"); // relógio adiantado não vira número negativo
});

test("daysLabel", () => {
  assert.equal(daysLabel(0), "hoje");
  assert.equal(daysLabel(1), "amanhã");
  assert.equal(daysLabel(4), "em 4 dias");
  assert.equal(daysLabel(-1), "ontem");
  assert.equal(daysLabel(-3), "há 3 dias");
});

// ─── aprovações ──────────────────────────────────────────────

test("approvalSummary: tira o *negrito*, o pedido de confirmação e separa título de detalhe", () => {
  const s = approvalSummary("Lançar despesa: *Cera e polimento*\nValor: R$ 120,00\nData: hoje · já paga\n\nConfirma? (toque no botão ou responda *sim*)");
  assert.equal(s.title, "Lançar despesa: Cera e polimento");
  assert.equal(s.detail, "Valor: R$ 120,00\nData: hoje · já paga");
});

test("approvalSummary: texto de uma linha só e texto vazio", () => {
  assert.deepEqual(approvalSummary("Entrou um Pix de R$ 1.040,00. Marcar o *sinal* como recebido?\n\nConfirma?"), {
    title: "Entrou um Pix de R$ 1.040,00. Marcar o sinal como recebido?",
    detail: "",
  });
  assert.equal(approvalSummary("").title, "A Margot pede sua confirmação");
});

// ─── conversas ───────────────────────────────────────────────

test("conversa que a Margot está cuidando (ligada, janela aberta, resposta recente) não entra", () => {
  assert.equal(conversationNeed(conv(), { now, margotWhatsappOn: true }), null);
  assert.equal(conversationNeed(conv({ waitingSince: null }), { now, margotWhatsappOn: true }), null);
});

test("conversa assumida pelo Leonardo espera ele, mesmo recém-chegada", () => {
  const n = conversationNeed(conv({ paused: true }), { now, margotWhatsappOn: true })!;
  assert.equal(n.tone, "atencao");
  assert.match(n.title, /escreveu há 5 min e espera você/);
  assert.equal(n.action, "Responder");
});

test("janela de 24h fechada: a Margot não pode responder", () => {
  const n = conversationNeed(conv({ windowOpen: false, waitingSince: minutesAgo(30 * 60) }), { now, margotWhatsappOn: true })!;
  assert.match(n.title, /sem resposta há 1 dia/);
  assert.match(n.detail, /24h do WhatsApp/);
});

test("Margot pausada: toda conversa esperando vira exceção", () => {
  const n = conversationNeed(conv(), { now, margotWhatsappOn: false })!;
  assert.match(n.detail, /pausada no WhatsApp/);
});

test("Margot ligada mas calada há 30 min ou mais: vale conferir", () => {
  assert.equal(conversationNeed(conv({ waitingSince: minutesAgo(29) }), { now, margotWhatsappOn: true }), null);
  const n = conversationNeed(conv({ waitingSince: minutesAgo(35) }), { now, margotWhatsappOn: true })!;
  assert.match(n.title, /há 35 min e a Margot ainda não respondeu/);
});

// ─── fila ────────────────────────────────────────────────────

test("fila vazia quando está tudo em dia", () => {
  assert.deepEqual(buildQueue(base), []);
});

test("ordem: aprovações da Margot primeiro (um toque resolve); depois urgente antes de atenção e, no mesmo nível, alerta, conversa e conta", () => {
  const q = buildQueue({
    ...base,
    approvals: [{ id: 9, text: "Lançar despesa: *Cera*\nConfirma?", createdAt: minutesAgo(10) }],
    alerts: [alert({ severity: "urgente", type: "pagamento_atrasado", title: "Saldo de Vanessa atrasado", orderId: 8 }), alert({})],
    conversations: [conv({ paused: true })],
    bills: [{ id: 3, description: "Pneus", supplier: "", amountCents: 120_000, dueDate: "2026-10-27" }],
  });
  assert.deepEqual(
    q.map((i) => `${i.tone}:${i.kind}`),
    ["atencao:aprovacao", "urgente:alerta", "urgente:conta", "atencao:alerta", "atencao:conversa"],
  );
  assert.deepEqual(queueCounts(q), { total: 5, urgente: 2, aprovacoes: 1 });
});

test("alertas: casamento chegando (informativo) fica só em Próximas paradas; a dois dias, entra", () => {
  const q = buildQueue({
    ...base,
    alerts: [
      alert({ type: "evento_proximo", severity: "info", title: "Casamento em 9 dias", orderId: 5 }),
      alert({ type: "evento_proximo", severity: "atencao", title: "Casamento amanhã", orderId: 6 }),
    ],
  });
  assert.deepEqual(q.map((i) => i.title), ["Casamento amanhã"]);
});

test("alertas apontam para o pedido e dizem o que fazer", () => {
  const [i] = buildQueue({ ...base, alerts: [alert({ type: "reserva_expirando", severity: "urgente", orderId: 4 })] });
  assert.equal(i.href, "/admin/pedidos/4");
  assert.equal(i.actionLabel, "Abrir o pedido");
  const [j] = buildQueue({ ...base, alerts: [alert({ orderId: null })] });
  assert.equal(j.href, "/admin/pedidos");
});

test("aprovação carrega o id para confirmar ou cancelar ali mesmo", () => {
  const [i] = buildQueue({ ...base, approvals: [{ id: 42, text: "Marcar o sinal como recebido?\nConfirma?", createdAt: minutesAgo(3) }] });
  assert.equal(i.kind, "aprovacao");
  assert.equal(i.approvalId, 42);
  assert.equal(i.actionLabel, "Confirmar");
});

test("contas: vencida é urgente, até 3 dias é atenção, mais longe fica de fora", () => {
  const bill = (id: number, dueDate: string | null) => ({ id, description: `Conta ${id}`, supplier: "Posto", amountCents: 10_000, dueDate });
  const q = buildQueue({ ...base, bills: [bill(1, "2026-10-29"), bill(2, "2026-10-30"), bill(3, "2026-11-02"), bill(4, "2026-11-03"), bill(5, null)] });
  assert.deepEqual(q.map((i) => [i.id, i.tone]), [["ct:1", "urgente"], ["ct:2", "atencao"], ["ct:3", "atencao"]]);
  assert.equal(q[0].title, "Conta vencida: Conta 1");
  assert.match(q[0].detail, /R\$\s10\.000,00|R\$\s100,00/);
  assert.match(q[0].detail, /venceu ontem \(29\/10\/2026\)/);
  assert.equal(q[1].title, "Conta vence hoje: Conta 2");
  assert.equal(q[2].title, "Conta vence em 3 dias: Conta 3");
});

test("WhatsApp sem conexão vira um item de sistema logo no topo do nível", () => {
  const q = buildQueue({ ...base, whatsappConfigured: false, alerts: [alert({})] });
  assert.equal(q[0].kind, "sistema");
  assert.equal(q[0].href, "/admin/conexoes");
});

// ─── próximas paradas ────────────────────────────────────────

test("buildStops: só o que ainda vai acontecer, na ordem das datas, com o texto certo", () => {
  const o = (id: number, eventDate: string | null, payments: string[] = []) => ({
    id,
    status: "confirmado",
    statusLabel: "Confirmado",
    eventDate,
    eventTime: "16:30",
    city: "Taquara",
    venue: "Igreja Matriz",
    client: { name: `Casal ${id}` },
    payments: payments.map((status) => ({ status })),
  });
  const stops = buildStops([o(3, "2026-11-20"), o(1, "2026-11-03", ["recebido", "a_receber"]), o(2, "2026-10-29"), o(4, null), o(5, "2026-10-30", ["recebido"])], today);
  assert.deepEqual(stops.map((s) => [s.orderId, s.when, s.pendingPayment]), [[5, "hoje", false], [1, "em 4 dias", true], [3, "em 21 dias", false]]);
  assert.equal(stops[1].place, "Igreja Matriz, Taquara");
  assert.equal(buildStops([o(1, "2026-11-03"), o(2, "2026-11-04")], today, 1).length, 1);
});

test("buildStops: casamento que só está na Google Agenda entra com o nome, o link e a etiqueta; sem pedido no painel", () => {
  const stops = buildStops([], today, 5, [
    { date: "2026-12-05", time: "", title: "Casamento Bia & Caio", also: [], location: "", link: "https://calendar.example/bia" },
    { date: "2026-12-19", time: "16:00", title: "Entrega de noiva: Lara e Rafa", also: ["Casamento - Rafael Mendes Costa"], location: "Igreja Matriz, Taquara", link: "https://calendar.example/lara" },
  ]);
  assert.deepEqual(stops.map((s) => [s.source, s.orderId, s.client, s.eventDate, s.when]), [
    ["google", null, "Casamento Bia & Caio", "2026-12-05", "em 36 dias"],
    ["google", null, "Entrega de noiva: Lara e Rafa", "2026-12-19", "em 50 dias"],
  ]);
  assert.equal(stops[0].statusLabel, "Só na Google Agenda");
  assert.equal(stops[0].link, "https://calendar.example/bia");
  assert.deepEqual(stops[1].also, ["Casamento - Rafael Mendes Costa"]);
  assert.equal(stops[1].place, "Igreja Matriz, Taquara");
  assert.equal(stops[1].pendingPayment, false);
});

test("buildStops: dia que já tem pedido no painel não repete o da Google; passado não entra; pedido vem antes no mesmo dia", () => {
  const order = {
    id: 7,
    status: "confirmado",
    statusLabel: "Confirmado",
    eventDate: "2026-11-14",
    eventTime: "",
    city: "Taquara",
    venue: "",
    client: { name: "Casal 7" },
    payments: [],
  };
  const g = (date: string, title: string) => ({ date, time: "", title, also: [], location: "", link: "" });
  const stops = buildStops([order], today, 5, [g("2026-11-14", "Casamento Casal 7"), g("2026-10-20", "Casamento antigo"), g("2026-11-14", "Outro casamento no mesmo dia"), g("2026-11-28", "Casamento Lucas e Nina")]);
  assert.deepEqual(stops.map((s) => [s.source, s.client]), [["pedido", "Casal 7"], ["google", "Casamento Lucas e Nina"]]);
});

test("buildStops: o limite vale para pedidos e Google juntos, na ordem das datas", () => {
  const g = (date: string) => ({ date, time: "", title: `Casamento ${date}`, also: [], location: "", link: "" });
  const stops = buildStops([], today, 2, [g("2026-12-19"), g("2026-11-05"), g("2026-12-05")]);
  assert.deepEqual(stops.map((s) => s.eventDate), ["2026-11-05", "2026-12-05"]);
});

test("buildStops: casamento da Google que já virou pedido aparece como o pedido, com o status dele", () => {
  const g = (id: string, date: string, order?: { id: number; client: string; status: string; statusLabel: string; place?: string; time?: string }) => ({
    id,
    date,
    time: "",
    title: `Casamento ${date}`,
    also: [],
    location: "Igreja Matriz",
    link: "https://calendar.example/e",
    ...(order ? { order } : {}),
  });
  const stops = buildStops([], today, 5, [
    g("e1", "2026-12-05", { id: 7, client: "Bia & Caio", status: "novo", statusLabel: "Novo pedido" }),
    g("e2", "2026-12-19"),
  ]);
  assert.deepEqual(
    stops.map((s) => [s.source, s.orderId, s.client, s.statusLabel, s.eventId]),
    [
      ["pedido", 7, "Bia & Caio", "Novo pedido", ""],
      ["google", null, "Casamento 2026-12-19", "Só na Google Agenda", "e2"],
    ],
  );
});

test("buildStops: pedido ligado a um casamento da Google mostra o local e a hora do pedido; vazios, os da agenda", () => {
  const base = { id: 7, client: "Bia & Caio", status: "novo", statusLabel: "Novo pedido" };
  const g = (id: string, date: string, order: typeof base & { place?: string; time?: string }) => ({
    id,
    date,
    time: "15:00",
    title: `Casamento ${date}`,
    also: [],
    location: "Igreja Matriz",
    link: "",
    order,
  });
  const stops = buildStops([], today, 5, [
    g("e1", "2026-12-05", { ...base, place: "Estância Alto da Serra, Três Coroas", time: "17:00" }),
    g("e2", "2026-12-19", { ...base, id: 8, place: "", time: "" }),
  ]);
  assert.deepEqual(
    stops.map((s) => [s.orderId, s.place, s.eventTime]),
    [
      [7, "Estância Alto da Serra, Três Coroas", "17:00"],
      [8, "Igreja Matriz", "15:00"],
    ],
  );
});

// ─── A nossa equipe deve resposta, "Dispensar" e conversas recentes (02/12/2026) ──

test("a Margot prometeu o retorno da equipe: entra na fila mesmo com a última mensagem sendo dela", () => {
  // Caso de 01/12: ficha completa, aviso ao dono, e a conversa não aparecia (a última mensagem era da Margot).
  const team = { since: minutesAgo(40), reason: "Orçamento do Carro da Noiva: valor por distância" };
  const n = conversationNeed(conv({ clientWaiting: false, waitingSince: null, team }), { now, margotWhatsappOn: true })!;
  assert.equal(n.title, "Camila & Rafael espera a proposta da nossa equipe");
  assert.equal(n.tone, "atencao");
  assert.match(n.detail, /^Orçamento do Carro da Noiva: valor por distância · A Margot avisou há 40 min\.$/);
  assert.equal(n.action, "Responder");
});

test("equipe devendo há 3 h ou mais fica urgente; com a janela fechada, manda responder pelo WhatsApp dele", () => {
  const team = { since: minutesAgo(200), reason: "Cliente pede o reenvio do contrato" };
  const n = conversationNeed(conv({ team, windowOpen: false }), { now, margotWhatsappOn: true })!;
  assert.equal(n.tone, "urgente");
  assert.equal(n.title, "Camila & Rafael espera o retorno da nossa equipe");
  assert.match(n.detail, /responda pelo seu\.$/);
  assert.equal(n.action, "Abrir a conversa");
});

test("conversa dispensada (clientWaiting falso e sem equipe devendo) sai da fila", () => {
  assert.equal(conversationNeed(conv({ paused: true, clientWaiting: false }), { now, margotWhatsappOn: true }), null);
});

test("item de conversa leva o id para o botão Dispensar; os outros, não", () => {
  const q = buildQueue({ ...base, conversations: [conv({ id: 7, paused: true })], bills: [] });
  assert.equal(q[0].kind, "conversa");
  assert.equal(q[0].contactId, 7);
  const a = buildQueue({ ...base, approvals: [{ id: 3, text: "Confirma?", createdAt: minutesAgo(1) }] });
  assert.equal(a[0].contactId, undefined);
});

const entrada = (over: Partial<ConversaEntrada> = {}): ConversaEntrada => ({
  id: 1,
  name: "Ana",
  isOwner: false,
  ignored: false,
  paused: false,
  windowOpen: true,
  lastMessageAt: minutesAgo(10),
  clientWaiting: false,
  team: null,
  order: null,
  last: { direction: "out", author: "margot", type: "text", text: "Para eu preparar a sua proposta, *qual é a data do casamento*?", at: minutesAgo(10) },
  ...over,
});

test("conversas recentes: sem a do dono e sem ignoradas, da mais nova para a mais velha, com quem falou por último", () => {
  const lista = conversasRecentes([
    entrada({ id: 1, name: "Ana", last: { direction: "in", author: "cliente", type: "text", text: "13/02/2027", at: minutesAgo(30) } }),
    entrada({ id: 2, name: "Bia", last: { direction: "out", author: "leonardo", type: "text", text: "Olá, Bia! Segue a proposta.", at: minutesAgo(5) } }),
    entrada({ id: 3, name: "Você", isOwner: true }),
    entrada({ id: 4, name: "Spam", ignored: true }),
    entrada({ id: 5, name: "Cris", last: null }),
  ]);
  assert.deepEqual(lista.map((c) => c.id), [2, 1]);
  assert.equal(lista[0].preview, "Você: Olá, Bia! Segue a proposta.");
  assert.equal(lista[0].status, "Você respondeu");
  assert.equal(lista[1].preview, "13/02/2027");
});

test("etiqueta da conversa diz quem espera quem", () => {
  assert.deepEqual(etiquetaConversa(entrada({ team: { since: minutesAgo(5), reason: "Orçamento: valor por distância" } })), { status: "Espera a proposta", tone: "warn" });
  assert.deepEqual(etiquetaConversa(entrada({ clientWaiting: true, paused: true })), { status: "Espera você", tone: "warn" });
  assert.deepEqual(etiquetaConversa(entrada({ clientWaiting: true, windowOpen: false })), { status: "Sem resposta há mais de 24 h", tone: "warn" });
  assert.deepEqual(etiquetaConversa(entrada({ clientWaiting: true })), { status: "Margot respondendo", tone: "info" });
  assert.deepEqual(etiquetaConversa(entrada()), { status: "Margot atendendo", tone: "ok" });
  assert.equal(conversasRecentes([entrada()], 5)[0].orderLabel, null);
  assert.equal(conversasRecentes([entrada({ order: { id: 9, statusLabel: "Orçamento enviado" } })], 5)[0].orderLabel, "#9 · Orçamento enviado");
});

test("prévia das conversas sem os asteriscos do negrito e motivo com letra maiúscula", () => {
  const [c] = conversasRecentes([entrada()]);
  assert.equal(c.preview, "Margot: Para eu preparar a sua proposta, qual é a data do casamento?");
  const n = conversationNeed(conv({ team: { since: minutesAgo(5), reason: "a Margot disse que a nossa equipe responde por aqui" } }), { now, margotWhatsappOn: true })!;
  assert.match(n.detail, /^A Margot disse que a nossa equipe responde por aqui · /);
});
