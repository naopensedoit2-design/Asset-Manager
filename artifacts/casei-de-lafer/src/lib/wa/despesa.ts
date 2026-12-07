// Textos da despesa nova lançada pela secretária (regra pura, com testes).
// O botão e a resposta mostram o pedido ligado: o dono confere antes de
// confirmar se o gasto foi mesmo para o casamento certo.

import { categoryLabel } from "../gestor/finance.ts";
import { formatBRL, formatDateBR } from "../gestor/rules.ts";

export type DespesaNova = {
  data: string;
  descricao: string;
  categoria: string;
  fornecedor: string;
  valorCents: number;
  pago: boolean;
  vencimento: string | null;
  pedido: number | null;
  /** Nome do cliente do pedido ligado, só para o texto do botão. */
  pedidoNome?: string;
};

export function pedidoLabel(pedido: number | null, nome?: string): string {
  if (!pedido) return "";
  const n = (nome ?? "").trim();
  return `#${pedido}${n ? ` (${n})` : ""}`;
}

export function describeExpense(d: DespesaNova): string {
  const lines = [
    `Lançar despesa: *${d.descricao}*`,
    `Valor: ${formatBRL(d.valorCents)}`,
    `Categoria: ${categoryLabel(d.categoria)}${d.fornecedor ? ` · ${d.fornecedor}` : ""}`,
    `Data: ${formatDateBR(d.data)} · ${d.pago ? "já paga" : `a pagar${d.vencimento ? ` até ${formatDateBR(d.vencimento)}` : ""}`}`,
  ];
  if (d.pedido) lines.push(`Pedido: ${pedidoLabel(d.pedido, d.pedidoNome)}`);
  return lines.join("\n");
}

export function expenseSavedText(e: {
  description: string;
  amountCents: number;
  category: string;
  status: string;
  dueDate: string | null;
  orderId: number | null;
}): string {
  const situacao = e.status === "a_pagar" ? ` · a pagar${e.dueDate ? ` até ${formatDateBR(e.dueDate)}` : ""}` : " · paga";
  const pedido = e.orderId ? ` · pedido #${e.orderId}` : "";
  return `✅ Despesa lançada: ${e.description} · ${formatBRL(e.amountCents)} · ${categoryLabel(e.category)}${situacao}${pedido}. Já aparece no Financeiro.`;
}
