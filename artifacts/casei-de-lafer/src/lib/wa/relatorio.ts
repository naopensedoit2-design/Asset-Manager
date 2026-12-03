// Relatório do Claude: um retrato dos últimos dias (conversas, pedidos, preços e caixa) para a rotina da manhã
// montar o resumo do dono sem depender de prints. Puro, sem banco. Nada de nome, telefone ou documento sai daqui:
// cada conversa aparece só pelo número dela (#id).

export type SituacaoConversa =
  | "fechou"
  | "perdido"
  | "cancelado"
  | "esperando nossa resposta"
  | "sumiu"
  | "em conversa";

const FECHADOS = ["reservado", "confirmado", "realizado"];

/**
 * Situação de uma conversa de cliente. O pedido manda quando existe; sem decisão no pedido, vale quem falou por último:
 * a pessoa (esperando nossa resposta) ou nós, e então "sumiu" depois de `diasSumiu` dias sem retorno.
 */
export function situacaoConversa(
  c: { pedidoStatus?: string | null; ultimaDe: "in" | "out" | null; ultimaEm: Date | null },
  agora: Date,
  diasSumiu = 2,
): SituacaoConversa {
  const s = c.pedidoStatus ?? "";
  if (FECHADOS.includes(s)) return "fechou";
  if (s === "perdido") return "perdido";
  if (s === "cancelado") return "cancelado";
  if (c.ultimaDe === "in") return "esperando nossa resposta";
  if (c.ultimaDe === "out" && c.ultimaEm && agora.getTime() - c.ultimaEm.getTime() >= diasSumiu * 86_400_000) return "sumiu";
  return "em conversa";
}

/** Conta quantas conversas há em cada situação, na ordem em que o resumo as mostra. */
export function contarSituacoes(lista: SituacaoConversa[]): Record<SituacaoConversa, number> {
  const base: Record<SituacaoConversa, number> = {
    fechou: 0,
    perdido: 0,
    cancelado: 0,
    "esperando nossa resposta": 0,
    sumiu: 0,
    "em conversa": 0,
  };
  for (const s of lista) base[s] += 1;
  return base;
}

/** Origem da conversa sem expor nada pessoal: anúncio (com o título) ou orgânica. */
export function origemConversa(c: { adSourceId: string; adHeadline: string }): string {
  if (!c.adSourceId) return "orgânica (site, Instagram ou indicação)";
  return c.adHeadline ? `anúncio: ${c.adHeadline}` : "anúncio";
}
