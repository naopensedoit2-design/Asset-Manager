// Lembrete das placas do carro (pedido do dono em 17/12/2026): 6 dias antes de cada evento com pedido
// reservado ou confirmado, o resumo da manhã lembra de fabricar as plaquinhas da decoração, com o nome do
// casal e a data. Vai uma vez por pedido (marca `placas:<id do pedido>` em Setting, sem mudar o schema).
// Regras puras, testadas em placas.test.ts; quem consulta o banco e grava a marca é summary.ts.

import { diffDays, formatDateBR } from "../gestor/rules.ts";

export const PLACAS_PREFIX = "placas:";
/** Quantos dias antes do evento o lembrete aparece. */
export const PLACAS_DIAS = 6;
/** Na véspera já não adianta lembrar (o evento aparece em "Amanhã" no resumo). */
const PLACAS_MINIMO = 2;

export interface PedidoParaPlaca {
  id: number;
  status: string;
  eventDate: string | null;
  nome: string;
}

export interface Placa {
  id: number;
  nome: string;
  eventDate: string;
  faltam: number;
}

/**
 * Pedidos reservados ou confirmados cujo evento está a até 6 dias (e pelo menos 2) e que ainda não foram
 * lembrados. Pedido que fecha com menos de 6 dias de antecedência é lembrado no primeiro resumo depois disso.
 */
export function placasParaLembrar(pedidos: PedidoParaPlaca[], hoje: string, jaLembrados: Set<number>): Placa[] {
  const out: Placa[] = [];
  for (const p of pedidos) {
    if (!p.eventDate || !["reservado", "confirmado"].includes(p.status) || jaLembrados.has(p.id)) continue;
    const faltam = diffDays(hoje, p.eventDate);
    if (faltam < PLACAS_MINIMO || faltam > PLACAS_DIAS) continue;
    out.push({ id: p.id, nome: p.nome.trim() || `pedido #${p.id}`, eventDate: p.eventDate, faltam });
  }
  return out.sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.id - b.id);
}

const diaDaSemana = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" })
    .format(new Date(`${iso}T12:00:00Z`))
    .replace(".", "");

/** Linha do resumo completo. */
export function placasLinha(placas: Placa[]): string {
  if (!placas.length) return "";
  const itens = placas.map(
    (p) => `• ${p.nome}: ${diaDaSemana(p.eventDate)}, ${formatDateBR(p.eventDate)} (faltam ${p.faltam} dias)`,
  );
  return `🪧 *Placas do carro para fabricar*\n${itens.join("\n")}`;
}

/** Pedaço curto para o modelo do WhatsApp (janela de 24 h fechada), para o lembrete chegar mesmo assim. */
export function placasParte(placas: Placa[]): string {
  if (!placas.length) return "";
  return `placas para ${placas.map((p) => `${p.nome} (${formatDateBR(p.eventDate).slice(0, 5)})`).join(" e ")}`;
}

/** Ids de pedido a partir das chaves `placas:<id>` gravadas em Setting. */
export function idsLembrados(keys: string[]): Set<number> {
  const ids = new Set<number>();
  for (const k of keys) {
    if (!k.startsWith(PLACAS_PREFIX)) continue;
    const n = Number(k.slice(PLACAS_PREFIX.length));
    if (Number.isInteger(n) && n > 0) ids.add(n);
  }
  return ids;
}
