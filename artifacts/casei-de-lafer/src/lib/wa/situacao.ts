// Quem a conversa está esperando. Puro: testado em situacao.test.ts.
//
// 1. A cliente espera (clienteEspera): ela escreveu por último, ou só recebeu o acolhimento automático (espera.ts).
// 2. A nossa equipe deve (equipeDeve): a Margot avisou o dono ("precisa de você", ficha do orçamento) e o dono ainda
//    não escreveu nada para a pessoa. Antes, só a regra 1 existia: quando a Margot prometia o retorno da equipe, a
//    última mensagem era dela e a conversa sumia de Hoje, do resumo e da secretária (casos de 30/11 e 01/12/2026).
// 3. Dispensada: o dono tocou em "Dispensar" (ou disse à secretária "desconsidera até ela voltar") porque já
//    respondeu fora do sistema ou não há o que responder. Vale até a pessoa escrever de novo.
//
// As marcas ficam na tabela Setting (sem coluna nova): `ultimoAviso:<id>` (aviso.ts), `dispensada:<id>` e
// `cobranca:<id>` (lembrete único ao dono quando a equipe demora).

import { esperaResposta, type UltimaMensagem } from "./espera.ts";
import type { UltimoAviso } from "./aviso.ts";

export const DISPENSA_PREFIX = "dispensada:";
export const COBRANCA_PREFIX = "cobranca:";

/** Aviso mais velho que isso não conta mais como "a equipe deve" (a conversa já esfriou ou foi resolvida por fora). */
export const VALIDADE_AVISO_MS = 14 * 86_400_000;
/** Depois deste tempo sem resposta da equipe, o dono recebe um lembrete (uma vez por aviso). */
export const COBRAR_APOS_MS = 3 * 3_600_000;
/** Aviso mais velho que isso não ganha lembrete (já está em Hoje e no resumo; e não dispara uma leva de avisos antigos). */
export const COBRAR_ATE_MS = 24 * 3_600_000;
/** A partir daqui a pendência fica vermelha em Hoje. */
export const URGENTE_APOS_MS = 3 * 3_600_000;

export interface MarcasDaConversa {
  /** Última mensagem da conversa (sem reação). */
  last: UltimaMensagem | null;
  lastInboundAt: Date | null;
  /** Último aviso à equipe sobre esta conversa (Setting `ultimoAviso:<id>`). */
  aviso: UltimoAviso | null;
  /** Última mensagem que o dono mandou à pessoa (painel ou secretária). */
  ultimaDoDonoAt: Date | null;
  dispensadaAt: Date | null;
}

export interface Situacao {
  clienteEspera: boolean;
  equipeDeve: boolean;
  /** Hora do aviso que ainda espera a equipe. */
  equipeDesde: Date | null;
  /** Primeira linha do motivo do aviso (para o painel). */
  motivo: string;
}

export function situacao(m: MarcasDaConversa, now: Date): Situacao {
  const dispensa = m.dispensadaAt?.getTime() ?? -Infinity;
  const entrada = m.lastInboundAt?.getTime() ?? -Infinity;
  const clienteEspera = esperaResposta(m.last) && entrada > dispensa;

  let equipeDeve = false;
  if (m.aviso) {
    const at = m.aviso.at;
    const respondeu = (m.ultimaDoDonoAt?.getTime() ?? -Infinity) >= at;
    equipeDeve = now.getTime() - at <= VALIDADE_AVISO_MS && !respondeu && dispensa < at;
  }
  return {
    clienteEspera,
    equipeDeve,
    equipeDesde: equipeDeve && m.aviso ? new Date(m.aviso.at) : null,
    motivo: equipeDeve && m.aviso ? primeiraLinha(m.aviso.motivo) : "",
  };
}

function primeiraLinha(t: string, max = 140): string {
  const l = (t.split("\n").find((x) => x.trim()) ?? "").replace(/\s+/g, " ").trim();
  return l.length > max ? `${l.slice(0, max - 1).trimEnd()}…` : l;
}

/** O aviso é de orçamento (valor por distância com a ficha)? Muda o título no painel. */
export function avisoDeOrcamento(motivo: string): boolean {
  return /\bvalor\b|\bor[çc]amento\b|\bproposta\b|dist[âa]ncia|\btrajeto\b|• Data:/i.test(motivo);
}

/** Lê a marca de "Dispensar" (data ISO); null se vazia ou inválida. */
export function lerDispensa(valor: string | null | undefined): Date | null {
  if (!valor) return null;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Hora local (0 a 23) no fuso do Brasil. */
function horaLocal(now: Date): number {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "America/Sao_Paulo" }).format(now));
}

/**
 * O dono recebe um lembrete único quando a equipe deve uma resposta há pelo menos 3 h (e no máximo 24 h), entre 8h e 21h.
 * `cobradoAvisoAt` é o `at` do aviso já cobrado (marca `cobranca:<id>`): um lembrete por aviso, nunca dois.
 */
export function precisaCobranca(s: Situacao, cobradoAvisoAt: number | null, now: Date): boolean {
  if (!s.equipeDeve || !s.equipeDesde) return false;
  if (cobradoAvisoAt !== null && cobradoAvisoAt >= s.equipeDesde.getTime()) return false;
  const idade = now.getTime() - s.equipeDesde.getTime();
  if (idade < COBRAR_APOS_MS || idade > COBRAR_ATE_MS) return false;
  const h = horaLocal(now);
  return h >= 8 && h < 21;
}

/** "02/12 às 21:41" no fuso de São Paulo. */
export function horaCurta(d: Date): string {
  const p = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "America/Sao_Paulo",
  }).formatToParts(d);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${v("day")}/${v("month")} às ${v("hour")}:${v("minute")}`;
}

/** Texto do lembrete ao dono. `janelaAte`: quando fecha a janela de 24 h da pessoa (depois, só pelo WhatsApp dele). */
export function textoCobranca(nome: string, s: Situacao, janelaAte: Date | null, now: Date): { text: string; summary: string } {
  const desde = s.equipeDesde ? horaCurta(s.equipeDesde) : "";
  const janela =
    janelaAte && janelaAte.getTime() > now.getTime()
      ? `A conversa pelo número da Margot fica aberta até ${horaCurta(janelaAte)}; depois, só pelo seu WhatsApp.`
      : "A janela de 24 h já fechou: responda pelo seu WhatsApp.";
  const text = [`⏰ ${nome} ainda espera a nossa equipe (desde ${desde}).`, s.motivo ? `Motivo: ${s.motivo}` : "", janela]
    .filter(Boolean)
    .join("\n");
  return { text, summary: `${nome} ainda espera a nossa equipe desde ${desde}` };
}
