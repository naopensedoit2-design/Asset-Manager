// Resumo do dia que a Margot manda ao Leonardo pela manhã (rotina diária da Vercel, 7h).
// Vai todo dia (o dono conta com ele como relatório das conversas); sem nada pendente, diz "nada pendente".

import { prisma } from "@/lib/prisma";
import * as gestor from "@/lib/gestor/service";
import { addDays, formatBRL, formatDateBR, TIMEZONE, todayISO } from "@/lib/gestor/rules";
import { waCanSend } from "./config";
import { linkButtonMessage } from "./client";
import { notifyOwner } from "./notify";
import { countByKind, monthStart, quotaReport } from "./quota";
import { contactLabel } from "./store";
import { AVISO_PREFIX } from "./aviso";
import { conversaELead } from "./contato";
import { conversasLinha, resumoParte, SILENT_TYPES } from "./resumo";
import { avisoDeOrcamento, horaCurta, situacao } from "./situacao";
import { marcasDeEspera } from "./situacao-service";
import { idsLembrados, PLACAS_PREFIX, placasLinha, placasParaLembrar, placasParte } from "./placas";

export async function dailySummary(now = new Date()) {
  const today = todayISO(now);
  const tomorrow = addDays(today, 1);
  const d = await gestor.getDashboard(now);
  const waiting = await prisma.waContact.findMany({
    where: { isOwner: false, ignoredAt: null, lastInboundAt: { gte: new Date(now.getTime() - 3 * 86_400_000) } },
    include: { messages: { where: { type: { notIn: SILENT_TYPES } }, orderBy: { id: "desc" }, take: 1 } },
  });
  // Aviso de sistema do WhatsApp (ex.: troca de número) não é cliente esperando resposta. Quem só recebeu o
  // acolhimento automático (reserva da Margot sem IA, resposta automática) ainda espera a equipe.
  // "Dispensar" (o dono já respondeu por fora) tira da lista até a pessoa escrever de novo (situacao.ts).
  const marcas = await marcasDeEspera(waiting.map((c) => c.id));
  const espera = (c: (typeof waiting)[number]) => {
    const m = marcas.get(c.id);
    const last = c.messages[0];
    return situacao(
      {
        last: last ? { direction: last.direction, author: last.author, kind: last.kind } : null,
        lastInboundAt: c.lastInboundAt,
        aviso: null,
        ultimaDoDonoAt: m?.ultimaDoDonoAt ?? null,
        dispensadaAt: m?.dispensadaAt ?? null,
      },
      now,
    ).clienteEspera;
  };
  const unanswered = await Promise.all(waiting.filter(espera).map((c) => contactLabel(c)));

  // Quem espera a nossa equipe: a Margot avisou (orçamento, "precisa de você") e ninguém respondeu à pessoa ainda.
  const avisos = await prisma.setting.findMany({ where: { key: { startsWith: AVISO_PREFIX } }, select: { key: true } });
  const avisoIds = avisos.map((a) => Number(a.key.slice(AVISO_PREFIX.length))).filter((n) => Number.isInteger(n) && n > 0);
  const comAviso = avisoIds.length
    ? await prisma.waContact.findMany({ where: { id: { in: avisoIds }, isOwner: false, ignoredAt: null, blockedAt: null } })
    : [];
  const marcasAviso = await marcasDeEspera(comAviso.map((c) => c.id));
  const teamOwes: string[] = [];
  const teamIds = new Set<number>();
  for (const c of comAviso) {
    const m = marcasAviso.get(c.id);
    const sit = situacao({ last: null, lastInboundAt: c.lastInboundAt, aviso: m?.aviso ?? null, ultimaDoDonoAt: m?.ultimaDoDonoAt ?? null, dispensadaAt: m?.dispensadaAt ?? null }, now);
    if (!sit.equipeDeve || !sit.equipeDesde) continue;
    teamIds.add(c.id);
    teamOwes.push(`${await contactLabel(c)} (${avisoDeOrcamento(sit.motivo) ? "proposta" : "retorno"}, desde ${horaCurta(sit.equipeDesde)})`);
  }

  // Margot desligada em Regras: o resumo lembra, para ela não ficar parada sem ninguém perceber.
  const settings = await gestor.getSettings();
  const botOff = !settings.margotWhatsapp;
  // Cota grátis de mensagens do mês (R19): só aparece a partir de 70%.
  const sent = await prisma.waMessage.groupBy({
    by: ["type"],
    where: { direction: "out", status: { in: ["enviada", "entregue", "lida"] }, createdAt: { gte: monthStart(today) } },
    _count: { _all: true },
  });
  // Captação: leads novos, pedidos novos e datas fechadas nas últimas 24 h, e lembretes enviados.
  const since = new Date(now.getTime() - 86_400_000);
  const [newContacts, newOrders, closed, reminders, wroteToday] = await Promise.all([
    prisma.waContact.findMany({
      where: { isOwner: false, ignoredAt: null, createdAt: { gte: since } },
      select: {
        orderId: true,
        adSourceId: true,
        adClickId: true,
        adAt: true,
        messages: { select: { direction: true, author: true, kind: true, text: true }, orderBy: { id: "desc" }, take: 40 },
      },
    }),
    prisma.order.count({ where: { createdAt: { gte: since } } }),
    prisma.orderHistory.count({ where: { toStatus: "confirmado", createdAt: { gte: since } } }),
    prisma.waMessage.count({ where: { kind: "lembrete", direction: "out", createdAt: { gte: since } } }),
    prisma.waContact.count({ where: { isOwner: false, ignoredAt: null, lastInboundAt: { gte: since } } }),
  ]);
  // Lead novo é quem quer o carro: "Oi" sozinho ou quem procura outra pessoa não conta (contato.ts).
  const newLeads = newContacts.filter((c) => {
    const textos = (lado: string) => c.messages.filter((m) => m.direction === lado && m.author !== "sistema" && m.kind !== "engano").map((m) => m.text);
    return conversaELead({
      temPedido: Boolean(c.orderId),
      veioDeAnuncio: Boolean(c.adSourceId || c.adClickId || c.adAt),
      recebidas: textos("in"),
      nossas: textos("out"),
    });
  }).length;
  const quota = quotaReport(countByKind(sent.map((r) => ({ type: r.type, n: r._count._all }))));

  const describe = (o: (typeof d.upcoming)[number]) =>
    `${o.client.name}${o.eventTime ? ` às ${o.eventTime}` : ""}${o.city ? ` em ${o.city}` : ""}`;
  const todays = d.upcoming.filter((o) => o.eventDate === today);
  const tomorrows = d.upcoming.filter((o) => o.eventDate === tomorrow);
  const alerts = d.alerts.filter((a) => a.type !== "evento_proximo").slice(0, 6);
  // Placas do carro: 6 dias antes de cada evento reservado ou confirmado, uma vez por pedido (placas.ts).
  const placasMarcadas = await prisma.setting.findMany({ where: { key: { startsWith: PLACAS_PREFIX } }, select: { key: true } });
  const placas = placasParaLembrar(
    d.upcoming.map((o) => ({ id: o.id, status: o.status, eventDate: o.eventDate, nome: o.client.name })),
    today,
    idsLembrados(placasMarcadas.map((m) => m.key)),
  );

  const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: TIMEZONE }).format(now);
  const lines = [`☀️ *Bom dia, Leonardo!* ${weekday}, ${formatDateBR(today)}.`];
  if (todays.length) lines.push(`\n*Hoje:* ${todays.map(describe).join("; ")}`);
  if (tomorrows.length) lines.push(`*Amanhã:* ${tomorrows.map(describe).join("; ")}`);
  if (placas.length) lines.push(`\n${placasLinha(placas)}`);
  if (alerts.length) lines.push(`\n*Atenção*\n${alerts.map((a) => `• ${a.title}`).join("\n")}`);
  // "Esperando" conta também quem espera a nossa equipe: a Margot respondeu, mas a resposta de verdade é nossa.
  const waitingToday = waiting.filter((c) => (espera(c) || teamIds.has(c.id)) && c.lastInboundAt && c.lastInboundAt >= since).length;
  lines.push(`\n${conversasLinha({ escreveram: wroteToday, esperando: waitingToday })}`);
  if (teamOwes.length) lines.push(`*Esperando a nossa equipe:* ${teamOwes.slice(0, 5).join(", ")}`);
  if (unanswered.length) lines.push(`*Esperando resposta no WhatsApp:* ${unanswered.slice(0, 5).join(", ")}`);
  if (newLeads || newOrders || closed || reminders) {
    lines.push(
      `\n*Captação (24 h):* ${[
        `${newLeads} lead${newLeads === 1 ? "" : "s"} novo${newLeads === 1 ? "" : "s"}`,
        `${newOrders} pedido${newOrders === 1 ? "" : "s"}`,
        `${closed} data${closed === 1 ? "" : "s"} fechada${closed === 1 ? "" : "s"}`,
        reminders ? `${reminders} lembrete${reminders === 1 ? "" : "s"} enviado${reminders === 1 ? "" : "s"}` : "",
      ]
        .filter(Boolean)
        .join(" · ")}`,
    );
  }
  if (botOff) lines.push("\n⏸️ *Margot desligada no WhatsApp* (Regras): as mensagens dos clientes só chegam para você.");
  if (quota.lines.length) lines.push(`\n${quota.lines.join("\n")}`);
  lines.push(`\nNo mês: recebido ${formatBRL(d.kpis.recebidoMesCents)} · a receber ${formatBRL(d.kpis.aReceberCents)}.`);

  const parts = [
    todays.length ? `hoje ${todays.map((o) => o.client.name).join(" e ")}` : "",
    tomorrows.length ? `amanhã ${tomorrows.map((o) => o.client.name).join(" e ")}` : "",
    placasParte(placas),
    alerts.length ? `${alerts.length} alerta${alerts.length > 1 ? "s" : ""}` : "",
    teamOwes.length ? `${teamOwes.length} esperando a nossa equipe` : "",
    unanswered.length ? `${unanswered.length} conversa${unanswered.length > 1 ? "s" : ""} esperando` : "",
    newLeads ? `${newLeads} lead${newLeads > 1 ? "s" : ""} novo${newLeads > 1 ? "s" : ""}` : "",
    closed ? `${closed} data${closed > 1 ? "s" : ""} fechada${closed > 1 ? "s" : ""}` : "",
    botOff ? "Margot desligada" : "",
    quota.part,
  ].filter(Boolean);

  if (!parts.length) lines.push("\n✅ Nada pendente hoje.");
  return { text: lines.join("\n"), line: resumoParte(parts), worthSending: true, placas: placas.map((p) => p.id) };
}

/** Chamado pela rotina diária. Não manda nada se o WhatsApp ou o número do dono não estiverem configurados. */
export async function sendDailySummary(now = new Date()) {
  if (!waCanSend()) return { enviado: false, motivo: "WhatsApp não configurado" };
  const settings = await gestor.getSettings();
  if (!settings.ownerPhone) return { enviado: false, motivo: "Seu WhatsApp não está em Regras" };
  if (!settings.ownerDailySummary) return { enviado: false, motivo: "Resumo diário desligado em Regras" };
  const s = await dailySummary(now);
  const site = gestor.siteUrl();
  const r = await notifyOwner({
    text: s.text,
    summary: s.line,
    kind: "resumo_diario",
    build: site ? () => linkButtonMessage(s.text, "Abrir o painel", `${site}/admin/hoje`) : undefined,
  });
  const enviado = r.result === "enviado" || r.result === "modelo";
  // Lembrete das placas saiu (completo, pelo modelo ou na fila até o dono responder): não repete amanhã.
  // Se falhou, o próximo resumo tenta de novo enquanto faltarem 2 dias ou mais.
  if (s.placas.length && (enviado || r.result === "fila")) {
    const value = new Date().toISOString();
    await Promise.all(
      s.placas.map((id) =>
        prisma.setting.upsert({ where: { key: `${PLACAS_PREFIX}${id}` }, create: { key: `${PLACAS_PREFIX}${id}`, value }, update: { value } }),
      ),
    ).catch((e) => console.error("[resumo] marca das placas", e));
  }
  return { enviado, como: r.result };
}
