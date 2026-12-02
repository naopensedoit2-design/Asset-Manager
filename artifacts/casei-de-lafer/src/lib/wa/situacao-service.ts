// Banco das marcas de espera (regras puras em situacao.ts): quem a conversa espera, "Dispensar" e o lembrete ao dono.
// Tudo na tabela Setting, sem coluna nova.

import { prisma } from "@/lib/prisma";
import { AVISO_PREFIX, lerUltimoAviso, type UltimoAviso } from "./aviso";
import { COBRANCA_PREFIX, DISPENSA_PREFIX, lerDispensa } from "./situacao";

export interface Marcas {
  aviso: UltimoAviso | null;
  ultimaDoDonoAt: Date | null;
  dispensadaAt: Date | null;
  /** `at` do aviso que já recebeu o lembrete ao dono. */
  cobradoAvisoAt: number | null;
}

const VAZIA: Marcas = { aviso: null, ultimaDoDonoAt: null, dispensadaAt: null, cobradoAvisoAt: null };

/** Marcas de várias conversas de uma vez (duas consultas, qualquer quantidade de conversas). */
export async function marcasDeEspera(contactIds: number[]): Promise<Map<number, Marcas>> {
  const out = new Map<number, Marcas>();
  const ids = [...new Set(contactIds)].filter((n) => Number.isInteger(n));
  if (!ids.length) return out;
  const keys = ids.flatMap((id) => [`${AVISO_PREFIX}${id}`, `${DISPENSA_PREFIX}${id}`, `${COBRANCA_PREFIX}${id}`]);
  const [rows, donos] = await Promise.all([
    prisma.setting.findMany({ where: { key: { in: keys } } }),
    prisma.waMessage.groupBy({
      by: ["contactId"],
      where: { contactId: { in: ids }, direction: "out", author: "leonardo", status: { not: "falhou" } },
      _max: { createdAt: true },
    }),
  ]);
  const get = (id: number) => {
    let m = out.get(id);
    if (!m) out.set(id, (m = { ...VAZIA }));
    return m;
  };
  for (const r of rows) {
    const [prefix, id] = [r.key.slice(0, r.key.indexOf(":") + 1), Number(r.key.slice(r.key.indexOf(":") + 1))];
    if (!Number.isInteger(id)) continue;
    if (prefix === AVISO_PREFIX) get(id).aviso = lerUltimoAviso(r.value);
    else if (prefix === DISPENSA_PREFIX) get(id).dispensadaAt = lerDispensa(r.value);
    else if (prefix === COBRANCA_PREFIX) {
      const n = Number(r.value);
      get(id).cobradoAvisoAt = Number.isFinite(n) ? n : null;
    }
  }
  for (const d of donos) if (d._max.createdAt) get(d.contactId).ultimaDoDonoAt = d._max.createdAt;
  return out;
}

export async function marcasDe(contactId: number): Promise<Marcas> {
  return (await marcasDeEspera([contactId])).get(contactId) ?? { ...VAZIA };
}

/** "Dispensar": tira a conversa de Hoje, do resumo e da secretária até a pessoa escrever de novo. */
export async function dispensarConversa(contactId: number, now = new Date()): Promise<void> {
  const key = `${DISPENSA_PREFIX}${contactId}`;
  const value = now.toISOString();
  await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

/** Anota o lembrete ao dono deste aviso (um por aviso). */
export async function marcarCobranca(contactId: number, avisoAt: number): Promise<void> {
  const key = `${COBRANCA_PREFIX}${contactId}`;
  const value = String(avisoAt);
  await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

/** Grava o aviso à equipe desta conversa (o mesmo registro que encaminhar_para_equipe usa para não repetir aviso). */
export async function marcarAvisoEquipe(contactId: number, motivo: string, now = Date.now()): Promise<void> {
  const key = `${AVISO_PREFIX}${contactId}`;
  const value = JSON.stringify({ at: now, motivo: motivo.slice(0, 1200) });
  await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}
