import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { linha, leituraPermitida } from "@/lib/wa/leitura";
import { listarPendencias } from "@/lib/wa/pendencias-service";
import { contarSituacoes, origemConversa, situacaoConversa } from "@/lib/wa/relatorio";
import { describeRoutine, parseReject, parseRoutine, ROUTINE_KEY, ROUTINE_REJECT_KEY } from "@/lib/admin/routine";

export const dynamic = "force-dynamic";

/**
 * Conversa do dono com a Margot (modo secretária), para o Claude analisar e melhorar a Margot.
 * Só pelo endereço único do deploy (VERCEL_URL, atrás da Vercel Authentication) e com LEITURA_SECRETARIA=1. Somente leitura.
 * ?dias=1..31 (padrão 2); ?lista=1 lista as conversas do período; ?contato=ID lê a conversa de um cliente;
 * ?pendencias=1 lista as pendências da Margot (abertas e concluídas há até 30 dias);
 * ?relatorio=1 (dias padrão 7): conversas de clientes por número, com origem e situação, pedidos, preços de Regras e caixa do mês, sem dados pessoais;
 * ?rotina=1 mostra a última execução da rotina diária (quando rodou e se o resumo do dia saiu).
 */
export async function GET(req: NextRequest) {
  // Os dois cabeçalhos de endereço, quando existem, têm de ser o endereço único deste deploy.
  const hosts = [req.headers.get("host"), req.headers.get("x-forwarded-host")].filter((h): h is string => !!h);
  if (!hosts.length || !hosts.every((h) => leituraPermitida(h, process.env.LEITURA_SECRETARIA, process.env.VERCEL_URL))) {
    return NextResponse.json({ ok: false, error: "não encontrado" }, { status: 404 });
  }
  const q = req.nextUrl.searchParams;
  const dias = Math.min(Math.max(Number(q.get("dias")) || 2, 1), 31);
  const since = new Date(Date.now() - dias * 86_400_000);
  const headers = { "cache-control": "no-store", "x-robots-tag": "noindex" };

  // ?pendencias=1: pedidos de melhoria que o dono ditou à Margot (para a rotina da manhã do Claude).
  if (q.get("pendencias") === "1") {
    return NextResponse.json({ ok: true, data: { pendencias: await listarPendencias() } }, { headers });
  }

  // ?relatorio=1: retrato dos últimos dias (padrão 7) para o resumo didático da manhã. Sem nome, telefone nem documento.
  if (q.get("relatorio") === "1") {
    const agora = new Date();
    const desde = new Date(agora.getTime() - (Number(q.get("dias")) ? dias : 7) * 86_400_000);
    const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);
    const [contatos, pedidos, servicos, recebidos, despesas, aReceber] = await Promise.all([
      prisma.waContact.findMany({
        where: { isOwner: false, ignoredAt: null, lastMessageAt: { gte: desde } },
        orderBy: { lastMessageAt: "desc" },
        take: 100,
        select: {
          id: true, orderId: true, adSourceId: true, adHeadline: true, createdAt: true,
          messages: { orderBy: { id: "desc" }, take: 1, select: { direction: true, createdAt: true } },
          _count: { select: { messages: true } },
        },
      }),
      prisma.order.findMany({
        where: { OR: [{ updatedAt: { gte: desde } }, { eventDate: { gte: agora } }] },
        orderBy: { eventDate: "asc" },
        take: 100,
        select: {
          id: true, status: true, lostReason: true, eventDate: true, city: true, serviceIds: true, createdBy: true, createdAt: true,
          quotes: { orderBy: { id: "desc" }, take: 1, select: { totalCents: true, sentAt: true } },
        },
      }),
      prisma.service.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" }, select: { name: true, priceCents: true, isAddon: true } }),
      prisma.payment.aggregate({ where: { status: "recebido", paidAt: { gte: inicioMes } }, _sum: { amountCents: true } }),
      prisma.expense.aggregate({ where: { status: "pago", date: { gte: inicioMes } }, _sum: { amountCents: true } }),
      prisma.payment.aggregate({ where: { status: { in: ["a_receber", "atrasado"] } }, _sum: { amountCents: true } }),
    ]);
    const statusPedido = new Map<number, string>(pedidos.map((p: { id: number; status: string }) => [p.id, p.status]));
    const conversas = contatos.map((c) => {
      const ultima = c.messages[0];
      const situacao = situacaoConversa(
        { pedidoStatus: c.orderId ? statusPedido.get(c.orderId) : null, ultimaDe: (ultima?.direction as "in" | "out") ?? null, ultimaEm: ultima?.createdAt ?? null },
        agora,
      );
      return { conversa: `#${c.id}`, origem: origemConversa(c), comecouEm: c.createdAt, mensagens: c._count.messages, pedido: c.orderId ? `#${c.orderId}` : null, situacao };
    });
    return NextResponse.json(
      {
        ok: true,
        data: {
          periodo: { desde, ate: agora },
          resumo: contarSituacoes(conversas.map((c) => c.situacao)),
          conversas,
          pedidos: pedidos.map((p) => ({
            pedido: `#${p.id}`, status: p.status, motivoDaPerda: p.lostReason || null, data: p.eventDate, cidade: p.city || null,
            servicos: p.serviceIds, criadoPor: p.createdBy, criadoEm: p.createdAt,
            orcamento: p.quotes[0] ? { totalCents: p.quotes[0].totalCents, enviadoEm: p.quotes[0].sentAt } : null,
          })),
          precos: servicos,
          caixaDoMes: {
            recebidoCents: recebidos._sum.amountCents ?? 0,
            despesasPagasCents: despesas._sum.amountCents ?? 0,
            aReceberCents: aReceber._sum.amountCents ?? 0,
          },
        },
      },
      { headers },
    );
  }

  // ?rotina=1: para conferir se o resumo das 7h saiu, já que a Vercel do plano grátis guarda só 1 h de log.
  if (q.get("rotina") === "1") {
    const [row, rej] = await Promise.all([
      prisma.setting.findUnique({ where: { key: ROUTINE_KEY } }),
      prisma.setting.findUnique({ where: { key: ROUTINE_REJECT_KEY } }),
    ]);
    const record = parseRoutine(row?.value);
    const recusa = parseReject(rej?.value);
    return NextResponse.json(
      { ok: true, data: { rotina: record, ultimaRecusa: recusa, descricao: describeRoutine(record, new Date(), !!process.env.CRON_SECRET?.trim(), recusa) } },
      { headers },
    );
  }

  // ?lista=1: conversas com movimento no período (para achar a de um cliente). ?contato=ID: a conversa desse contato.
  if (q.get("lista") === "1") {
    const contacts = await prisma.waContact.findMany({
      where: { lastMessageAt: { gte: since } },
      orderBy: { lastMessageAt: "desc" },
      take: 100,
      select: { id: true, name: true, isOwner: true, ignoredAt: true, ignoredReason: true, pausedUntil: true, orderId: true, lastMessageAt: true },
    });
    return NextResponse.json({ ok: true, data: { conversas: contacts } }, { headers });
  }
  const contatoId = Number(q.get("contato"));
  const target = Number.isInteger(contatoId) && contatoId > 0
    ? await prisma.waContact.findUnique({ where: { id: contatoId }, select: { id: true, isOwner: true } })
    : await prisma.waContact.findFirst({ where: { isOwner: true }, select: { id: true, isOwner: true } });
  const owner = target;
  if (!owner) return NextResponse.json({ ok: true, data: { mensagens: [] } });
  const rows = await prisma.waMessage.findMany({
    where: { contactId: owner.id, createdAt: { gte: since } },
    orderBy: { id: "asc" },
    take: 600,
    select: { id: true, createdAt: true, direction: true, author: true, type: true, text: true, fileName: true, action: true, actionDoneAt: true, status: true, kind: true },
  });
  return NextResponse.json(
    { ok: true, data: { contato: owner.id, dias, total: rows.length, mensagens: rows.map((r) => linha(r, owner.isOwner ? "leonardo" : "cliente")) } },
    { headers },
  );
}
