// Tela "Hoje": o que precisa do Leonardo agora e as próximas paradas. Regra pura (sem banco), testada em hoje.test.ts.
// A fila junta quatro fontes: aprovações pedidas pela Margot, alertas do negócio, conversas que a Margot não
// resolve sozinha e contas a pagar. Conversa que a Margot está cuidando não entra: o ponto é só mostrar exceções.

import { diffDays, formatBRL, formatDateBR, type Alert } from "../gestor/rules.ts";
import type { Booking } from "../google/bookings.ts";
import { avisoDeOrcamento, URGENTE_APOS_MS } from "../wa/situacao.ts";

export type Tone = "urgente" | "atencao" | "info";
export type QueueKind = "aprovacao" | "sistema" | "alerta" | "conversa" | "conta";

export interface QueueItem {
  id: string;
  kind: QueueKind;
  tone: Tone;
  title: string;
  detail: string;
  href: string;
  actionLabel: string;
  /** Só nas aprovações: id da mensagem da Margot que espera o "sim". */
  approvalId?: number;
  /** Só nas conversas: id da conversa, para o botão "Dispensar" (já respondi por fora / nada a responder). */
  contactId?: number;
}

export interface PendingApproval {
  id: number;
  text: string;
  createdAt: string;
}

export interface WaitingConversation {
  id: number;
  name: string;
  paused: boolean;
  windowOpen: boolean;
  /** Quando a pessoa escreveu a última mensagem que ainda não foi respondida. */
  waitingSince: string | null;
  lastText: string;
  /** A pessoa espera resposta (escreveu por último ou só recebeu o acolhimento automático). Sem o campo: sim. */
  clientWaiting?: boolean;
  /** A Margot chamou a nossa equipe e o dono ainda não respondeu à pessoa (situacao.ts). */
  team?: { since: string; reason: string } | null;
}

export interface OpenBill {
  id: number;
  description: string;
  supplier: string;
  amountCents: number;
  dueDate: string | null;
}

export interface QueueInput {
  now: Date;
  /** AAAA-MM-DD no fuso de São Paulo. */
  today: string;
  alerts: Alert[];
  approvals: PendingApproval[];
  conversations: WaitingConversation[];
  bills: OpenBill[];
  margotWhatsappOn: boolean;
  whatsappConfigured: boolean;
}

/** Minutos sem resposta, com a Margot ligada, a partir dos quais vale conferir a conversa. */
export const SLOW_REPLY_MINUTES = 30;
/** Conta que vence nesse prazo (em dias) entra na fila. */
export const BILL_SOON_DAYS = 3;

// ─── Textos de tempo ─────────────────────────────────────────

/** "agora há pouco", "há 35 min", "há 3 h", "há 2 dias". */
export function agoLabel(from: Date | string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(from).getTime()) / 60_000));
  if (minutes < 2) return "agora há pouco";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return `há ${days} dia${days > 1 ? "s" : ""}`;
}

/** "hoje", "amanhã", "em 4 dias", "ontem", "há 3 dias". */
export function daysLabel(days: number): string {
  if (days === 0) return "hoje";
  if (days === 1) return "amanhã";
  if (days === -1) return "ontem";
  return days > 0 ? `em ${days} dias` : `há ${-days} dias`;
}

function clip(text: string, max = 90): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

// ─── Aprovações pedidas pela Margot ──────────────────────────

/** O texto vem pronto para o WhatsApp (*negrito*, "Confirma?"). Aqui vira título e detalhe em texto simples. */
export function approvalSummary(text: string): { title: string; detail: string } {
  const lines = text
    .replace(/\*/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^confirma\?/i.test(l));
  return { title: lines[0] ?? "A Margot pede sua confirmação", detail: lines.slice(1).join("\n") };
}

// ─── Fila ────────────────────────────────────────────────────

const TONE_ORDER: Record<Tone, number> = { urgente: 0, atencao: 1, info: 2 };
const KIND_ORDER: Record<QueueKind, number> = { aprovacao: 0, sistema: 1, alerta: 2, conversa: 3, conta: 4 };

const ALERT_ACTION: Record<Alert["type"], string> = {
  data_em_conflito: "Resolver a data",
  reserva_expirando: "Abrir o pedido",
  pagamento_atrasado: "Ver o pagamento",
  pagamento_vencendo: "Ver o pagamento",
  orcamento_sem_resposta: "Fazer o follow-up",
  evento_proximo: "Ver o evento",
  pedido_novo: "Montar o orçamento",
};

/** Por que esta conversa precisa do Leonardo (ou null se a Margot está cuidando dela). */
export function conversationNeed(
  c: WaitingConversation,
  ctx: { now: Date; margotWhatsappOn: boolean },
): { tone: Tone; title: string; detail: string; action: string } | null {
  // A nossa equipe deve uma resposta (a Margot prometeu o retorno): aparece mesmo com a última mensagem sendo dela.
  if (c.team) {
    const since = agoLabel(c.team.since, ctx.now);
    const late = ctx.now.getTime() - new Date(c.team.since).getTime() >= URGENTE_APOS_MS;
    const janela = c.windowOpen ? "" : " Passaram as 24h do WhatsApp: responda pelo seu.";
    const motivo = c.team.reason ? clip(c.team.reason.charAt(0).toUpperCase() + c.team.reason.slice(1), 120) : "";
    return {
      tone: late ? "urgente" : "atencao",
      title: `${c.name} espera ${avisoDeOrcamento(c.team.reason) ? "a proposta" : "o retorno"} da nossa equipe`,
      detail: `${motivo ? `${motivo} · ` : ""}A Margot avisou ${since}.${janela}`.trim(),
      action: c.windowOpen ? "Responder" : "Abrir a conversa",
    };
  }
  if (c.clientWaiting === false || !c.waitingSince) return null;
  const since = agoLabel(c.waitingSince, ctx.now);
  const minutes = (ctx.now.getTime() - new Date(c.waitingSince).getTime()) / 60_000;
  const quote = c.lastText ? `“${clip(c.lastText)}”` : "";
  if (c.paused) {
    return { tone: "atencao", title: `${c.name} escreveu ${since} e espera você`, detail: `Você assumiu esta conversa; a Margot não responde nela. ${quote}`.trim(), action: "Responder" };
  }
  if (!c.windowOpen) {
    return {
      tone: "atencao",
      title: `${c.name} está sem resposta ${since}`,
      detail: `Passaram as 24h do WhatsApp, e a Margot só pode responder dentro desse prazo. Responda pelo seu WhatsApp. ${quote}`.trim(),
      action: "Abrir a conversa",
    };
  }
  if (!ctx.margotWhatsappOn) {
    return { tone: "atencao", title: `${c.name} escreveu ${since} e espera resposta`, detail: `A Margot está pausada no WhatsApp. ${quote}`.trim(), action: "Responder" };
  }
  if (minutes >= SLOW_REPLY_MINUTES) {
    return { tone: "atencao", title: `${c.name} escreveu ${since} e a Margot ainda não respondeu`, detail: `Vale conferir a conversa. ${quote}`.trim(), action: "Abrir a conversa" };
  }
  return null;
}

export function buildQueue(input: QueueInput): QueueItem[] {
  const { now, today, alerts, approvals, conversations, bills } = input;
  const items: QueueItem[] = [];

  for (const a of approvals) {
    const s = approvalSummary(a.text);
    items.push({
      id: `ap:${a.id}`,
      kind: "aprovacao",
      tone: "atencao",
      title: s.title,
      detail: s.detail,
      href: "/admin/conversas",
      actionLabel: "Confirmar",
      approvalId: a.id,
    });
  }

  if (!input.whatsappConfigured) {
    items.push({
      id: "sys:whatsapp",
      kind: "sistema",
      tone: "atencao",
      title: "O WhatsApp da Margot ainda não está conectado",
      detail: "Sem isso, ela não atende clientes nem avisa você. Veja o que falta em Conexões.",
      href: "/admin/conexoes",
      actionLabel: "Ver o que falta",
    });
  }

  for (const al of alerts) {
    // Casamento chegando só aparece aqui quando é questão de dias; o resto fica em "Próximas paradas".
    if (al.type === "evento_proximo" && al.severity === "info") continue;
    items.push({
      id: `al:${al.type}:${al.orderId ?? "x"}:${al.title}`,
      kind: "alerta",
      tone: al.severity,
      title: al.title,
      detail: al.detail,
      href: al.orderId ? `/admin/pedidos/${al.orderId}` : "/admin/pedidos",
      actionLabel: ALERT_ACTION[al.type] ?? "Abrir",
    });
  }

  for (const c of conversations) {
    const need = conversationNeed(c, { now, margotWhatsappOn: input.margotWhatsappOn });
    if (!need) continue;
    items.push({
      id: `cv:${c.id}`,
      kind: "conversa",
      tone: need.tone,
      title: need.title,
      detail: need.detail,
      href: `/admin/conversas/${c.id}`,
      actionLabel: need.action,
      contactId: c.id,
    });
  }

  for (const b of bills) {
    if (!b.dueDate) continue;
    const days = diffDays(today, b.dueDate);
    if (days > BILL_SOON_DAYS) continue;
    const who = b.supplier ? ` · ${b.supplier}` : "";
    if (days < 0) {
      items.push({
        id: `ct:${b.id}`,
        kind: "conta",
        tone: "urgente",
        title: `Conta vencida: ${b.description}`,
        detail: `${formatBRL(b.amountCents)}${who} · venceu ${daysLabel(days)} (${formatDateBR(b.dueDate)}).`,
        href: "/admin/financeiro?aba=contas",
        actionLabel: "Ver a conta",
      });
    } else {
      items.push({
        id: `ct:${b.id}`,
        kind: "conta",
        tone: "atencao",
        title: `Conta vence ${daysLabel(days)}: ${b.description}`,
        detail: `${formatBRL(b.amountCents)}${who} · até ${formatDateBR(b.dueDate)}.`,
        href: "/admin/financeiro?aba=contas",
        actionLabel: "Ver a conta",
      });
    }
  }

  // Pedidos de confirmação da Margot vêm primeiro: resolvem com um toque e muitas vezes destravam o resto da fila.
  const approvalFirst = (k: QueueKind) => (k === "aprovacao" ? 0 : 1);
  return items
    .map((it, i) => ({ it, i }))
    .sort(
      (a, b) =>
        approvalFirst(a.it.kind) - approvalFirst(b.it.kind) ||
        TONE_ORDER[a.it.tone] - TONE_ORDER[b.it.tone] ||
        KIND_ORDER[a.it.kind] - KIND_ORDER[b.it.kind] ||
        a.i - b.i,
    )
    .map(({ it }) => it);
}

export function queueCounts(queue: QueueItem[]) {
  return {
    total: queue.length,
    urgente: queue.filter((q) => q.tone === "urgente").length,
    aprovacoes: queue.filter((q) => q.kind === "aprovacao").length,
  };
}

// ─── Próximas paradas (casamentos que vêm aí) ────────────────

export interface StopInput {
  id: number;
  status: string;
  statusLabel: string;
  eventDate: string | null;
  eventTime: string;
  city: string;
  venue: string;
  client: { name: string };
  payments: { status: string }[];
}

/**
 * Casamento da Google Agenda; `order` quando já foi criado um pedido a partir dele (ainda sem reserva, por exemplo).
 * `place` e `time` são os do pedido (o dono pode ter corrigido no formulário); vazios, vale o que está na agenda.
 */
export interface LinkedBooking extends Booking {
  order?: { id: number; client: string; status: string; statusLabel: string; place?: string; time?: string };
}

export interface Stop {
  /** pedido = pedido do painel; google = casamento que só está na Google Agenda, sem pedido no painel. */
  source: "pedido" | "google";
  orderId: number | null;
  client: string;
  status: string;
  statusLabel: string;
  eventDate: string;
  eventTime: string;
  place: string;
  days: number;
  when: string;
  pendingPayment: boolean;
  /** Só nas paradas da Google Agenda: link do evento, os outros compromissos do mesmo dia e o id do evento (para criar o pedido). */
  link: string;
  also: string[];
  eventId: string;
}

/**
 * Próximos casamentos: os pedidos reservados/confirmados e, junto, os casamentos que estão só na Google Agenda.
 * Se o dia já tem pedido, o casamento da agenda não aparece de novo (é o mesmo).
 */
export function buildStops(orders: StopInput[], today: string, limit = 5, google: LinkedBooking[] = []): Stop[] {
  const stops: Stop[] = [];
  for (const o of orders) {
    if (!o.eventDate) continue;
    const days = diffDays(today, o.eventDate);
    if (days < 0) continue;
    stops.push({
      source: "pedido",
      orderId: o.id,
      client: o.client.name,
      status: o.status,
      statusLabel: o.statusLabel,
      eventDate: o.eventDate,
      eventTime: o.eventTime,
      place: [o.venue, o.city].filter(Boolean).join(", "),
      days,
      when: daysLabel(days),
      pendingPayment: o.payments.some((p) => p.status === "a_receber" || p.status === "atrasado"),
      link: "",
      also: [],
      eventId: "",
    });
  }
  const withOrder = new Set(stops.map((s) => s.eventDate));
  for (const g of google) {
    if (withOrder.has(g.date)) continue;
    const days = diffDays(today, g.date);
    if (days < 0) continue;
    // Casamento da Google que já virou pedido (ainda sem reserva): aparece como o pedido, não como "só na Google".
    stops.push(
      g.order
        ? {
            source: "pedido",
            orderId: g.order.id,
            client: g.order.client,
            status: g.order.status,
            statusLabel: g.order.statusLabel,
            eventDate: g.date,
            eventTime: g.order.time || g.time,
            place: g.order.place || g.location,
            days,
            when: daysLabel(days),
            pendingPayment: false,
            link: "",
            also: [],
            eventId: "",
          }
        : {
            source: "google",
            orderId: null,
            client: g.title,
            status: "google",
            statusLabel: "Só na Google Agenda",
            eventDate: g.date,
            eventTime: g.time,
            place: g.location,
            days,
            when: daysLabel(days),
            pendingPayment: false,
            link: g.link,
            also: g.also,
            eventId: g.id,
          },
    );
  }
  return stops
    .sort((a, b) => a.days - b.days || Number(a.source === "google") - Number(b.source === "google") || (a.orderId ?? 0) - (b.orderId ?? 0))
    .slice(0, limit);
}

// ─── Conversas recentes (a "palhinha" do que a Margot está fazendo) ──

export interface ConversaEntrada {
  id: number;
  name: string;
  isOwner: boolean;
  ignored: boolean;
  paused: boolean;
  windowOpen: boolean;
  lastMessageAt: string | null;
  clientWaiting?: boolean;
  team?: { since: string; reason: string } | null;
  order: { id: number; statusLabel: string } | null;
  last: { direction: string; author: string; type: string; text: string; at: string } | null;
}

export type ConversaTom = "ok" | "info" | "warn" | "neutral";

export interface ConversaRecente {
  id: number;
  name: string;
  /** Hora da última mensagem (ISO). */
  at: string;
  /** "Margot: …", "Você: …" ou o texto da pessoa. */
  preview: string;
  status: string;
  tone: ConversaTom;
  orderLabel: string | null;
}

const AUTOR: Record<string, string> = { margot: "Margot", leonardo: "Você", sistema: "Automático" };

/** Situação da conversa em uma etiqueta, do ponto de vista do dono. */
export function etiquetaConversa(c: ConversaEntrada): { status: string; tone: ConversaTom } {
  if (c.team) return { status: avisoDeOrcamento(c.team.reason) ? "Espera a proposta" : "Espera a nossa equipe", tone: "warn" };
  if (c.clientWaiting && c.paused) return { status: "Espera você", tone: "warn" };
  if (c.clientWaiting && !c.windowOpen) return { status: "Sem resposta há mais de 24 h", tone: "warn" };
  if (c.clientWaiting) return { status: "Margot respondendo", tone: "info" };
  if (c.paused) return { status: "Você assumiu", tone: "neutral" };
  if (c.last?.direction === "out" && c.last.author === "leonardo") return { status: "Você respondeu", tone: "neutral" };
  return { status: "Margot atendendo", tone: "ok" };
}

/** As conversas com cliente mais recentes (sem a sua com a Margot e sem as ignoradas), da mais nova para a mais velha. */
export function conversasRecentes(rows: ConversaEntrada[], limit = 5): ConversaRecente[] {
  return rows
    .filter((c) => !c.isOwner && !c.ignored && c.last)
    .sort((a, b) => (b.last!.at > a.last!.at ? 1 : b.last!.at < a.last!.at ? -1 : 0))
    .slice(0, limit)
    .map((c) => {
      const last = c.last!;
      const quem = last.direction === "in" ? "" : `${AUTOR[last.author] ?? "Margot"}: `;
      // O *negrito* do WhatsApp vira texto simples na prévia.
      const corpo = (last.text ?? "").replace(/\*([^*\n]+)\*/g, "$1").trim() || (last.type === "text" ? "" : `[${last.type}]`);
      const e = etiquetaConversa(c);
      return {
        id: c.id,
        name: c.name,
        at: last.at,
        preview: clip(`${quem}${corpo}`, 110),
        status: e.status,
        tone: e.tone,
        orderLabel: c.order ? `#${c.order.id} · ${c.order.statusLabel}` : null,
      };
    });
}

// ─── Formato que a API devolve ───────────────────────────────

export interface HojeData {
  hoje: string;
  agora: string;
  margot: {
    whatsappLigado: boolean;
    siteLigado: boolean;
    whatsappConfigurado: boolean;
    /** Chave da IA presente e dentro do limite do mês. */
    iaPronta: boolean;
    respostas24h: number;
    conversasEmAndamento: number;
    usoUsd: number;
    limiteUsd: number;
  };
  fila: QueueItem[];
  aprovacoes: number;
  conversasEsperando: number;
  dinheiro: {
    recebidoMesCents: number;
    aReceberCents: number;
    atrasadoCents: number;
    aPagarCents: number;
    aPagarVencidoCents: number;
  };
  paradas: Stop[];
  /** As conversas mais recentes com clientes, para ver de relance o que a Margot está fazendo. */
  conversas: ConversaRecente[];
  rotina: { ultimaExecucao: string | null; resumoEnviado: boolean | null; detalhe: string | null };
}
