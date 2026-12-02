// O que o painel (/admin/conversas) precisa: lista de conversas, histórico, resposta do Leonardo e pausa da Margot.

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { RuleError, STATUS_LABELS, type OrderStatus } from "@/lib/gestor/rules";
import { siteUrl } from "@/lib/gestor/service";
import { blockUsers, explainError, phoneExtras, phoneInfo, registerNumber, subscribeApp, unblockUsers, WaApiError, type PhoneExtras } from "./client";
import { waCanSend, waConfig, waMissing } from "./config";
import { truncate } from "./format";
import { notifyOwner } from "./notify";
import { idsDeOrdem, ordenar, proximaPosicaoNoTopo } from "./ordem";
import { formatPhone, phoneVariants } from "./phone";
import { conferirAnexo, conferirLegenda } from "./anexo";
import { sendFile, sendText } from "./send";
import { isPaused, ownerPhone, PAUSED_FOREVER, windowOpen, type WaContact } from "./store";
import { NOTICE_TYPES } from "./view";
import { soAcolhimento } from "./espera";
import { situacao } from "./situacao";
import { dispensarConversa, marcasDeEspera } from "./situacao-service";
import { voiceReady } from "./voice";

/** Ao responder pelo painel, a Margot fica quieta nesta conversa por este tempo. */
const MANUAL_PAUSE_HOURS = 24;

async function orderInfo(contact: WaContact) {
  if (!contact.orderId) return null;
  const o = await prisma.order.findUnique({ where: { id: contact.orderId }, select: { id: true, status: true, eventDate: true } });
  return o ? { id: o.id, status: o.status, statusLabel: STATUS_LABELS[o.status as OrderStatus] ?? o.status, eventDate: o.eventDate?.toISOString().slice(0, 10) ?? null } : null;
}

function contactView(c: WaContact) {
  return {
    id: c.id,
    name: c.name,
    phone: formatPhone(c.waId),
    waId: c.waId,
    isOwner: c.isOwner,
    paused: isPaused(c),
    pausedUntil: isPaused(c) && c.pausedUntil! < PAUSED_FOREVER ? c.pausedUntil!.toISOString() : null,
    windowOpen: windowOpen(c),
    unread: c.unread,
    lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
    lastInboundAt: c.lastInboundAt?.toISOString() ?? null,
    ignored: Boolean(c.ignoredAt),
    ignoredReason: c.ignoredAt ? c.ignoredReason || "manual" : "",
    blocked: Boolean(c.blockedAt),
    pinned: c.pinOrder !== null,
    pinOrder: c.pinOrder,
    // Anúncio de que a pessoa veio (clique para o WhatsApp), se veio de um.
    ad: c.adSourceId || c.adClickId ? { id: c.adSourceId, headline: c.adHeadline, at: c.adAt?.toISOString() ?? null } : null,
  };
}

/**
 * Lista de conversas. Sem filtro: as que a Margot atende (as ignoradas saem da lista).
 * `ignored: true`: só as ignoradas, para a aba "Ignoradas". `orderId`: as do pedido, ignoradas ou não.
 */
export async function listConversations(filter: { orderId?: number; ignored?: boolean } = {}) {
  let where: Prisma.WaContactWhereInput = filter.ignored ? { ignoredAt: { not: null }, isOwner: false } : { ignoredAt: null };
  if (filter.orderId) {
    const o = await prisma.order.findUnique({ where: { id: filter.orderId }, include: { client: true } });
    if (!o) return [];
    where = { OR: [{ orderId: o.id }, { waId: { in: phoneVariants(o.client.phone) } }] };
  }
  // Última mensagem que conta (reação não pede resposta).
  const include = { messages: { where: { type: { not: "reaction" } }, orderBy: { id: "desc" }, take: 1 } } satisfies Prisma.WaContactInclude;
  const recent = await prisma.waContact.findMany({ where, orderBy: { lastMessageAt: { sort: "desc", nulls: "last" } }, take: 100, include });
  // A sua conversa e as fixadas à mão aparecem sempre, mesmo que as 100 mais recentes não incluam.
  const always =
    filter.ignored || filter.orderId
      ? []
      : await prisma.waContact.findMany({ where: { ignoredAt: null, OR: [{ isOwner: true }, { pinOrder: { not: null } }], id: { notIn: recent.map((c) => c.id) } }, include });
  const contacts = [...recent, ...always];
  const clients = await prisma.client.findMany({
    where: { id: { in: contacts.map((c) => c.clientId).filter((n): n is number => n !== null) } },
    select: { id: true, name: true },
  });
  // Quem espera quem (situacao.ts): a cliente que escreveu, ou a nossa equipe que foi chamada e ainda não respondeu.
  const marcas = await marcasDeEspera(contacts.map((c) => c.id));
  const now = new Date();
  const rows = await Promise.all(
    contacts.map(async (c) => {
      const last = c.messages[0];
      const order = await orderInfo(c);
      const onlyNotice = last?.direction === "in" && NOTICE_TYPES.includes(last.type);
      const m = marcas.get(c.id);
      const sit = situacao(
        {
          last: last ? { direction: last.direction, author: last.author, kind: last.kind } : null,
          lastInboundAt: c.lastInboundAt,
          aviso: m?.aviso ?? null,
          ultimaDoDonoAt: m?.ultimaDoDonoAt ?? null,
          dispensadaAt: m?.dispensadaAt ?? null,
        },
        now,
      );
      return {
        ...contactView(c),
        clientName: clients.find((x) => x.id === c.clientId)?.name ?? null,
        order,
        onlyNotice,
        last: last
          ? {
              direction: last.direction,
              author: last.author,
              type: last.type,
              text: truncate(last.text || "", 140),
              status: last.status,
              at: last.createdAt.toISOString(),
            }
          : null,
        // Só o acolhimento automático (reserva da Margot sem IA, resposta automática) ainda espera a equipe.
        // "Dispensar" tira da espera até a pessoa escrever de novo.
        waiting: (sit.clienteEspera || sit.equipeDeve) && !c.isOwner,
        clientWaiting: sit.clienteEspera && !c.isOwner,
        // A Margot chamou a nossa equipe (orçamento, "precisa de você") e o dono ainda não respondeu à pessoa.
        team: sit.equipeDeve && sit.equipeDesde && !c.isOwner ? { since: sit.equipeDesde.toISOString(), reason: sit.motivo } : null,
        onlyAutoReply: soAcolhimento(last) && !c.isOwner,
      };
    }),
  );
  // Só a lista principal tem ordem própria; "Ignoradas" e a do pedido seguem a data da última mensagem.
  return filter.ignored || filter.orderId ? rows : ordenar(rows.map((r) => ({ ...r, hasOrder: r.order !== null, pinOrder: r.pinOrder })));
}

export async function getConversation(id: number) {
  const contact = await prisma.waContact.findUnique({ where: { id } });
  if (!contact) throw new RuleError("conversa_nao_encontrada", "Conversa não encontrada.", 404);
  const messages = await prisma.waMessage.findMany({ where: { contactId: id }, orderBy: { id: "desc" }, take: 200 });
  messages.reverse();
  const client = contact.clientId
    ? await prisma.client.findUnique({ where: { id: contact.clientId }, select: { name: true } })
    : null;
  // A nossa equipe deve resposta nesta conversa? (aviso da Margot que o dono ainda não respondeu; situacao.ts)
  const m = (await marcasDeEspera([contact.id])).get(contact.id);
  const sit = situacao(
    { last: null, lastInboundAt: contact.lastInboundAt, aviso: m?.aviso ?? null, ultimaDoDonoAt: m?.ultimaDoDonoAt ?? null, dispensadaAt: m?.dispensadaAt ?? null },
    new Date(),
  );
  const team = sit.equipeDeve && sit.equipeDesde && !contact.isOwner ? { since: sit.equipeDesde.toISOString(), reason: sit.motivo } : null;
  return {
    contact: { ...contactView(contact), clientName: client?.name ?? null, order: await orderInfo(contact), team },
    messages: messages
      .filter((m) => m.status !== "rascunho")
      .map((m) => ({
        id: m.id,
        direction: m.direction,
        author: m.author,
        type: m.type,
        kind: m.kind,
        text: m.text,
        mediaId: m.mediaId,
        mediaMime: m.mediaMime,
        fileName: m.fileName,
        status: m.status,
        error: m.error,
        createdAt: m.createdAt.toISOString(),
      })),
  };
}

export async function markConversationRead(id: number) {
  await prisma.waContact.update({ where: { id }, data: { unread: 0 } });
}

/** Mensagens não lidas das conversas que a Margot atende (as ignoradas não contam). */
export async function unreadTotal() {
  const agg = await prisma.waContact.aggregate({ where: { isOwner: false, ignoredAt: null }, _sum: { unread: true } });
  return agg._sum.unread ?? 0;
}

/** Quantas conversas estão ignoradas (número da aba "Ignoradas"). */
export async function ignoredCount() {
  return prisma.waContact.count({ where: { isOwner: false, ignoredAt: { not: null } } });
}

/** Conversa em que o Leonardo pode responder agora pelo número da Margot; se não puder, o erro diz por quê. */
async function replyableContact(id: number) {
  if (!waCanSend()) throw new RuleError("whatsapp_desligado", "O WhatsApp ainda não está configurado (veja Regras).", 503);
  const contact = await prisma.waContact.findUnique({ where: { id } });
  if (!contact) throw new RuleError("conversa_nao_encontrada", "Conversa não encontrada.", 404);
  if (contact.blockedAt) throw new RuleError("bloqueado", "Esta pessoa está bloqueada no WhatsApp. Desbloqueie para responder.", 409);
  if (!windowOpen(contact)) {
    throw new RuleError(
      "janela_fechada",
      "Faz mais de 24h que a pessoa não escreve, e o WhatsApp não deixa a empresa mandar mensagem livre. Use \"Abrir no meu WhatsApp\".",
      409,
    );
  }
  return contact;
}

/** Depois que o Leonardo responde pelo painel (texto ou arquivo): a Margot fica quieta 24h nesta conversa. */
async function afterOwnerReply(contact: WaContact) {
  if (contact.isOwner) return;
  const until = new Date(Date.now() + MANUAL_PAUSE_HOURS * 3_600_000);
  const keep = contact.pausedUntil && contact.pausedUntil > until ? contact.pausedUntil : until;
  // notifiedAt zerado: a próxima mensagem da pessoa é novidade e deve chegar no celular dele.
  // Quem recebe resposta dele deixa de ser "ignorada": senão o que a pessoa responder passaria batido.
  const wake = contact.ignoredAt ? { ignoredAt: null, ignoredReason: "" } : {};
  await prisma.waContact.update({ where: { id: contact.id }, data: { pausedUntil: keep, unread: 0, notifiedAt: null, ...wake } });
}

/** Leonardo responde pelo painel: a mensagem sai pelo número da Margot e ela pausa nesta conversa. */
export async function sendAsLeonardo(id: number, text: string) {
  const body = text.trim().slice(0, 4000);
  if (!body) throw new RuleError("mensagem_vazia", "Escreva a mensagem.", 400);
  const contact = await replyableContact(id);
  const r = await sendText(contact, body, { author: "leonardo" });
  if (!r.ok) throw new RuleError("falha_envio", explainError(r.error), 502);
  await afterOwnerReply(contact);
  return getConversation(id);
}

/**
 * PDF ou foto pelo painel (Conversas → 📎), como o Leonardo, pelo número da Margot: mesmas regras da resposta em
 * texto (janela de 24h, bloqueio, Margot pausada depois). O texto da caixa vai como legenda do arquivo.
 */
export async function sendFileAsLeonardo(id: number, arquivo: { nome: string; dados: Buffer }, texto: string) {
  const conferido = conferirAnexo({ nome: arquivo.nome, tamanho: arquivo.dados.length, inicio: arquivo.dados.subarray(0, 1024) });
  if (!conferido.ok) throw new RuleError("arquivo_invalido", conferido.erro, 400);
  const legenda = conferirLegenda(texto);
  if (!legenda.ok) throw new RuleError("legenda_longa", legenda.erro, 400);
  const contact = await replyableContact(id);
  const { anexo } = conferido;
  let r;
  try {
    r = await sendFile(contact, { data: arquivo.dados, mime: anexo.mime, fileName: anexo.nome, kind: anexo.tipo }, legenda.legenda, "leonardo");
  } catch (e) {
    // A subida do arquivo para a Meta falhou: nada foi enviado nem gravado.
    console.error(`[whatsapp] subir arquivo para contato ${contact.id}`, e);
    throw new RuleError("falha_envio", explainError(e), 502);
  }
  if (!r.ok) throw new RuleError("falha_envio", explainError(r.error), 502);
  await afterOwnerReply(contact);
  return getConversation(id);
}

/** "Dispensar": já respondido por fora ou nada a responder. Sai de Hoje e do resumo até a pessoa escrever de novo. */
export async function dismissConversation(id: number) {
  const contact = await prisma.waContact.findUnique({ where: { id }, select: { id: true, isOwner: true } });
  if (!contact || contact.isOwner) throw new RuleError("conversa_nao_encontrada", "Conversa não encontrada.", 404);
  await dispensarConversa(id);
  return getConversation(id);
}

export async function setPaused(id: number, paused: boolean) {
  await prisma.waContact.update({ where: { id }, data: { pausedUntil: paused ? PAUSED_FOREVER : null } });
  return getConversation(id);
}

// ─── Ignorar e bloquear ──────────────────────────────────────

async function contactOrThrow(id: number) {
  const contact = await prisma.waContact.findUnique({ where: { id } });
  if (!contact) throw new RuleError("conversa_nao_encontrada", "Conversa não encontrada.", 404);
  return contact;
}

/** O que chegou antes de ignorar não deve ser respondido: fica como tratado. */
const settlePending = (contactId: number) =>
  prisma.waMessage.updateMany({ where: { contactId, direction: "in", handledAt: null }, data: { handledAt: new Date() } });

/**
 * Ignorar: a Margot não responde, o dono não é avisado e nada conta como não lida (as mensagens continuam
 * guardadas, na aba "Ignoradas"). Reativar desfaz. Ignorar à mão vale até o dono reativar.
 */
export async function setIgnored(id: number, ignored: boolean) {
  const contact = await contactOrThrow(id);
  if (ignored) {
    if (contact.isOwner) throw new RuleError("conversa_do_dono", "Esta é a sua própria conversa com a Margot: não dá para ignorar.", 400);
    await prisma.waContact.update({ where: { id }, data: { ignoredAt: contact.ignoredAt ?? new Date(), ignoredReason: "manual", unread: 0 } });
    await settlePending(id);
  } else {
    if (contact.blockedAt) throw new RuleError("bloqueado", "Esta pessoa está bloqueada no WhatsApp. Desbloqueie antes de reativar.", 409);
    await prisma.waContact.update({ where: { id }, data: { ignoredAt: null, ignoredReason: "" } });
  }
  return getConversation(id);
}

/** Fixa a conversa no topo da lista (acima das fixadas anteriores) ou solta de volta na ordem automática. */
export async function setPinned(id: number, pinned: boolean) {
  const contact = await contactOrThrow(id);
  if (contact.isOwner) throw new RuleError("conversa_do_dono", "A sua conversa com a Margot já fica sempre no topo.", 400);
  if (pinned) {
    if (contact.pinOrder === null) {
      const all = await prisma.waContact.findMany({ where: { pinOrder: { not: null } }, select: { pinOrder: true } });
      await prisma.waContact.update({ where: { id }, data: { pinOrder: proximaPosicaoNoTopo(all.map((x) => x.pinOrder)) } });
    }
  } else {
    await prisma.waContact.update({ where: { id }, data: { pinOrder: null } });
  }
  return getConversation(id);
}

/** Grava a ordem das fixadas depois de arrastar: `ids` na ordem em que ficaram, de cima para baixo. */
export async function reorderPinned(raw: unknown) {
  const ids = idsDeOrdem(raw);
  if (!ids) throw new RuleError("ordem_invalida", "Ordem inválida.", 400);
  const found = await prisma.waContact.findMany({ where: { id: { in: ids }, isOwner: false, pinOrder: { not: null } }, select: { id: true } });
  if (found.length !== ids.length) throw new RuleError("ordem_invalida", "Só dá para reordenar conversas fixadas.", 400);
  await prisma.$transaction(ids.map((id, i) => prisma.waContact.update({ where: { id }, data: { pinOrder: i } })));
  return { ids };
}

const BLOCK_WINDOW_TEXT = "O WhatsApp só deixa bloquear quem escreveu nas últimas 24 horas.";

/**
 * Bloquear no WhatsApp (API de bloqueio da Meta): a pessoa não consegue mais escrever para o número da Margot.
 * A Meta só aceita quem escreveu nas últimas 24 horas. Bloquear também ignora a conversa.
 */
export async function blockContact(id: number) {
  if (!waCanSend()) throw new RuleError("whatsapp_desligado", "O WhatsApp ainda não está configurado (veja Regras).", 503);
  const contact = await contactOrThrow(id);
  if (contact.isOwner) throw new RuleError("conversa_do_dono", "Este é o seu número: não dá para bloquear.", 400);
  if (contact.blockedAt) return getConversation(id);
  if (!windowOpen(contact)) throw new RuleError("fora_da_janela", BLOCK_WINDOW_TEXT, 409);
  try {
    await blockUsers([contact.waId]);
  } catch (e) {
    if (e instanceof WaApiError && e.code === 131047) throw new RuleError("fora_da_janela", BLOCK_WINDOW_TEXT, 409);
    throw new RuleError("falha_bloqueio", explainError(e), 502);
  }
  const now = new Date();
  await prisma.waContact.update({ where: { id }, data: { blockedAt: now, ignoredAt: contact.ignoredAt ?? now, ignoredReason: "manual", unread: 0 } });
  await settlePending(id);
  return getConversation(id);
}

/** Desfaz o bloqueio no WhatsApp. A conversa continua ignorada até o dono reativar. */
export async function unblockContact(id: number) {
  if (!waCanSend()) throw new RuleError("whatsapp_desligado", "O WhatsApp ainda não está configurado (veja Regras).", 503);
  const contact = await contactOrThrow(id);
  if (!contact.blockedAt) return getConversation(id);
  try {
    await unblockUsers([contact.waId]);
  } catch (e) {
    throw new RuleError("falha_desbloqueio", explainError(e), 502);
  }
  await prisma.waContact.update({ where: { id }, data: { blockedAt: null } });
  return getConversation(id);
}

// ─── Conexão (Regras) ────────────────────────────────────────

export async function connectionStatus() {
  const missing = waMissing();
  const c = waConfig();
  const last = await prisma.setting.findUnique({ where: { key: "whatsappUltimoWebhook" } });
  const owner = await ownerPhone();
  let numero: Record<string, unknown> | null = null;
  let erro: string | null = null;
  let saude: PhoneExtras | null = null;
  if (waCanSend()) {
    try {
      numero = { ...(await phoneInfo()) };
    } catch (e) {
      erro = explainError(e);
    }
    // Só o cartão usa: se a Meta não devolver, o cartão segue como antes.
    if (numero) saude = await phoneExtras().catch(() => null);
  }
  const site = siteUrl();
  return {
    configurado: missing.length === 0,
    faltando: missing,
    numero,
    saude,
    erro,
    webhookUrl: site ? `${site}/api/whatsapp/webhook` : "/api/whatsapp/webhook",
    ultimoWebhook: last?.value ?? null,
    dono: owner ? formatPhone(owner) : null,
    voz: voiceReady(),
    modelo: c.ownerTemplate,
    temWaba: Boolean(c.wabaId),
  };
}

export async function connectionAction(action: string, input: Record<string, unknown>) {
  if (!waCanSend()) throw new RuleError("whatsapp_desligado", "Configure WHATSAPP_TOKEN e WHATSAPP_PHONE_NUMBER_ID na Vercel primeiro.", 400);
  try {
    if (action === "registrar") {
      const pin = String(input.pin ?? "").replace(/\D/g, "");
      if (pin.length !== 6) throw new RuleError("pin_invalido", "O PIN precisa ter 6 números.", 400);
      await registerNumber(pin);
      return { mensagem: "Número registrado na API do WhatsApp. Guarde esse PIN: é a confirmação em duas etapas do número." };
    }
    if (action === "assinar") {
      await subscribeApp();
      return { mensagem: "Pronto: o app passa a receber as mensagens desta conta do WhatsApp." };
    }
    if (action === "teste") {
      const owner = await ownerPhone();
      if (!owner) throw new RuleError("sem_dono", "Preencha \"Seu WhatsApp pessoal\" nas Regras e salve.", 400);
      const r = await notifyOwner({
        text: "Olá, Leonardo! Aqui é a Margot. A conexão com o WhatsApp está funcionando. ✅",
        summary: "teste de conexão da Margot",
      });
      const msg: Record<string, string> = {
        enviado: "Mensagem de teste enviada para o seu WhatsApp.",
        modelo: "Mandei o aviso modelo (a conversa estava fechada). Responda qualquer coisa no seu WhatsApp para receber o teste.",
        fila: "Não consegui mandar o aviso modelo. Mande um \"oi\" do seu WhatsApp para o número da Margot e o teste chega em seguida.",
        falhou: "O WhatsApp recusou a mensagem. Veja o erro na conversa \"Leonardo\" em Conversas.",
        desligado: "WhatsApp ou seu número ainda não configurados.",
      };
      return { mensagem: msg[r.result] };
    }
  } catch (e) {
    if (e instanceof RuleError) throw e;
    throw new RuleError("whatsapp_recusou", explainError(e), 502);
  }
  throw new RuleError("acao_invalida", "Ação desconhecida.", 400);
}
