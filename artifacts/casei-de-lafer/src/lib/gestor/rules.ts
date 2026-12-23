// Regras de negócio puras do módulo de gestão.
// Sem acesso a banco ou rede: tudo aqui é testado em rules.test.ts.
// Datas de evento circulam como strings "AAAA-MM-DD"; dinheiro em centavos.

export const TIMEZONE = "America/Sao_Paulo";

// ─── Status do pedido ────────────────────────────────────────

export const ORDER_STATUSES = [
  "novo",
  "orcamento_enviado",
  "aguardando_resposta",
  "reservado",
  "confirmado",
  "realizado",
  "perdido",
  "cancelado",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const STATUS_LABELS: Record<OrderStatus, string> = {
  novo: "Novo pedido",
  orcamento_enviado: "Orçamento enviado",
  aguardando_resposta: "Aguardando resposta",
  reservado: "Data reservada",
  confirmado: "Confirmado",
  realizado: "Realizado",
  perdido: "Perdido",
  cancelado: "Cancelado",
};

/** Colunas do funil, na ordem em que aparecem no painel. */
export const FUNNEL_COLUMNS: OrderStatus[] = [
  "novo",
  "orcamento_enviado",
  "aguardando_resposta",
  "reservado",
  "confirmado",
];

const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  novo: ["orcamento_enviado", "aguardando_resposta", "reservado", "perdido", "cancelado"],
  orcamento_enviado: ["aguardando_resposta", "reservado", "novo", "perdido", "cancelado"],
  aguardando_resposta: ["orcamento_enviado", "reservado", "perdido", "cancelado"],
  reservado: ["confirmado", "aguardando_resposta", "perdido", "cancelado"],
  confirmado: ["realizado", "cancelado"],
  realizado: [],
  perdido: ["novo"],
  cancelado: ["novo"],
};

export function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === "string" && (ORDER_STATUSES as readonly string[]).includes(value);
}

export function allowedTransitions(from: OrderStatus): OrderStatus[] {
  return TRANSITIONS[from] ?? [];
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return allowedTransitions(from).includes(to);
}

/** Status em que o pedido ainda ocupa ou pode ocupar a data. */
export function isOpenStatus(status: OrderStatus): boolean {
  return !["realizado", "perdido", "cancelado"].includes(status);
}

// ─── Configurações ───────────────────────────────────────────

export interface Settings {
  depositPercent: number;
  balanceDaysBefore: number;
  provisionalHours: number;
  followUpDays: number;
  cancellationPolicy: string;
  serviceArea: string;
  /** Perguntas frequentes: respostas do dono que a Margot pode usar com clientes. */
  faq: string;
  /** Parceiros que já trabalharam conosco: um por linha (nome, função, @). */
  parceiros: string;
  // Margot (IA)
  margotLimitUsd: number;
  dollarRate: number;
  /** Chat do site (/orcamento/detalhado). Desligado: manda a pessoa para o WhatsApp do Leonardo. */
  margotSite: boolean;
  // Termo Simplificado
  contractorName: string;
  contractorDocument: string;
  pixKey: string;
  forum: string;
  proposalValidityDays: number;
  // WhatsApp
  ownerPhone: string;
  /** Nomes de quem usava o número da Margot antes (separados por vírgula): quem chama por eles escreveu por engano. */
  nomesAntigos: string;
  margotWhatsapp: boolean;
  ownerDailySummary: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  depositPercent: 40,
  balanceDaysBefore: 1,
  provisionalHours: 48,
  followUpDays: 3,
  cancellationPolicy:
    "Em caso de cancelamento pelo contratante, o sinal não é reembolsável, por se tratar de reserva de data. Em ensaios, chuva forte permite remarcar sem custo em até 60 dias, conforme a agenda.",
  serviceArea: "",
  faq: "",
  parceiros: "",
  margotLimitUsd: 10,
  dollarRate: 5.5,
  margotSite: true,
  contractorName: "Leonardo",
  contractorDocument: "",
  pixKey: "",
  forum: "Comarca de Parobé/RS",
  proposalValidityDays: 15,
  ownerPhone: "",
  nomesAntigos: "",
  margotWhatsapp: true,
  ownerDailySummary: true,
};

export const SETTING_LABELS: Record<keyof Settings, string> = {
  depositPercent: "Sinal para reservar (%)",
  balanceDaysBefore: "Saldo vence quantos dias antes do evento",
  provisionalHours: "Reserva sem sinal expira em (horas)",
  followUpDays: "Lembrar orçamento sem resposta após (dias)",
  cancellationPolicy: "Política de cancelamento",
  serviceArea: "Raio de atendimento e taxa de deslocamento",
  faq: "Perguntas frequentes (respostas da Margot)",
  parceiros: "Parceiros que indicamos",
  margotLimitUsd: "Limite de gasto da Margot por mês (US$)",
  dollarRate: "Cotação do dólar para estimar em reais (R$)",
  margotSite: "Margot responde no chat do site",
  contractorName: "Nome do contratado no termo",
  contractorDocument: "CPF ou CNPJ do contratado",
  pixKey: "Chave Pix para o sinal",
  forum: "Foro do termo",
  proposalValidityDays: "Validade da proposta (dias)",
  ownerPhone: "Seu WhatsApp pessoal (modo secretária)",
  nomesAntigos: "Nomes de quem usava este número antes",
  margotWhatsapp: "Margot responde clientes no WhatsApp",
  ownerDailySummary: "Resumo do dia no seu WhatsApp às 7h",
};

const NUMERIC_SETTINGS: (keyof Settings)[] = [
  "depositPercent",
  "balanceDaysBefore",
  "provisionalHours",
  "followUpDays",
  "margotLimitUsd",
  "proposalValidityDays",
];

/** Números que aceitam casas decimais (com vírgula ou ponto). */
const DECIMAL_SETTINGS: (keyof Settings)[] = ["dollarRate"];

/** Liga/desliga: guardados como "1" ou "0". */
export const BOOLEAN_SETTINGS: (keyof Settings)[] = ["margotWhatsapp", "margotSite", "ownerDailySummary"];

const TRUE_VALUES = ["1", "true", "sim", "on"];

export function isSettingKey(key: string): key is keyof Settings {
  return key in DEFAULT_SETTINGS;
}

/** Junta as linhas salvas no banco com os padrões. Valores inválidos voltam ao padrão. */
export function parseSettings(rows: { key: string; value: string }[]): Settings {
  const out: Settings = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    if (!isSettingKey(row.key)) continue;
    if (BOOLEAN_SETTINGS.includes(row.key)) {
      (out as any)[row.key] = TRUE_VALUES.includes(String(row.value).toLowerCase());
    } else if (NUMERIC_SETTINGS.includes(row.key) || DECIMAL_SETTINGS.includes(row.key)) {
      const n = Number(row.value);
      if (Number.isFinite(n) && n >= 0) (out as any)[row.key] = n;
    } else {
      (out as any)[row.key] = row.value;
    }
  }
  return out;
}

/** Valida um valor antes de salvar. Retorna o valor normalizado ou uma mensagem de erro. */
export function validateSetting(
  key: keyof Settings,
  raw: unknown,
): { ok: true; value: string } | { ok: false; error: string } {
  if (BOOLEAN_SETTINGS.includes(key)) {
    return { ok: true, value: raw === true || TRUE_VALUES.includes(String(raw ?? "").toLowerCase()) ? "1" : "0" };
  }
  if (key === "ownerPhone") {
    const digits = String(raw ?? "").replace(/\D/g, "");
    if (digits && digits.length < 10) return { ok: false, error: "Seu WhatsApp: informe com DDD, por exemplo (51) 9XXXX-XXXX." };
    return { ok: true, value: digits };
  }
  if (DECIMAL_SETTINGS.includes(key)) {
    const n = Number(String(raw ?? "").replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) return { ok: false, error: `${SETTING_LABELS[key]}: use um número maior que zero.` };
    return { ok: true, value: String(n) };
  }
  if (NUMERIC_SETTINGS.includes(key)) {
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) {
      return { ok: false, error: `${SETTING_LABELS[key]}: use um número inteiro maior ou igual a zero.` };
    }
    if (key === "depositPercent" && n > 100) {
      return { ok: false, error: "O sinal não pode passar de 100%." };
    }
    return { ok: true, value: String(n) };
  }
  return { ok: true, value: String(raw ?? "").trim() };
}

// ─── Serviços ────────────────────────────────────────────────

export const DEFAULT_SERVICES = [
  {
    name: "Carro da Noiva",
    description: "Chegada da noiva no MP Lafer conversível.",
    priceCents: 260000,
    isAddon: false,
    sortOrder: 1,
  },
  {
    name: "Saída dos Noivos",
    description:
      "O carro permanece após a chegada da noiva para um segundo deslocamento no mesmo local.",
    priceCents: 50000,
    isAddon: true,
    sortOrder: 2,
  },
  {
    name: "Ensaio Pré-Wedding",
    description:
      "Ensaio fotográfico com o MP Lafer em um ponto de ensaio na Serra, com até 3 horas no local. Clima mais leve e descontraído: o motorista a rigor fica reservado para o grande dia.",
    priceCents: 190000,
    isAddon: false,
    sortOrder: 3,
  },
];

/** Sobe quando um serviço novo entra em DEFAULT_SERVICES, para ser criado em bancos existentes. */
export const DEFAULT_SERVICES_VERSION = 2;

// ─── Dinheiro ────────────────────────────────────────────────

export interface QuoteItem {
  serviceId: number | null;
  name: string;
  priceCents: number;
}

export interface QuoteTotals {
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  depositCents: number;
  balanceCents: number;
}

export function calcQuote(items: QuoteItem[], discountCents: number, depositPercent: number): QuoteTotals {
  if (items.length === 0) throw new RuleError("orcamento_vazio", "Inclua pelo menos um serviço no orçamento.");
  for (const item of items) {
    if (!Number.isInteger(item.priceCents) || item.priceCents < 0) {
      throw new RuleError("valor_invalido", `Valor inválido para "${item.name}".`);
    }
  }
  if (!Number.isInteger(discountCents) || discountCents < 0) {
    throw new RuleError("desconto_invalido", "O desconto precisa ser um valor positivo.");
  }
  const subtotalCents = items.reduce((sum, i) => sum + i.priceCents, 0);
  if (discountCents > subtotalCents) {
    throw new RuleError("desconto_invalido", "O desconto não pode ser maior que o valor dos serviços.");
  }
  const totalCents = subtotalCents - discountCents;
  const depositCents = Math.round((totalCents * depositPercent) / 100);
  return { subtotalCents, discountCents, totalCents, depositCents, balanceCents: totalCents - depositCents };
}

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatBRL(cents: number): string {
  return brl.format(cents / 100);
}

/** Converte "2.600,00", "2600" ou 2600 em centavos. */
export function parseBRLToCents(input: string | number): number | null {
  if (typeof input === "number") return Number.isFinite(input) ? Math.round(input * 100) : null;
  const cleaned = input.replace(/[^\d,.-]/g, "");
  if (!cleaned) return null;
  // Sem vírgula, ponto seguido de exatamente 3 dígitos é separador de milhar ("1.500" = R$ 1.500, "2.600" = R$ 2.600).
  const thousands = !cleaned.includes(",") && /^-?\d{1,3}(\.\d{3})+$/.test(cleaned);
  const normalized = cleaned.includes(",") ? cleaned.replace(/\./g, "").replace(",", ".") : thousands ? cleaned.replace(/\./g, "") : cleaned;
  const n = Number(normalized);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

// ─── Datas ───────────────────────────────────────────────────

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDateString(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Data de hoje (AAAA-MM-DD) no fuso de São Paulo. */
export function todayISO(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Dias de "from" até "to" (positivo se "to" é depois). */
export function diffDays(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

export function formatDateBR(date: string): string {
  const [y, m, d] = date.split("-");
  return `${d}/${m}/${y}`;
}

/** Converte um Date vindo de coluna DATE do Postgres para "AAAA-MM-DD". */
export function dateToISO(value: Date | null | undefined): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

/** Vencimento do saldo: N dias antes do evento, mas nunca antes de hoje. */
export function balanceDueDate(eventDate: string, daysBefore: number, today: string): string {
  const due = addDays(eventDate, -daysBefore);
  return due < today ? today : due;
}

// ─── Disponibilidade ─────────────────────────────────────────

export type DayAvailability = "livre" | "provisoria" | "ocupada";

export interface CalendarFacts {
  /** Datas bloqueadas: as do calendário do site (manuais) e os dias ocupados na Google Agenda. */
  blocked: string[];
  /** Reservas ativas (provisórias ou confirmadas). */
  reservations: { date: string; kind: string; orderId: number }[];
  /** Só para o painel do dono: quais bloqueios são manuais e quais vêm da Google Agenda (com o nome do compromisso). */
  manualBlocked?: string[];
  googleDays?: { date: string; summary: string; kind: string; eventId?: string }[];
  /**
   * Pedidos criados a partir de um casamento que já estava na Google Agenda. O dia travado por esse evento é do próprio
   * pedido: não conta como ocupado para ele (senão o pedido não conseguiria reservar a data do seu casamento).
   */
  googleLinks?: { orderId: number; date: string; eventId: string }[];
}

export function availabilityOf(
  date: string,
  facts: CalendarFacts,
  ignoreOrderId?: number,
): { status: DayAvailability; orderId: number | null } {
  const reservation = facts.reservations.find((r) => r.date === date && r.orderId !== ignoreOrderId);
  if (reservation) {
    return {
      status: reservation.kind === "confirmada" ? "ocupada" : "provisoria",
      orderId: reservation.orderId,
    };
  }
  const ownReservation = facts.reservations.find((r) => r.date === date && r.orderId === ignoreOrderId);
  if (facts.blocked.includes(date) && !ownReservation) {
    // Só vale quando se sabe quais bloqueios são manuais (manualBlocked): sem essa informação, o bloqueio segue valendo.
    const ownGoogleDay =
      ignoreOrderId !== undefined &&
      facts.manualBlocked !== undefined &&
      !facts.manualBlocked.includes(date) &&
      (facts.googleLinks ?? []).some((l) => l.orderId === ignoreOrderId && l.date === date);
    if (!ownGoogleDay) return { status: "ocupada", orderId: null };
  }
  return { status: "livre", orderId: null };
}

// ─── Telefone ────────────────────────────────────────────────

/** Mantém só dígitos e adiciona o DDI 55 em números brasileiros sem DDI. */
export function normalizePhone(raw: string): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

// ─── CPF (Termo Simplificado) ────────────────────────────────

/** CPF com dígitos verificadores corretos. Aceita com ou sem pontuação. */
export function isValidCpf(raw: string): boolean {
  const d = (raw ?? "").replace(/\D/g, "");
  if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
  const check = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return check(9) === Number(d[9]) && check(10) === Number(d[10]);
}

/** "52998224725" → "529.982.247-25". Outros documentos (passaporte) ficam como vieram. */
export function formatCpf(raw: string): string {
  const d = (raw ?? "").replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : (raw ?? "").trim();
}

// ─── Alertas ─────────────────────────────────────────────────

export type AlertSeverity = "urgente" | "atencao" | "info";

export interface Alert {
  type:
    | "data_em_conflito"
    | "reserva_expirando"
    | "pagamento_atrasado"
    | "pagamento_vencendo"
    | "orcamento_sem_resposta"
    | "evento_proximo"
    | "pedido_novo";
  severity: AlertSeverity;
  title: string;
  detail: string;
  orderId: number | null;
}

export interface AlertInput {
  now: Date;
  settings: Settings;
  orders: {
    id: number;
    clientName: string;
    status: OrderStatus;
    eventDate: string | null;
    updatedAt: Date;
    createdAt: Date;
  }[];
  reservations: { orderId: number; date: string; kind: string; expiresAt: Date | null }[];
  payments: {
    orderId: number;
    kind: string;
    amountCents: number;
    dueDate: string | null;
    status: string;
  }[];
  blocked: string[];
  /** Quais dos bloqueios são manuais, e os pedidos ligados a um casamento da Google (ver CalendarFacts). */
  manualBlocked?: string[];
  googleLinks?: CalendarFacts["googleLinks"];
}

const SEVERITY_ORDER: Record<AlertSeverity, number> = { urgente: 0, atencao: 1, info: 2 };

export function computeAlerts(input: AlertInput): Alert[] {
  const { now, settings, orders, reservations, payments, blocked, manualBlocked, googleLinks } = input;
  const today = todayISO(now);
  const byId = new Map(orders.map((o) => [o.id, o]));
  const alerts: Alert[] = [];
  const name = (orderId: number) => byId.get(orderId)?.clientName ?? `Pedido #${orderId}`;

  // Pedido aberto pedindo uma data já ocupada por outro pedido ou bloqueio.
  for (const order of orders) {
    if (!order.eventDate || !["novo", "orcamento_enviado", "aguardando_resposta"].includes(order.status)) continue;
    const taken = availabilityOf(order.eventDate, { blocked, reservations, manualBlocked, googleLinks }, order.id);
    if (taken.status !== "livre") {
      alerts.push({
        type: "data_em_conflito",
        severity: "urgente",
        title: `${order.clientName} pediu uma data ocupada`,
        detail: `${formatDateBR(order.eventDate)} já está ${taken.status === "provisoria" ? "em reserva provisória" : "reservada"}.`,
        orderId: order.id,
      });
    }
  }

  // Reserva provisória perto de expirar (próximas 12h).
  for (const r of reservations) {
    if (r.kind !== "provisoria" || !r.expiresAt) continue;
    const hoursLeft = (r.expiresAt.getTime() - now.getTime()) / 3_600_000;
    if (hoursLeft <= 12) {
      alerts.push({
        type: "reserva_expirando",
        severity: "urgente",
        title: `Reserva de ${name(r.orderId)} ${hoursLeft <= 0 ? "expirou" : "expira em breve"}`,
        detail:
          hoursLeft <= 0
            ? `A data ${formatDateBR(r.date)} será liberada na próxima rotina se o sinal não for pago.`
            : `Faltam ${Math.max(1, Math.round(hoursLeft))}h para liberar ${formatDateBR(r.date)} sem o sinal.`,
        orderId: r.orderId,
      });
    }
  }

  // Pagamentos atrasados ou vencendo em até 3 dias.
  for (const p of payments) {
    if (!p.dueDate || p.status === "recebido" || p.status === "cancelado") continue;
    const days = diffDays(today, p.dueDate);
    const label = p.kind === "sinal" ? "Sinal" : p.kind === "saldo" ? "Saldo" : "Pagamento";
    if (days < 0 || p.status === "atrasado") {
      alerts.push({
        type: "pagamento_atrasado",
        severity: "urgente",
        title: `${label} de ${name(p.orderId)} atrasado`,
        detail: `${formatBRL(p.amountCents)} venceu em ${formatDateBR(p.dueDate)}.`,
        orderId: p.orderId,
      });
    } else if (days <= 3) {
      alerts.push({
        type: "pagamento_vencendo",
        severity: "atencao",
        title: `${label} de ${name(p.orderId)} vence ${days === 0 ? "hoje" : `em ${days} dia${days > 1 ? "s" : ""}`}`,
        detail: `${formatBRL(p.amountCents)} até ${formatDateBR(p.dueDate)}.`,
        orderId: p.orderId,
      });
    }
  }

  for (const order of orders) {
    // Orçamento sem resposta.
    if (order.status === "orcamento_enviado" || order.status === "aguardando_resposta") {
      const idleDays = Math.floor((now.getTime() - order.updatedAt.getTime()) / 86_400_000);
      if (idleDays >= settings.followUpDays) {
        alerts.push({
          type: "orcamento_sem_resposta",
          severity: "atencao",
          title: `${order.clientName} está sem resposta há ${idleDays} dias`,
          detail: "Hora de um follow-up gentil.",
          orderId: order.id,
        });
      }
    }
    // Pedido novo sem atendimento há mais de 1 dia.
    if (order.status === "novo") {
      const idleHours = (now.getTime() - order.createdAt.getTime()) / 3_600_000;
      if (idleHours >= 24) {
        alerts.push({
          type: "pedido_novo",
          severity: "atencao",
          title: `Pedido de ${order.clientName} ainda sem orçamento`,
          detail: `Chegou há ${Math.floor(idleHours / 24)} dia(s).`,
          orderId: order.id,
        });
      }
    }
    // Evento confirmado nos próximos 14 dias.
    if ((order.status === "confirmado" || order.status === "reservado") && order.eventDate) {
      const days = diffDays(today, order.eventDate);
      if (days >= 0 && days <= 14) {
        alerts.push({
          type: "evento_proximo",
          severity: days <= 2 ? "atencao" : "info",
          title: `Casamento de ${order.clientName} ${days === 0 ? "é hoje" : days === 1 ? "é amanhã" : `em ${days} dias`}`,
          detail: formatDateBR(order.eventDate),
          orderId: order.id,
        });
      }
    }
  }

  return alerts.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}

// ─── Indicadores ─────────────────────────────────────────────

export interface KpiInput {
  today: string;
  orders: { status: OrderStatus; createdAt: Date }[];
  quotes: { sentAt: Date | null; createdAt: Date }[];
  payments: { status: string; amountCents: number; paidAt: Date | null }[];
}

export interface Kpis {
  pedidosMes: number;
  orcamentosMes: number;
  aguardando: number;
  fechados: number;
  conversao: number | null;
  recebidoMesCents: number;
  aReceberCents: number;
  atrasadoCents: number;
}

export function computeKpis(input: KpiInput): Kpis {
  const month = input.today.slice(0, 7);
  const inMonth = (d: Date | null) => (d ? todayISO(d).slice(0, 7) === month : false);

  const won = input.orders.filter((o) => ["reservado", "confirmado", "realizado"].includes(o.status)).length;
  const lost = input.orders.filter((o) => o.status === "perdido").length;

  return {
    pedidosMes: input.orders.filter((o) => inMonth(o.createdAt)).length,
    orcamentosMes: input.quotes.filter((q) => inMonth(q.sentAt ?? q.createdAt)).length,
    aguardando: input.orders.filter((o) => o.status === "orcamento_enviado" || o.status === "aguardando_resposta").length,
    fechados: input.orders.filter((o) => o.status === "confirmado" || o.status === "realizado").length,
    conversao: won + lost > 0 ? Math.round((won / (won + lost)) * 100) : null,
    recebidoMesCents: input.payments
      .filter((p) => p.status === "recebido" && inMonth(p.paidAt))
      .reduce((s, p) => s + p.amountCents, 0),
    aReceberCents: input.payments
      .filter((p) => p.status === "a_receber" || p.status === "atrasado")
      .reduce((s, p) => s + p.amountCents, 0),
    atrasadoCents: input.payments.filter((p) => p.status === "atrasado").reduce((s, p) => s + p.amountCents, 0),
  };
}

// ─── Erros ───────────────────────────────────────────────────

/** Erro de regra de negócio, com código estável para a API e mensagem para pessoas. */
export class RuleError extends Error {
  code: string;
  httpStatus: number;
  constructor(code: string, message: string, httpStatus = 422) {
    super(message);
    this.name = "RuleError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}
