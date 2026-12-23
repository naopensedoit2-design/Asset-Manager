// A Margot atendendo clientes no WhatsApp. Mesmo "cérebro" do chat do site (mesmas regras,
// preços e ferramentas), com o que só o WhatsApp permite: proposta e termo por link, reserva
// provisória, comprovante de Pix conferido pelo Leonardo e aviso direto no celular dele.

import { prisma } from "@/lib/prisma";
import * as gestor from "@/lib/gestor/service";
import {
  formatBRL,
  formatCpf,
  formatDateBR,
  isValidCpf,
  RuleError,
  STATUS_LABELS,
  TIMEZONE,
  todayISO,
  type OrderStatus,
  type Settings,
} from "@/lib/gestor/rules";
import { ensurePublicToken } from "@/lib/documents/data";
import { DATE_TOOL, ORDER_FIELDS } from "@/lib/margot/agent";
import { reescrever, runAgent, systemBlocks, type ToolDef } from "@/lib/margot/claude";
import { feriVoz, pedidoDeVoz } from "@/lib/margot/voz";
import { appendOrderNote, checkDate, registerOrder, toolError } from "@/lib/margot/orders";
import { buildSystemPrompt } from "@/lib/margot/prompt";
import { overMonthlyLimit, recordUsage, type CallUsage } from "@/lib/margot/usage";
import { deveAvisarSemIA, motivoFalhaIA, RESERVA_TEXTO_FIXO, responderPelaReserva, respostaReservaSegura } from "@/lib/margot/reserva";
import { proposeAction } from "./actions";
import { downloadMedia, linkButtonMessage, uploadMedia, type Header } from "./client";
import { attachMedia, mediaBlocks, visibleMedia } from "./media";
import { toWhatsApp, truncate } from "./format";
import { buildHistory } from "./history";
import { AVISO_PREFIX, deveAvisar, lerUltimoAviso } from "./aviso";
import {
  AVISO_DOCUMENTO,
  avisoNomePedido,
  falaDeDocumento,
  falaDoNosso,
  listaDeNomes,
  momentoDoContato,
  pedeNome,
  quemProcura,
  soCumprimento,
} from "./contato";
import { afirmaDataLivre, DATA_TEXTO_SEGURO, LEMBRETE_DATA } from "./data-livre";
import { deQuem, enganoObvio, enganoTexto } from "./engano";
import { CAMPOS_FICHA, falaDeDistancia, faltandoNaFicha, instrucaoFaltando, linhasFicha, type Ficha } from "./ficha";
import { notifyOwner } from "./notify";
import { avisoDaPromessa, LEMBRETE_AVISO, prometeRetornoDaEquipe } from "./retorno";
import { situacao } from "./situacao";
import { marcarAvisoEquipe, marcasDe } from "./situacao-service";
import { descreverRecados } from "./recados";
import { recadosDaCliente } from "./recados-service";
import { canonicalPhone, formatPhone, phoneVariants } from "./phone";
import { sendText } from "./send";
import { contactLabel, isPaused, type WaContact, type WaMessage } from "./store";

const WA_TOOLS: ToolDef[] = [
  DATE_TOOL,
  {
    name: "registrar_pedido",
    description:
      "Registra (ou atualiza) o pedido desta conversa e calcula o orçamento com os preços atuais. Use quando tiver data livre, nome e serviços. O WhatsApp da pessoa o sistema já sabe. Devolve total, sinal, saldo e o link da proposta.",
    input_schema: { type: "object", properties: ORDER_FIELDS, required: ["nome", "data", "servicos"] },
  },
  {
    name: "registrar_dados_contrato",
    description:
      "Guarda os dados de quem contrata, para o Termo Simplificado. Use quando a pessoa quiser fechar e mandar nome completo, CPF (ou passaporte) e endereço. Devolve o link do termo.",
    input_schema: {
      type: "object",
      properties: {
        nome_completo: { type: "string" },
        documento: { type: "string", description: "CPF (11 dígitos) ou passaporte" },
        endereco: { type: "string", description: "Endereço completo com cidade" },
      },
      required: ["nome_completo", "documento", "endereco"],
    },
  },
  {
    name: "reservar_data",
    description:
      "Segura a data do pedido por algumas horas enquanto a pessoa paga o sinal. Use logo depois de registrar_dados_contrato. Devolve o valor do sinal e as instruções de pagamento.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "registrar_comprovante",
    description:
      "Use quando a pessoa mandar o comprovante de um pagamento (imagem ou PDF). Envia à equipe para conferir e confirmar.",
    input_schema: {
      type: "object",
      properties: {
        valor: { type: "string", description: "Valor que aparece no comprovante, se der para ler" },
        observacao: { type: "string", description: "Algo relevante: nome do pagador, data, se parece ser sinal ou saldo" },
      },
    },
  },
  {
    name: "marcar_engano",
    description:
      "Marca a conversa como mensagem por engano (número errado ou assunto sem relação com casamento, ensaio ou carro). O sistema manda à pessoa a mensagem padrão de número errado (não escreva resposta), a Margot para de responder e não manda lembrete; se a pessoa voltar falando de casamento, a conversa volta sozinha.",
    input_schema: {
      type: "object",
      properties: {
        motivo: { type: "string", description: "Em poucas palavras, ex.: 'perguntou de progressiva'" },
        procura_por: { type: "string", description: "Só se a própria pessoa escreveu quem procura: o nome com 'da' ou 'do', ex.: 'da Fulana'. Sem certeza, deixe vazio." },
      },
      required: ["motivo"],
    },
  },
  {
    name: "encaminhar_para_equipe",
    description:
      "Avisa a equipe, no celular, de algo que você não pode resolver (desconto, local fora da Serra, mudança depois da reserva, reclamação, pedido para falar com uma pessoa, parceria). Valor por distância (tipo \"valor_distancia\"): só avisa com a ficha completa (data, serviço, local exato da cerimônia, onde a noiva se arruma, horário e nome do casal); se faltar algo, a ferramenta devolve o que falta e não avisa ninguém.",
    input_schema: {
      type: "object",
      properties: {
        motivo: { type: "string", description: "O que a pessoa quer, em uma ou duas frases" },
        tipo: {
          type: "string",
          enum: ["valor_distancia", "outro"],
          description: "valor_distancia quando a equipe precisa calcular o valor pelo local (cidade fora da região de valor-base, trajeto longo da noiva, fora da Serra); outro para o resto",
        },
        data: { type: "string", description: "Valor por distância: data do evento (dd/mm/aaaa)" },
        servico: { type: "string", description: "Valor por distância: serviço desejado" },
        cidade: { type: "string", description: "Valor por distância: cidade da cerimônia" },
        local_cerimonia: { type: "string", description: "Valor por distância: nome do lugar ou endereço da cerimônia (não só a cidade)" },
        onde_se_arruma: { type: "string", description: "Valor por distância: onde a noiva se arruma (salão, casa ou hotel, com o nome ou o bairro)" },
        horario: { type: "string", description: "Valor por distância: horário da cerimônia" },
        nome_casal: { type: "string", description: "Valor por distância: nome do casal" },
      },
      required: ["motivo"],
    },
  },
];

/** Respostas automáticas da Margot por conversa por hora (proteção contra abuso e custo). */
const MAX_REPLIES_PER_HOUR = 15;

interface State {
  contact: WaContact;
  /** Nome para os avisos ao Leonardo (cadastro do cliente ou perfil do WhatsApp). */
  label: string;
  orderId: number | null;
  /** Pedido encerrado desta pessoa (evento passado, perdido ou cancelado), só para contexto. */
  previous: string | null;
  settings: Settings;
  media: WaMessage[];
  usage: CallUsage[];
  /** marcar_engano deu certo nesta rodada: a pessoa recebe a mensagem padrão (engano.ts), não o texto do modelo. */
  engano?: boolean;
  /** Quem a pessoa procura, já limpo ("da Fulana"), quando se sabe. */
  procura?: string;
  /** Algum aviso ao dono saiu nesta resposta (pedido novo, reserva, comprovante, encaminhar_para_equipe). */
  avisou?: boolean;
  /** A agenda disse "livre" nesta resposta (verificar_data ou pedido registrado). */
  dataLivre?: boolean;
  /** Quantas mensagens nossas já pediram o nome do casal (contato.ts). */
  nomePedido: number;
}

// ─── Contexto da conversa ────────────────────────────────────

async function describeOrder(orderId: number): Promise<string> {
  const o = await gestor.getOrder(orderId).catch(() => null);
  if (!o) return "";
  const site = gestor.siteUrl();
  const lines = [
    `Pedido desta conversa: #${o.id} · ${o.statusLabel} · ${o.eventDate ? formatDateBR(o.eventDate) : "sem data"}${o.eventTime ? ` às ${o.eventTime}` : ""}${o.venue || o.city ? ` · ${[o.venue, o.city].filter(Boolean).join(", ")}` : ""}`,
  ];
  const q = o.quotes[0];
  if (q) {
    lines.push(
      `Orçamento: ${q.items.map((i) => i.name).join(" + ")} · total ${formatBRL(q.totalCents)} · sinal ${formatBRL(q.depositCents)}${q.discountCents ? ` · desconto ${formatBRL(q.discountCents)} (dado pela equipe)` : ""}`,
    );
  }
  if (o.publicToken && site) lines.push(`Link da proposta: ${site}/p/${o.publicToken}`);
  const contract = o.client.legalName && o.client.document && o.client.address;
  lines.push(contract ? `Dados do contrato: completos.${o.publicToken && site ? ` Termo: ${site}/t/${o.publicToken}` : ""}` : "Dados do contrato: ainda não recebidos.");
  if (o.reserva) {
    lines.push(
      o.reserva.kind === "confirmada"
        ? "Reserva: confirmada (sinal pago)."
        : `Reserva: provisória até ${new Date(o.reserva.expiresAt!).toLocaleString("pt-BR", { timeZone: TIMEZONE, dateStyle: "short", timeStyle: "short" })}, esperando o sinal.`,
    );
  }
  for (const p of o.payments.filter((x) => x.status !== "cancelado")) {
    lines.push(
      `${p.kind === "sinal" ? "Sinal" : p.kind === "saldo" ? "Saldo" : "Pagamento"}: ${formatBRL(p.amountCents)} · ${p.status === "recebido" ? "recebido" : `a receber${p.dueDate ? ` até ${formatDateBR(p.dueDate)}` : ""}`}`,
    );
  }
  return lines.join("\n");
}

async function conversationContext(s: State, momento: string, avisos: string[]): Promise<string> {
  const lines = [
    `Nome no perfil do WhatsApp: ${s.contact.name || "(sem nome)"} (pode ser apelido; pergunte o nome do casal uma vez antes de registrar).`,
    momento,
    ...avisos,
  ];
  if (!s.orderId) lines.push(avisoNomePedido(s.nomePedido, s.contact.name));
  if (s.orderId) lines.push(await describeOrder(s.orderId));
  if (s.previous) lines.push(s.previous);
  return lines.filter(Boolean).join("\n");
}

// ─── Ferramentas ─────────────────────────────────────────────

async function linkContact(s: State, orderId: number) {
  s.orderId = orderId;
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { clientId: true } });
  s.contact = await prisma.waContact.update({
    where: { id: s.contact.id },
    data: { orderId, clientId: order?.clientId ?? s.contact.clientId },
  });
  s.label = await contactLabel(s.contact);
}

const who = (s: State) => s.label;

const adminLink = (path: string) => `${gestor.siteUrl()}/admin/${path}`;

async function runTool(name: string, input: any, s: State): Promise<unknown> {
  try {
    if (name === "verificar_data") {
      const r = await checkDate(input?.data);
      if (r.status === "livre") s.dataLivre = true;
      return r;
    }

    if (name === "registrar_pedido") {
      if (s.orderId) {
        const current = await prisma.order.findUnique({ where: { id: s.orderId }, select: { status: true } });
        if (current && (current.status === "reservado" || current.status === "confirmado")) {
          return { erro: "Este pedido já está com a data reservada. Mudanças agora são com a nossa equipe: use encaminhar_para_equipe." };
        }
      }
      const r = await registerOrder({
        input,
        phone: canonicalPhone(s.contact.waId),
        phoneVariants: phoneVariants(s.contact.waId),
        currentOrderId: s.orderId,
        channelNote: "Pedido feito pelo WhatsApp com a Margot.",
        recentDays: 45,
        defaultSource: "outro",
      });
      if ("erro" in r) return r;
      s.dataLivre = true;
      await linkContact(s, r.orderId);
      const token = await ensurePublicToken(r.orderId);
      const site = gestor.siteUrl();
      if (r.created) {
        const o = r.order;
        // Recado do Leonardo sobre esta cliente ("dá 5% de desconto"): vai no aviso; nada é aplicado sozinho.
        const recados = await recadosDaCliente(o.client.name);
        const recadoTxt = recados.length
          ? `\n\n📝 Seu recado sobre ela:\n${descreverRecados(recados)}\nMe diga "aplica o recado do pedido #${r.orderId}" que eu preparo no botão.`
          : "";
        const body = `🆕 Novo pedido pela Margot no WhatsApp\n${o.client.name} · ${r.resultado.data}${o.city ? ` · ${o.city}` : ""}\n${r.resultado.servicos.join(" + ")}\nTotal ${r.resultado.total}. Proposta enviada.${recadoTxt}`;
        await notifyOwner({
          text: body,
          summary: `novo pedido de ${o.client.name} para ${r.resultado.data}, total ${r.resultado.total}${recados.length ? " (tem recado seu sobre ela)" : ""}`,
          build: () => linkButtonMessage(body, "Abrir pedido", adminLink(`pedidos/${r.orderId}`)),
        });
        s.avisou = true;
      }
      return {
        ...r.resultado,
        link_proposta: site ? `${site}/p/${token}` : null,
        proximo_passo: "Envie o link da proposta. Para garantir a data: dados do contrato e o sinal via Pix.",
      };
    }

    if (name === "registrar_dados_contrato") {
      if (!s.orderId) return { erro: "Registre o pedido primeiro (registrar_pedido)." };
      const legalName = String(input?.nome_completo ?? "").trim();
      const doc = String(input?.documento ?? "").trim();
      const address = String(input?.endereco ?? "").trim();
      if (legalName.split(/\s+/).length < 2) return { erro: "Peça o nome completo (nome e sobrenome)." };
      const digits = doc.replace(/\D/g, "");
      if (digits.length === 11 && !isValidCpf(digits)) return { erro: "Esse CPF não parece válido. Peça para a pessoa conferir." };
      if (doc.length < 5) return { erro: "Peça o CPF (ou passaporte, se for estrangeiro)." };
      if (address.length < 10) return { erro: "Peça o endereço completo, com cidade." };
      const formatted = formatCpf(doc);
      await gestor.updateOrder(s.orderId, { client: { legalName, document: formatted, address } }, "margot");
      const token = await ensurePublicToken(s.orderId);
      return { ok: true, link_termo: `${gestor.siteUrl()}/t/${token}`, proximo_passo: "Agora use reservar_data." };
    }

    if (name === "reservar_data") {
      if (!s.orderId) return { erro: "Registre o pedido primeiro (registrar_pedido)." };
      const before = await gestor.getOrder(s.orderId);
      if (!before.client.legalName || !before.client.document || !before.client.address) {
        return { erro: "Faltam os dados do contrato (registrar_dados_contrato)." };
      }
      if (!before.quotes.length) return { erro: "O pedido ainda não tem orçamento (registrar_pedido)." };
      const order = before.status === "reservado" || before.status === "confirmado" ? before : await gestor.reserveOrder(s.orderId, "margot");
      const token = await ensurePublicToken(s.orderId);
      const sinal = order.payments.find((p) => p.kind === "sinal" && p.status !== "cancelado");
      const amount = sinal?.amountCents ?? order.quotes[0].depositCents;
      const until = order.reserva?.expiresAt
        ? new Date(order.reserva.expiresAt).toLocaleString("pt-BR", { timeZone: TIMEZONE, dateStyle: "short", timeStyle: "short" })
        : null;
      const pix = s.settings.pixKey.trim();
      const termo = `${gestor.siteUrl()}/t/${token}`;
      if (before.status !== "reservado" && before.status !== "confirmado") {
        const body = `📅 ${order.client.name} quer fechar ${order.eventDate ? formatDateBR(order.eventDate) : ""} (pedido #${order.id}).\nData segura${until ? ` até ${until}` : ""} esperando o sinal de ${formatBRL(amount)}.${pix ? "" : "\n⚠️ Sua chave Pix não está em Regras: mande a chave para a cliente."}`;
        await notifyOwner({
          text: body,
          summary: `${order.client.name} quer fechar o pedido ${order.id}; sinal de ${formatBRL(amount)}`,
          build: () => linkButtonMessage(body, "Abrir pedido", adminLink(`pedidos/${order.id}`)),
        });
        s.avisou = true;
      }
      if (sinal?.status === "recebido") return { ja_confirmado: true, mensagem: "O sinal já foi recebido; a data está garantida." };
      return {
        reserva: "provisória",
        valida_ate: until,
        sinal: formatBRL(amount),
        link_termo: termo,
        instrucao_pagamento: pix
          ? `Pix de ${formatBRL(amount)} para a chave ${pix}${s.settings.contractorName ? ` (${s.settings.contractorName})` : ""}. Depois é só mandar o comprovante por aqui.`
          : "Nossa equipe envia a chave Pix por aqui em seguida.",
      };
    }

    if (name === "registrar_comprovante") {
      // O arquivo desta leva de mensagens ou, se a pessoa falar de um que mandou antes, o último das últimas 24h.
      const file =
        s.media[s.media.length - 1] ??
        (await prisma.waMessage.findFirst({
          where: {
            contactId: s.contact.id,
            direction: "in",
            type: { in: ["image", "document"] },
            mediaId: { not: "" },
            createdAt: { gte: new Date(Date.now() - 86_400_000) },
          },
          orderBy: { id: "desc" },
        }));
      if (!file) return { erro: "Não encontrei o arquivo do comprovante. Peça para a pessoa mandar a imagem ou o PDF por aqui." };
      const valor = String(input?.valor ?? "").trim().slice(0, 40);
      const obs = String(input?.observacao ?? "").trim().slice(0, 300);
      await appendOrderNote(s.orderId, `[Comprovante recebido pelo WhatsApp] ${valor}${obs ? ` · ${obs}` : ""}`);

      // Cópia do arquivo para mostrar ao Leonardo junto dos botões.
      let header: Header | undefined;
      let copy: { id: string; mime: string } | undefined;
      try {
        const { data, mime } = await downloadMedia(file.mediaId);
        const plain = mime.split(";")[0];
        const copyId = await uploadMedia(data, plain, file.fileName || (plain.includes("pdf") ? "comprovante.pdf" : "comprovante.jpg"));
        copy = { id: copyId, mime: plain };
        header = file.type === "image" ? { type: "image", image: { id: copyId } } : { type: "document", document: { id: copyId, filename: file.fileName || "comprovante.pdf" } };
      } catch (e) {
        console.error("[whatsapp] cópia do comprovante", e);
      }

      if (!s.orderId) {
        const body = `📎 ${who(s)} mandou um comprovante${valor ? ` de ${valor}` : ""}, mas ainda não tem pedido registrado.${obs ? `\n${obs}` : ""}`;
        await notifyOwner({
          text: body,
          summary: `${who(s)} mandou um comprovante${valor ? ` de ${valor}` : ""} sem pedido registrado`,
          build: () => linkButtonMessage(body, "Abrir conversa", adminLink(`conversas/${s.contact.id}`)),
        });
        s.avisou = true;
        return { ok: true, instrucao: "Agradeça e diga que nossa equipe confere e retorna em seguida." };
      }

      const o = await gestor.getOrder(s.orderId);
      const sinal = o.payments.find((p) => p.kind === "sinal" && p.status !== "cancelado");
      const saldo = o.payments.find((p) => p.kind === "saldo" && p.status !== "cancelado");
      const kind: "sinal" | "saldo" = sinal?.status === "recebido" && saldo && saldo.status !== "recebido" ? "saldo" : "sinal";
      const expected = kind === "saldo" ? saldo!.amountCents : (sinal?.amountCents ?? o.quotes[0]?.depositCents ?? 0);
      const body = [
        `📎 Comprovante de ${o.client.name} (pedido #${o.id}${o.eventDate ? ` · ${formatDateBR(o.eventDate)}` : ""})`,
        `${kind === "sinal" ? "Sinal" : "Saldo"} esperado: ${formatBRL(expected)}${valor ? ` · no comprovante: ${valor}` : ""}`,
        obs,
        `Confira no banco antes de confirmar. Ao confirmar, eu marco como recebido${kind === "sinal" ? ", garanto a data" : ""} e aviso ${o.client.name.split(/\s|&/)[0]}.`,
      ]
        .filter(Boolean)
        .join("\n");
      await proposeAction(
        { tipo: "pagamento", pedido: o.id, pagamento: kind },
        body,
        `${o.client.name} mandou o comprovante do ${kind} (pedido ${o.id}), confira e confirme`,
        header,
        copy,
      );
      s.avisou = true;
      return { ok: true, instrucao: "Agradeça e diga que nossa equipe confere e confirma a reserva em seguida." };
    }

    if (name === "marcar_engano") {
      if (s.orderId) return { erro: "Esta conversa tem pedido: não é engano. Responda normalmente." };
      await prisma.waContact.update({ where: { id: s.contact.id }, data: { ignoredAt: new Date(), ignoredReason: "engano", unread: 0 } });
      s.engano = true;
      s.procura = deQuem(String(input?.procura_por ?? ""), s.settings.contractorName);
      return { ok: true, instrucao: "Conversa encerrada. O sistema já envia a mensagem padrão de número errado; não escreva nada." };
    }

    if (name === "encaminhar_para_equipe") {
      let motivo = String(input?.motivo ?? "").slice(0, 500);
      let orcamento: { ficha: Ficha; linhas: string; obs: string } | null = null;
      // Valor por distância: o dono só é chamado com a ficha completa (pendência de 30/11/2026, ficha.ts).
      if (input?.tipo === "valor_distancia" || (input?.tipo !== "outro" && falaDeDistancia(motivo))) {
        const ficha: Ficha = {};
        for (const { campo } of CAMPOS_FICHA) ficha[campo] = typeof input?.[campo] === "string" ? input[campo] : "";
        ficha.cidade = typeof input?.cidade === "string" ? input.cidade : "";
        // Já pedimos o nome e ele não veio: o orçamento segue com o nome do perfil, em vez de insistir (12/2026).
        if (s.nomePedido > 0 && faltandoNaFicha(ficha).some((f) => f.campo === "nome_casal")) {
          ficha.nome_casal = `${s.contact.name || "Cliente do WhatsApp"} (nome do casal a confirmar)`;
        }
        const faltam = faltandoNaFicha(ficha);
        if (faltam.length) return { ok: false, aviso_enviado: false, instrucao: instrucaoFaltando(faltam) };
        orcamento = { ficha, linhas: linhasFicha(ficha), obs: motivo };
        motivo = `${motivo}\n${orcamento.linhas}`.slice(0, 1200);
      }
      await appendOrderNote(s.orderId, `[Margot pediu sua ajuda] ${motivo}`);
      // Assunto novo avisa sempre; o mesmo assunto repetido em 10 minutos, não (já está avisado).
      const chave = `${AVISO_PREFIX}${s.contact.id}`;
      const salvo = await prisma.setting.findUnique({ where: { key: chave } });
      if (deveAvisar(lerUltimoAviso(salvo?.value), Date.now(), motivo)) {
        const quem = `${who(s)} (${formatPhone(s.contact.waId)}${s.orderId ? ` · pedido #${s.orderId}` : ""})`;
        const primeiro = who(s).split(/\s|&/)[0];
        // Orçamento: a ficha inteira e o jeito mais curto de responder (o valor, que a secretária transforma em proposta).
        const body = orcamento
          ? [
              `💰 Orçamento para calcular: ${quem}`,
              orcamento.linhas,
              orcamento.obs ? `📝 ${orcamento.obs}` : "",
              `👉 Me responda com o valor (ex.: “${primeiro}: R$ X”) que eu preparo a mensagem com a proposta para você confirmar.`,
            ]
              .filter(Boolean)
              .join("\n")
          : `🙋 ${quem} precisa de você:\n${motivo}`;
        const resumo = orcamento
          ? `${who(s)} espera o valor do orçamento: ${[orcamento.ficha.data, orcamento.ficha.servico, orcamento.ficha.local_cerimonia].filter(Boolean).join(", ")}`
          : `${who(s)} precisa de você: ${motivo}`;
        await notifyOwner({
          text: body,
          summary: resumo,
          build: () => linkButtonMessage(body, "Abrir conversa", adminLink(`conversas/${s.contact.id}`)),
        });
        await prisma.waContact.update({ where: { id: s.contact.id }, data: { notifiedAt: new Date() } });
        await marcarAvisoEquipe(s.contact.id, motivo);
      }
      s.avisou = true;
      return {
        ok: true,
        instrucao: orcamento
          ? "Diga que recebeu tudo e que a nossa equipe confere o trajeto e envia a proposta com o valor exato por aqui mesmo. Não repita o \"a partir de\". Se ainda não mandou o site nesta conversa, sugira-o para ela ver as fotos e como tudo funciona enquanto isso."
          : "Diga que nossa equipe já foi avisada e responde por aqui mesmo assim que puder.",
      };
    }

    return { erro: `Ferramenta desconhecida: ${name}` };
  } catch (e) {
    if (e instanceof RuleError && e.code === "data_ocupada") {
      return { erro: "Essa data acabou de ficar indisponível. Diga isso com gentileza e use encaminhar_para_equipe." };
    }
    return toolError(e, name);
  }
}

// ─── Atendimento ─────────────────────────────────────────────

/** Avisa o Leonardo (no máximo a cada 10 minutos por conversa) que chegou mensagem e a Margot não vai responder. */
async function forwardToOwner(contact: WaContact, pending: WaMessage[], reason: string) {
  if (contact.notifiedAt && Date.now() - contact.notifiedAt.getTime() < 10 * 60_000) return;
  const preview = truncate(
    pending.map((m) => (m.type === "unsupported" ? "[mensagem que o WhatsApp não entrega]" : m.text || `[${m.type}]`)).join(" / "),
    300,
  );
  const name = await contactLabel(contact);
  const body = `💬 ${name}: ${preview}\n(${reason})`;
  await notifyOwner({
    text: body,
    summary: `mensagem de ${name}: ${preview}`,
    build: () => linkButtonMessage(body, "Responder", adminLink(`conversas/${contact.id}`)),
  });
  await prisma.waContact.update({ where: { id: contact.id }, data: { notifiedAt: new Date() } });
}

/** Resposta automática simples (modelo terminou sem texto): no máximo uma a cada 12h por conversa. */
async function fallbackReply(contact: WaContact) {
  const recent = await prisma.waMessage.findFirst({
    where: { contactId: contact.id, kind: "resposta_automatica", createdAt: { gte: new Date(Date.now() - 12 * 3_600_000) } },
  });
  if (recent) return;
  await sendText(
    contact,
    "Olá! Recebemos sua mensagem. Nossa equipe responde por aqui assim que possível. 💍",
    { author: "sistema", kind: "resposta_automatica" },
  );
}

const SEM_IA_CHAVE = "margotSemIA";

/** Avisa o dono que a Margot está sem IA e por quê: uma vez por motivo, e de novo a cada 3h enquanto durar. */
async function avisarSemIA(motivo: string) {
  const salvo = await prisma.setting.findUnique({ where: { key: SEM_IA_CHAVE } }).catch(() => null);
  let ultimo: { at: number; motivo: string } | null = null;
  try {
    ultimo = salvo?.value ? JSON.parse(salvo.value) : null;
  } catch {
    ultimo = null;
  }
  if (!deveAvisarSemIA(ultimo, Date.now(), motivo)) return;
  const valor = JSON.stringify({ at: Date.now(), motivo });
  await prisma.setting.upsert({ where: { key: SEM_IA_CHAVE }, create: { key: SEM_IA_CHAVE, value: valor }, update: { value: valor } });
  const reserva = process.env["MARGOT_FALLBACK_API_KEY"] || process.env["VOICE_FALLBACK_API_KEY"];
  const body = `⚠️ A Margot está sem IA: ${motivo}.
${reserva ? "Enquanto isso, a reserva (Groq) acolhe os clientes e diz que nossa equipe responde em breve, sem falar de valores nem datas." : "Sem reserva configurada: os clientes recebem uma mensagem fixa dizendo que nossa equipe responde em breve."}
Cada conversa nova também chega para você.`;
  await notifyOwner({ text: body, summary: `a Margot está sem IA: ${motivo}` });
}

/**
 * A API do Claude falhou (ou está sem chave ou no limite do mês): a reserva acolhe a pessoa, o dono sabe o motivo
 * e recebe a conversa. A pessoa recebe no máximo uma resposta da reserva a cada 30 min por conversa.
 */
async function semIA(contact: WaContact, pending: WaMessage[], erro: string) {
  const motivo = motivoFalhaIA(erro);
  console.error(`[whatsapp] Margot sem IA: ${motivo}`);
  const recente = await prisma.waMessage.findFirst({
    where: { contactId: contact.id, kind: "reserva", createdAt: { gte: new Date(Date.now() - 30 * 60_000) } },
    select: { id: true },
  });
  if (!recente) {
    const jaConversaram = await prisma.waMessage.count({
      where: { contactId: contact.id, direction: "out", status: { not: "falhou" }, author: { in: ["margot", "leonardo"] } },
    });
    const fala = pending.map((m) => m.text || "").filter(Boolean).join("\n");
    const resposta = await responderPelaReserva(fala, jaConversaram === 0);
    const texto = resposta && respostaReservaSegura(resposta) ? toWhatsApp(resposta) : RESERVA_TEXTO_FIXO;
    await sendText(contact, texto, { author: "sistema", kind: "reserva" });
  }
  await avisarSemIA(motivo).catch((e) => console.error("[whatsapp] aviso sem IA", e));
  await forwardToOwner(contact, pending, `a Margot está sem IA (${motivo}); a reserva acolheu a pessoa`);
}

/**
 * A pessoa mandou algo que o WhatsApp não entrega por aqui (enquete, "ver uma vez", chamada). Sem isso ela ficava
 * sem resposta e sem saber: pede, com educação, que reenvie, e avisa o dono. No máximo uma vez a cada 12h por conversa.
 */
async function replyUnsupported(contact: WaContact, pending: WaMessage[]): Promise<void> {
  const recent = await prisma.waMessage.findFirst({
    where: { contactId: contact.id, kind: "sem_suporte", createdAt: { gte: new Date(Date.now() - 12 * 3_600_000) } },
    select: { id: true },
  });
  if (recent) return;
  await sendText(
    contact,
    "Olá! Recebemos a sua mensagem, mas este tipo de conteúdo (como enquete, “ver uma vez” ou chamada) não chega até nós pelo WhatsApp. Poderia nos enviar em texto, áudio, foto ou PDF? Agradecemos a compreensão.",
    { author: "sistema", kind: "sem_suporte" },
  );
  await forwardToOwner(contact, pending, "pedi que reenviasse em texto, áudio, foto ou PDF");
}

/** Um aviso recente (até 2 h) ainda cobre a promessa de retorno: a equipe já sabe desta conversa. */
const AVISO_COBRE_MS = 2 * 3_600_000;

/** A equipe já sabe desta conversa? Aviso nesta resposta, ou um aviso recente que o dono ainda não respondeu. */
async function equipeCoberta(s: State): Promise<boolean> {
  if (s.avisou) return true;
  const m = await marcasDe(s.contact.id);
  const sit = situacao({ last: null, lastInboundAt: null, aviso: m.aviso, ultimaDoDonoAt: m.ultimaDoDonoAt, dispensadaAt: m.dispensadaAt }, new Date());
  return sit.equipeDeve && sit.equipeDesde !== null && Date.now() - sit.equipeDesde.getTime() < AVISO_COBRE_MS;
}

/** A Margot prometeu o retorno e não avisou nem depois do lembrete: o código avisa o dono (melhor um aviso a mais). */
async function avisarPromessa(s: State, pending: WaMessage[], resposta: string) {
  const fala = pending.map((m) => m.text || "").filter(Boolean).join("\n");
  const a = avisoDaPromessa({ nome: who(s), telefone: formatPhone(s.contact.waId), pedido: s.orderId, falaDaPessoa: fala, resposta });
  console.warn(`[whatsapp] promessa sem aviso ao contato ${s.contact.id}: o código avisou o dono`);
  await notifyOwner({
    text: a.text,
    summary: a.summary,
    build: () => linkButtonMessage(a.text, "Abrir conversa", adminLink(`conversas/${s.contact.id}`)),
  });
  await prisma.waContact.update({ where: { id: s.contact.id }, data: { notifiedAt: new Date() } });
  await marcarAvisoEquipe(s.contact.id, a.motivo);
  s.avisou = true;
}

export async function respondToClient(contact: WaContact, pending: WaMessage[]): Promise<void> {
  const settings = await gestor.getSettings();
  const meaningful = pending.filter((m) => !["reaction", "sticker"].includes(m.type));
  if (!meaningful.length) return; // só figurinha ou reação: não precisa responder

  if (isPaused(contact)) {
    await forwardToOwner(contact, meaningful, "você assumiu esta conversa; a Margot está pausada nela");
    return;
  }
  if (!settings.margotWhatsapp) {
    await forwardToOwner(contact, meaningful, "a Margot está desligada no WhatsApp, em Regras");
    return;
  }
  if (!process.env["ANTHROPIC_API_KEY"]) {
    await semIA(contact, meaningful, "sem chave");
    return;
  }
  if (await overMonthlyLimit(settings.margotLimitUsd)) {
    await semIA(contact, meaningful, "limite do mês");
    return;
  }
  const lastHour = await prisma.waMessage.count({
    where: { contactId: contact.id, direction: "out", author: "margot", createdAt: { gte: new Date(Date.now() - 3_600_000) } },
  });
  if (lastHour >= MAX_REPLIES_PER_HOUR) {
    await prisma.waContact.update({ where: { id: contact.id }, data: { pausedUntil: new Date(Date.now() + 12 * 3_600_000) } });
    await forwardToOwner(contact, meaningful, "muitas mensagens em pouco tempo: pausei a Margot nesta conversa por 12h");
    return;
  }

  // Só mensagem que o WhatsApp não entrega: pede o reenvio (a IA não tem o que ler).
  const sem = meaningful.filter((m) => m.type === "unsupported");
  if (sem.length && sem.length === meaningful.length) {
    // Número que nunca mandou nada legível (chamada, enquete de empresa, spam): não responde nem avisa o dono.
    // Número novo já chega ignorado pela triagem (triage.ts); aqui ficam os que chegaram antes dessa regra.
    // Fica em Conversas → Ignoradas e volta sozinho quando a pessoa mandar texto, áudio, foto ou documento.
    const legiveis = await prisma.waMessage.count({ where: { contactId: contact.id, direction: "in", NOT: { type: "unsupported" } } });
    if (!legiveis && !contact.clientId) {
      await prisma.waContact.update({ where: { id: contact.id }, data: { ignoredAt: new Date(), ignoredReason: "nao_entregue", unread: 0 } });
      return;
    }
  }
  if (sem.length) {
    await replyUnsupported(contact, sem);
    if (sem.length === meaningful.length) return;
  }

  const rows = await prisma.waMessage.findMany({
    where: { contactId: contact.id },
    orderBy: { id: "desc" },
    take: 60,
  });
  rows.reverse();
  const firstContact = !rows.some((r) => r.direction === "out" && r.status !== "falhou" && (r.author === "margot" || r.author === "leonardo"));
  // Mídia sem texto entra como "[tipo]": assim uma foto sozinha não passa por cumprimento.
  const recebidas = rows.filter((r) => r.direction === "in" && !["reaction", "sticker", "unsupported"].includes(r.type));
  const fala = (r: (typeof rows)[number]) => r.text?.trim() || `[${r.type}]`;
  const agora = new Set(pending.map((m) => m.id));
  const inbound = recebidas.map(fala);
  const soCumprimentoAntes = soCumprimento(recebidas.filter((r) => !agora.has(r.id)).map(fala));
  const soCumprimentoAgora = soCumprimento(firstContact ? inbound : recebidas.filter((r) => agora.has(r.id)).map(fala));
  // Engano óbvio no começo da conversa (assunto de salão, ou alguém chamando por um nome de Regras, e nada do nosso
  // serviço): mensagem padrão sem chamar a IA (engano.ts, contato.ts). A conversa sai da conta de leads do resumo.
  const comeco = (firstContact || soCumprimentoAntes) && !contact.orderId && !contact.clientId;
  const veioDeAnuncio = Boolean(contact.adSourceId || contact.adClickId || contact.adAt);
  const procurado = veioDeAnuncio ? null : quemProcura(inbound, listaDeNomes(settings.nomesAntigos));
  if (comeco && (enganoObvio(inbound) || procurado)) {
    await prisma.waContact.update({ where: { id: contact.id }, data: { ignoredAt: new Date(), ignoredReason: "engano", unread: 0 } });
    await sendText(contact, enganoTexto(deQuem(procurado ?? "", settings.contractorName)), { author: "margot", kind: "engano" });
    return;
  }
  // Pedido já encerrado (evento passado, perdido, cancelado) não é "o pedido desta conversa":
  // se a pessoa voltar para um novo evento, a Margot registra um pedido novo.
  let orderId = contact.orderId;
  let previous: string | null = null;
  if (orderId) {
    const o = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true, eventDate: true } });
    if (!o || ["realizado", "perdido", "cancelado"].includes(o.status)) {
      if (o) {
        previous = `Pedido anterior desta pessoa: #${orderId} (${STATUS_LABELS[o.status as OrderStatus] ?? o.status}${o.eventDate ? `, ${formatDateBR(o.eventDate.toISOString().slice(0, 10))}` : ""}). Para um novo evento, registre um pedido novo.`;
      }
      orderId = null;
    }
  }
  const s: State = {
    contact,
    label: await contactLabel(contact),
    orderId,
    previous,
    settings,
    media: pending.filter((m) => (m.type === "image" || m.type === "document") && m.mediaId),
    usage: [],
    nomePedido: rows.filter((r) => r.direction === "out" && r.author === "margot" && r.status !== "falhou" && pedeNome(r.text ?? "")).length,
  };
  // O assunto é o nosso? Quem decide é a conversa, não o nome (contato.ts).
  const assuntoClaro = veioDeAnuncio || Boolean(orderId || previous || contact.clientId) || falaDoNosso(inbound);
  const avisos: string[] = [];
  if (veioDeAnuncio) avisos.push('Origem: a pessoa chegou por um anúncio. Use origem "instagram" e não pergunte como ela conheceu a empresa.');
  const novas = recebidas.filter((r) => agora.has(r.id));
  if (!assuntoClaro && (falaDeDocumento(novas.map(fala)) || novas.some((r) => r.type === "document"))) avisos.push(AVISO_DOCUMENTO);
  const services = await gestor.listServices({ activeOnly: true });
  const now = new Date();
  const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: TIMEZONE }).format(now);
  const prompt = buildSystemPrompt({
    channel: "whatsapp",
    today: todayISO(now),
    weekday,
    services,
    settings,
    orderId: s.orderId,
    conversation: await conversationContext(s, momentoDoContato({ firstContact, soCumprimentoAgora, soCumprimentoAntes, assuntoClaro }), avisos),
  });

  const turns = buildHistory(rows);
  const messages: { role: string; content: unknown }[] = turns.map((t) => ({ role: t.role, content: t.content }));
  if (!messages.length || messages[messages.length - 1].role !== "user") return;
  attachMedia(messages, await mediaBlocks(visibleMedia(pending)));

  try {
    const system = systemBlocks(prompt.fixed, prompt.variable);
    const run = (msgs: { role: string; content: unknown }[]) =>
      runAgent({
        system,
        tools: WA_TOOLS,
        messages: msgs,
        runTool: (name, input) => runTool(name, input, s),
        usage: s.usage,
        stop: () => s.engano === true,
      });
    const result = await run(messages);
    if (s.engano) {
      // Número errado: texto padrão aprovado pelo dono, sem aviso a ele (engano.ts).
      await sendText(s.contact, enganoTexto(s.procura), { author: "margot", kind: "engano" });
      return;
    }
    let text = result.exhausted
      ? "Vou pedir para nossa equipe continuar com você por aqui, tudo bem? Ela já foi avisada."
      : toWhatsApp(result.text);
    if (result.exhausted) {
      await forwardToOwner(s.contact, meaningful, "a Margot se enrolou nesta conversa");
      await marcarAvisoEquipe(s.contact.id, "a Margot se enrolou nesta conversa e prometeu o retorno da equipe");
    }

    // Retorno da equipe só com aviso (caso de 01/12/2026: "a nossa equipe confirma e responde por aqui", sem aviso).
    // A Margot corrige uma vez; se mesmo assim a promessa ficar sem aviso, o próprio código avisa o dono.
    if (!result.exhausted && text && prometeRetornoDaEquipe(text) && !(await equipeCoberta(s))) {
      console.warn(`[whatsapp] promessa de retorno sem aviso ao contato ${s.contact.id}: pedindo à Margot que corrija`);
      const retry = await run([...messages, { role: "assistant", content: result.text }, { role: "user", content: LEMBRETE_AVISO }]);
      if (s.engano) {
        await sendText(s.contact, enganoTexto(s.procura), { author: "margot", kind: "engano" });
        return;
      }
      const corrigido = retry.exhausted ? "" : toWhatsApp(retry.text);
      if (corrigido) text = corrigido;
      if (prometeRetornoDaEquipe(text) && !(await equipeCoberta(s))) await avisarPromessa(s, meaningful, text);
    }

    // Data só é "livre" depois de conferida (data-livre.ts): a Margot confere e reescreve uma vez; se insistir sem a
    // agenda confirmar, vai o texto seguro e o dono é avisado.
    if (!result.exhausted && text && !s.dataLivre && afirmaDataLivre(text)) {
      console.warn(`[whatsapp] data dada como livre sem conferir ao contato ${s.contact.id}: pedindo à Margot que confira`);
      const retry = await run([...messages, { role: "assistant", content: text }, { role: "user", content: LEMBRETE_DATA }]);
      if (s.engano) {
        await sendText(s.contact, enganoTexto(s.procura), { author: "margot", kind: "engano" });
        return;
      }
      const corrigido = retry.exhausted ? "" : toWhatsApp(retry.text);
      text = corrigido && (s.dataLivre || !afirmaDataLivre(corrigido)) ? corrigido : DATA_TEXTO_SEGURO;
      if (prometeRetornoDaEquipe(text) && !(await equipeCoberta(s))) await avisarPromessa(s, meaningful, text);
    }

    // Voz da marca conferida antes de enviar (voz.ts): com palavra proibida ("sonhou", "inesquecível"), a Margot
    // reescreve uma vez, sem ferramentas. Se a reescrita falhar ou insistir, vai o texto original (nunca o silêncio).
    if (text && feriVoz(text)) {
      console.warn(`[whatsapp] palavra fora da voz da marca ao contato ${s.contact.id}: pedindo reescrita`);
      const novo = toWhatsApp(await reescrever({ system, tools: WA_TOOLS, usage: s.usage }, messages, text, pedidoDeVoz(text)));
      if (novo && !feriVoz(novo)) text = novo;
    }

    if (text) await sendText(s.contact, text, { author: "margot" });
    else {
      // O modelo terminou sem escrever nada: a pessoa não pode ficar sem retorno e o dono precisa saber.
      console.warn(`[whatsapp] resposta vazia ao contato ${s.contact.id}: ${result.vazio ?? "sem motivo"}`);
      await fallbackReply(s.contact);
      const motivo = result.vazio ? `: ${truncate(result.vazio, 200)}` : "";
      await forwardToOwner(s.contact, meaningful, `a Margot não escreveu resposta desta vez${motivo}`);
    }
  } catch (e) {
    console.error("[whatsapp] Margot", e);
    // Erro da API (chave recusada, sem crédito, fora do ar): a reserva acolhe e o dono sabe o motivo.
    await semIA(s.contact, meaningful, (e as Error).message ?? String(e));
  } finally {
    await recordUsage(s.usage, "whatsapp", contact.waId).catch((e) => console.error("[whatsapp] uso", e));
  }
}
