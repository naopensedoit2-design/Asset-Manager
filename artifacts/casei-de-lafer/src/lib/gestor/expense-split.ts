// Abater parte de uma conta a pagar (ex.: "paguei R$ 1.500 da retífica"). Regra pura, sem banco.
//
// O modelo `Expense` não tem pagamento parcial (status só `pago` ou `a_pagar`). O abatimento é feito
// por divisão: a conta em aberto diminui e nasce uma despesa paga com a parte abatida. Para o
// Financeiro nada se perde nem se conta duas vezes:
//   • "Saiu" (caixa) soma a parte paga na data do pagamento (`paidAt`);
//   • "Custo do Lafer" (competência) continua com a data do gasto original (`date`);
//   • o total (pago + a pagar) da conta é o mesmo de antes.
// Se o valor abatido for igual ao saldo, a conta inteira é quitada (sem criar despesa nova).

import { formatBRL, formatDateBR, RuleError } from "./rules.ts";

const NOTES_MAX = 2000;
const DESCRIPTION_MAX = 300;
const SUFFIX = " (abatimento)";

export interface OpenExpense {
  description: string;
  amountCents: number;
  status: string;
  notes: string;
  supplier?: string;
}

/** Como uma parte do pagamento saiu ("1.700 em dinheiro e 382 no Pix"). */
export const PAYMENT_METHODS = ["dinheiro", "pix", "cartao", "transferencia", "boleto", "outro"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export interface PaymentPart {
  forma: PaymentMethod;
  valorCents: number;
}

const METHOD_TEXT: Record<PaymentMethod, string> = {
  dinheiro: "em dinheiro",
  pix: "no Pix",
  cartao: "no cartão",
  transferencia: "por transferência",
  boleto: "no boleto",
  outro: "de outra forma",
};

/**
 * Confere as formas de pagamento ditas pelo Leonardo e devolve o texto para as observações
 * ("R$ 1.700,00 em dinheiro + R$ 382,00 no Pix"). A soma tem de bater com o valor abatido:
 * se não bater, foi erro de entendimento e é melhor perguntar do que gravar errado.
 */
export function describePaymentParts(parts: PaymentPart[] | undefined, totalCents: number): string {
  if (!parts || parts.length === 0) return "";
  for (const p of parts) {
    if (!PAYMENT_METHODS.includes(p.forma)) throw new RuleError("forma_invalida", "Forma de pagamento desconhecida.");
    if (!Number.isInteger(p.valorCents) || p.valorCents <= 0) throw new RuleError("valor_invalido", "Cada parte precisa de um valor maior que zero.");
  }
  const sum = parts.reduce((acc, p) => acc + p.valorCents, 0);
  if (sum !== totalCents) {
    throw new RuleError(
      "formas_nao_batem",
      `As partes somam ${formatBRL(sum)}, mas o valor abatido é ${formatBRL(totalCents)}. Confira os valores com ele.`,
    );
  }
  return parts.map((p) => `${formatBRL(p.valorCents)} ${METHOD_TEXT[p.forma]}`).join(" + ");
}

export type ExpensePayment =
  | { kind: "total"; openNotes: string }
  | { kind: "parcial"; remainingCents: number; openNotes: string; paidDescription: string; paidNotes: string };

/** Acrescenta um registro às observações sem passar do limite (se passar, perde o começo mais antigo). */
export function appendNote(notes: string, addition: string, max = NOTES_MAX): string {
  const base = (notes ?? "").trim();
  const joined = base ? `${base} ${addition}` : addition;
  return joined.length <= max ? joined : joined.slice(joined.length - max);
}

/**
 * Decide o que acontece quando `paidCents` é pago de uma conta em aberto, em `payDate` (AAAA-MM-DD).
 * `expectedCents` é o saldo que o Leonardo viu na confirmação: se a conta mudou desde então, recusa.
 */
export function planExpensePayment(
  e: OpenExpense,
  paidCents: number,
  payDate: string,
  expectedCents?: number,
  parts?: PaymentPart[],
): ExpensePayment {
  if (e.status !== "a_pagar") throw new RuleError("ja_paga", "Essa conta já está paga.");
  if (!Number.isInteger(paidCents) || paidCents <= 0) throw new RuleError("valor_invalido", "Informe um valor maior que zero.");
  if (expectedCents !== undefined && expectedCents !== e.amountCents) {
    throw new RuleError("conta_mudou", `O valor dessa conta mudou (agora é ${formatBRL(e.amountCents)}). Me peça de novo.`);
  }
  if (paidCents > e.amountCents) {
    throw new RuleError("valor_maior", `O valor é maior que o saldo da conta (${formatBRL(e.amountCents)}).`);
  }
  const when = formatDateBR(payDate);
  const how = describePaymentParts(parts, paidCents);
  const howNote = how ? ` Forma: ${how}.` : "";

  if (paidCents === e.amountCents) {
    return { kind: "total", openNotes: appendNote(e.notes, `Quitada em ${when} pelo WhatsApp (Margot).${howNote}`) };
  }
  return {
    kind: "parcial",
    remainingCents: e.amountCents - paidCents,
    openNotes: appendNote(e.notes, `Abatidos ${formatBRL(paidCents)} em ${when} (o saldo era ${formatBRL(e.amountCents)}).${howNote}`),
    paidDescription: `${e.description.slice(0, DESCRIPTION_MAX - SUFFIX.length)}${SUFFIX}`,
    paidNotes: appendNote(
      "",
      `Parte de "${e.description}" (antes ${formatBRL(e.amountCents)}), abatida pelo WhatsApp (Margot). O restante ficou na conta em aberto.${howNote}`,
    ),
  };
}

/** Texto da confirmação que o Leonardo recebe antes de abater (WhatsApp: *negrito*). */
export function describeExpensePayment(e: OpenExpense, paidCents: number, payDate: string, parts?: PaymentPart[]): string {
  const plan = planExpensePayment(e, paidCents, payDate, undefined, parts);
  const how = describePaymentParts(parts, paidCents);
  const howLine = how ? [`Forma: ${how}`] : [];
  const who = e.supplier ? ` (${e.supplier})` : "";
  const when = formatDateBR(payDate);
  if (plan.kind === "total") {
    return [`Quitar a conta *${e.description}*${who}`, `Valor: ${formatBRL(e.amountCents)}`, ...howLine, `Pago em ${when}.`].join("\n");
  }
  return [
    `Abater *${formatBRL(paidCents)}* da conta *${e.description}*${who}`,
    `Saldo: ${formatBRL(e.amountCents)} → fica ${formatBRL(plan.remainingCents)} em aberto`,
    ...howLine,
    `Pago em ${when}. O custo total não muda.`,
  ].join("\n");
}

export interface Abatimento {
  /** dd/mm/aaaa, como foi gravado nas observações. */
  data: string;
  valorCents: number;
}

/**
 * Lê das observações de uma conta em aberto cada abatimento já feito ("Abatidos R$ 1.500,00 em
 * 29/10/2026"), na ordem em que foram gravados. A Margot recebe só um trecho das observações, e o
 * corte chegou a esconder o mês de um pagamento; com esta lista, data e valor chegam inteiros.
 */
export function abatimentosDasNotas(notes: string | null | undefined): Abatimento[] {
  const out: Abatimento[] = [];
  const re = /Abatidos R\$\s?([\d.]+,\d{2}) em (\d{2}\/\d{2}\/\d{4})/gu;
  for (const m of (notes ?? "").matchAll(re)) {
    const valorCents = Number(m[1].replace(/\./g, "").replace(",", ""));
    if (Number.isInteger(valorCents) && valorCents > 0) out.push({ data: m[2], valorCents });
  }
  return out;
}

/** Tira das observações os registros de abatimento (que já vão em lista à parte). */
export function notasSemAbatimentos(notes: string | null | undefined): string {
  return (notes ?? "")
    .replace(/Abatidos R\$\s?[\d.]+,\d{2} em \d{2}\/\d{2}\/\d{4} \(o saldo era R\$\s?[\d.]+,\d{2}\)\.(?: Forma: (?:[^.]|\.(?=\d))*\.)?/gu, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}
