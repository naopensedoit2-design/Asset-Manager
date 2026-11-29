import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { isValidSignature, signBody } from "./signature.ts";
import { canonicalPhone, formatPhone, phoneVariants, samePhone, waMeLink } from "./phone.ts";
import { parseWebhook } from "./parse.ts";
import { buttonTitle, isAffirmative, isNegative, isTrivial, oneLine, ownerReplyText, splitText, toWhatsApp } from "./format.ts";
import { buildHistory, describe } from "./history.ts";
import { accountModeText, canSendText, EXTRA_ERROR_TEXT, nameStatusText, parseHealth } from "./health.ts";

// ─── Assinatura ──────────────────────────────────────────────

test("assinatura da Meta: aceita só o corpo exato com o segredo certo", () => {
  const body = '{"object":"whatsapp_business_account","entry":[{"id":"1","changes":[]}],"t":"Ol\\u00e1"}';
  const header = `sha256=${createHmac("sha256", "segredo").update(body).digest("hex")}`;
  assert.equal(signBody(body, "segredo"), header);
  assert.equal(isValidSignature(body, header, "segredo"), true);
  assert.equal(isValidSignature(Buffer.from(body), header.toUpperCase().replace("SHA256", "sha256"), "segredo"), true);
  assert.equal(isValidSignature(body + " ", header, "segredo"), false);
  assert.equal(isValidSignature(body, header, "outro"), false);
  assert.equal(isValidSignature(body, null, "segredo"), false);
  assert.equal(isValidSignature(body, header, ""), false);
  assert.equal(isValidSignature(body, "sha256=abc", "segredo"), false);
});

// ─── Telefones ───────────────────────────────────────────────

test("números brasileiros com e sem o nono dígito são a mesma pessoa", () => {
  assert.deepEqual(phoneVariants("+55 (51) 98888-7777").sort(), ["5551988887777", "555188887777"].sort());
  assert.deepEqual(phoneVariants("555188887777").sort(), ["5551988887777", "555188887777"].sort());
  assert.deepEqual(phoneVariants("51988887777").sort(), ["5551988887777", "555188887777"].sort());
  // Fixo (começa com 3) não ganha o 9
  assert.deepEqual(phoneVariants("555433334444"), ["555433334444"]);
  // Estrangeiro fica como está
  assert.deepEqual(phoneVariants("+1 650 555 1234"), ["16505551234"]);
  assert.equal(samePhone("555188887777", "(51) 98888-7777"), true);
  assert.equal(samePhone("5551988887777", "5551977776666"), false);
  assert.equal(samePhone("", "5551988887777"), false);
  assert.equal(canonicalPhone("555188887777"), "5551988887777");
  assert.equal(canonicalPhone("5551977776666"), "5551977776666");
  assert.equal(formatPhone("5551977776666"), "+55 (51) 97777-6666");
  assert.equal(formatPhone("555433334444"), "+55 (54) 3333-4444");
});

// ─── Webhook ─────────────────────────────────────────────────

function payload(messages: unknown[], extra: Record<string, unknown> = {}) {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "WABA",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: { display_phone_number: "5551977776666", phone_number_id: "PNID" },
              contacts: [{ profile: { name: "Ana" }, wa_id: "555481112222" }],
              messages,
              ...extra,
            },
          },
        ],
      },
    ],
  };
}

test("webhook: texto, áudio, imagem, documento, botão, localização e reação", () => {
  const base = { from: "555481112222", timestamp: "1760000000" };
  const parsed = parseWebhook(
    payload([
      { ...base, id: "w1", type: "text", text: { body: "Olá! Quero o carro em 05/12" } },
      { ...base, id: "w2", type: "audio", audio: { id: "m2", mime_type: "audio/ogg; codecs=opus", voice: true } },
      { ...base, id: "w3", type: "image", image: { id: "m3", mime_type: "image/jpeg", caption: "comprovante" } },
      { ...base, id: "w4", type: "document", document: { id: "m4", mime_type: "application/pdf", filename: "pix.pdf" } },
      { ...base, id: "w5", type: "interactive", interactive: { type: "button_reply", button_reply: { id: "ok:12", title: "Confirmar" } } },
      { ...base, id: "w6", type: "location", location: { latitude: -29.37, longitude: -50.87, name: "Villa Bella", address: "Gramado" } },
      { ...base, id: "w7", type: "reaction", reaction: { message_id: "w1", emoji: "❤️" } },
      { ...base, id: "w8", type: "button", button: { text: "Ver agora", payload: "ver" } },
      { ...base, id: "w9", type: "unsupported", errors: [{ code: 131051, title: "Message type unknown" }] },
      { from: "", id: "w10", type: "text", text: { body: "sem remetente" } },
    ]),
  );
  assert.equal(parsed.messages.length, 9);
  const [t, a, i, d, b, l, r, tb, u] = parsed.messages;
  assert.equal(t.text, "Olá! Quero o carro em 05/12");
  assert.equal(t.profileName, "Ana");
  assert.equal(t.phoneNumberId, "PNID");
  assert.equal(t.timestamp, 1_760_000_000_000);
  assert.equal(a.isVoice, true);
  assert.equal(a.mediaId, "m2");
  assert.equal(i.text, "comprovante");
  assert.equal(i.mediaMime, "image/jpeg");
  assert.equal(d.fileName, "pix.pdf");
  assert.equal(b.buttonId, "ok:12");
  assert.equal(b.text, "Confirmar");
  assert.match(l.text, /Villa Bella, Gramado \(-29.37, -50.87\)/);
  assert.equal(r.reactionTo, "w1");
  assert.equal(r.text, "❤️");
  assert.equal(tb.buttonId, "ver");
  assert.equal(tb.text, "Ver agora");
  assert.equal(u.text, "Message type unknown");
});

test("webhook: mensagem encaminhada é marcada (corrente e lista de transmissão)", () => {
  const base = { from: "555481112222", timestamp: "1760000000" };
  const parsed = parseWebhook(
    payload([
      { ...base, id: "f1", type: "text", text: { body: "Bom dia!" }, context: { forwarded: true } },
      { ...base, id: "f2", type: "video", video: { id: "m", mime_type: "video/mp4" }, context: { frequently_forwarded: true } },
      { ...base, id: "f3", type: "text", text: { body: "oi" }, context: { from: "555100000000", id: "wamid.X" } }, // resposta a uma mensagem
      { ...base, id: "f4", type: "text", text: { body: "oi" } },
      { ...base, id: "f5", type: "text", text: { body: "oi" }, context: { forwarded: "true" } }, // só o booleano verdadeiro vale
    ]),
  );
  assert.deepEqual(
    parsed.messages.map((m) => m.forwarded),
    [true, true, false, false, false],
  );
});

test("webhook: status de entrega e falha; outros objetos são ignorados", () => {
  const parsed = parseWebhook(
    payload([], {
      statuses: [
        { id: "o1", status: "delivered", recipient_id: "555481112222", timestamp: "1760000100" },
        { id: "o2", status: "failed", recipient_id: "555481112222", timestamp: "1760000200", errors: [{ code: 131047, title: "Re-engagement message" }] },
      ],
    }),
  );
  assert.equal(parsed.messages.length, 0);
  assert.deepEqual(
    parsed.statuses.map((x) => [x.wamid, x.status, x.errorCode]),
    [
      ["o1", "delivered", null],
      ["o2", "failed", 131047],
    ],
  );
  assert.deepEqual(parseWebhook({ object: "page", entry: [] }), { messages: [], statuses: [] });
  assert.deepEqual(parseWebhook(null), { messages: [], statuses: [] });
  assert.deepEqual(parseWebhook("lixo"), { messages: [], statuses: [] });
});

// ─── Formatação ──────────────────────────────────────────────

test("markdown vira formatação do WhatsApp", () => {
  assert.equal(toWhatsApp("**Total:** R$ 3.100,00"), "*Total:* R$ 3.100,00");
  assert.equal(toWhatsApp("## Orçamento\n- Carro da Noiva\n- Saída"), "*Orçamento*\n• Carro da Noiva\n• Saída");
  assert.equal(toWhatsApp("Veja [a proposta](https://x.com/p/abc)"), "Veja a proposta: https://x.com/p/abc");
  assert.equal(toWhatsApp("a\n\n\n\nb"), "a\n\nb");
});

test("parâmetro de modelo fica numa linha só e dentro do limite", () => {
  assert.equal(oneLine("Novo pedido\nAna · 05/12\n\n\tR$  3.100"), "Novo pedido · Ana · 05/12 · R$ 3.100");
  assert.equal(oneLine("x".repeat(50), 10), "xxxxxxxxx…");
  assert.equal(oneLine("\n  oi  \n"), "oi");
});

test("textos longos são divididos sem cortar palavras", () => {
  const parts = splitText(`${"palavra ".repeat(700)}\n\nfim`, 1000);
  assert.ok(parts.length > 1);
  assert.ok(parts.every((p) => p.length <= 1000));
  assert.equal(parts.join(" ").replace(/\s+/g, " "), `${"palavra ".repeat(700)}fim`.replace(/\s+/g, " "));
  assert.deepEqual(splitText("curto"), ["curto"]);
});

test("respostas curtas de confirmação", () => {
  for (const yes of ["Sim", "sim!", "Pode", "pode sim", "Confirmo.", "ok", "👍", "Isso mesmo"]) assert.equal(isAffirmative(yes), true, yes);
  for (const notYes of ["sim, mas muda o valor", "pode ser amanhã?", "não", "simples"]) assert.equal(isAffirmative(notYes), false, notYes);
  for (const no of ["Não", "nao", "cancela", "Agora não"]) assert.equal(isNegative(no), true, no);
  assert.equal(isNegative("não sei"), false);
  assert.equal(isTrivial("Oi, Margot!"), true);
  assert.equal(isTrivial("bom dia"), true);
  assert.equal(isTrivial("quanto entrou esse mês?"), false);
  assert.equal(buttonTitle("Confirmar o sinal da Ana agora"), "Confirmar o sinal d…");
});

// ─── Histórico ───────────────────────────────────────────────

test("histórico alterna os papéis, começa pelo cliente e marca o que a equipe escreveu", () => {
  const m = (id: number, direction: string, author: string, text: string, extra: Record<string, string> = {}) => ({
    id,
    direction,
    author,
    type: "text",
    text,
    fileName: "",
    status: direction === "in" ? "recebida" : "enviada",
    ...extra,
  });
  const turns = buildHistory([
    m(1, "out", "sistema", "mensagem antiga da empresa"),
    m(2, "in", "cliente", "Oi"),
    m(3, "in", "cliente", "Quero orçamento"),
    m(4, "out", "margot", "Claro! Qual a data?"),
    m(5, "out", "margot", "falhou", { status: "falhou" }),
    m(6, "in", "cliente", "", { type: "audio", text: "dia 5 de dezembro" }),
    m(7, "out", "leonardo", "Oi Ana, aqui é o Leonardo"),
    m(8, "in", "cliente", "", { type: "reaction", text: "❤️" }),
    m(9, "in", "cliente", "comprovante", { type: "image" }),
  ]);
  assert.deepEqual(turns, [
    { role: "user", content: "Oi\nQuero orçamento" },
    { role: "assistant", content: "Claro! Qual a data?" },
    { role: "user", content: "[áudio] dia 5 de dezembro" },
    { role: "assistant", content: "[A equipe escreveu pessoalmente] Oi Ana, aqui é o Leonardo" },
    { role: "user", content: "[imagem] comprovante" },
  ]);
  assert.equal(describe({ id: 1, direction: "in", author: "cliente", type: "document", text: "", fileName: "pix.pdf", status: "" }), "[documento: pix.pdf]");
  assert.equal(describe({ id: 1, direction: "in", author: "cliente", type: "audio", text: "", fileName: "", status: "" }), "[áudio que não consegui ouvir]");
});

test("histórico longo guarda só o final", () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({
    id: i,
    direction: i % 2 === 0 ? "in" : "out",
    author: i % 2 === 0 ? "cliente" : "margot",
    type: "text",
    text: `mensagem ${i} ${"x".repeat(200)}`,
    fileName: "",
    status: "",
  }));
  const turns = buildHistory(rows, { maxTurns: 10, maxChars: 1500 });
  assert.ok(turns.length <= 10);
  assert.equal(turns[0].role, "user");
  assert.ok(turns.reduce((n, t) => n + t.content.length, 0) <= 1500);
  assert.match(turns[turns.length - 1].content, /mensagem 99/);
});

// ─── Estado de envio do número (cartão de Regras) ───────────

test("saúde do número: bloqueado traz os motivos, sem repetir o mesmo aviso", () => {
  const erro = { error_code: 131037, error_description: "Display name not approved", possible_solution: "Change the display name" };
  const h = parseHealth({
    health_status: {
      can_send_message: "BLOCKED",
      entities: [
        { entity_type: "PHONE_NUMBER", id: "1", can_send_message: "BLOCKED", errors: [erro] },
        { entity_type: "WABA", id: "2", can_send_message: "BLOCKED", errors: [erro] },
      ],
    },
    id: "1",
  });
  assert.equal(h.canSend, "BLOCKED");
  assert.deepEqual(h.issues, [{ code: "131037", text: "Display name not approved", solution: "Change the display name" }]);
  assert.equal(canSendText(h).tone, "bad");
});

test("saúde do número: disponível, limitado (texto solto ou objeto) e lixo", () => {
  assert.deepEqual(parseHealth({ health_status: { can_send_message: "AVAILABLE", entities: [] } }), { canSend: "AVAILABLE", issues: [] });
  assert.equal(canSendText(parseHealth({ health_status: { can_send_message: "AVAILABLE" } })).tone, "ok");

  const limitado = parseHealth({
    health_status: {
      can_send_message: "limited",
      additional_info: "Business verification pending",
      entities: [{ entity_type: "BUSINESS", additional_info: [{ description: "Messaging limit is 250" }] }],
    },
  });
  assert.equal(limitado.canSend, "LIMITED");
  assert.deepEqual(
    limitado.issues.map((i) => i.text),
    ["Business verification pending", "Messaging limit is 250"],
  );
  assert.equal(canSendText(limitado).tone, "warn");

  // A Meta pode omitir ou mudar o campo: nunca lança erro e o cartão mostra "não informou".
  for (const lixo of [null, undefined, "x", 7, [], {}, { health_status: "ruim" }, { health_status: { entities: "ruim", errors: 5 } }]) {
    assert.deepEqual(parseHealth(lixo), { canSend: "", issues: [] });
  }
  assert.equal(canSendText(null).tone, "none");
  assert.equal(canSendText(undefined).tone, "none");
});

test("textos do cartão: nome de exibição e tipo do número em português", () => {
  assert.equal(nameStatusText("APPROVED"), "aprovado");
  assert.equal(nameStatusText("AVAILABLE_WITHOUT_REVIEW"), "pronto para uso, sem revisão");
  assert.equal(nameStatusText("PENDING_REVIEW"), "em análise pela Meta");
  assert.equal(nameStatusText("DECLINED"), "recusado pela Meta");
  assert.equal(nameStatusText("declined"), "recusado pela Meta");
  assert.equal(nameStatusText("ALGO_NOVO"), "ALGO_NOVO");
  assert.equal(nameStatusText(undefined), "");
  assert.equal(accountModeText("SANDBOX"), "número de teste da Meta");
  assert.equal(accountModeText("LIVE"), "número de produção");
  assert.equal(accountModeText("OUTRO"), "OUTRO");
});

test("erros da Meta traduzidos: 131037 aponta o nome de exibição; 131045 e 133005 dizem o que fazer", () => {
  assert.match(EXTRA_ERROR_TEXT[131037], /nome de exibição/);
  assert.match(EXTRA_ERROR_TEXT[131045], /Registrar o número/);
  assert.match(EXTRA_ERROR_TEXT[133005], /PIN/);
  assert.match(EXTRA_ERROR_TEXT[131031], /política/);
  // O texto vai para a conversa do painel (campo de 300 caracteres): precisa caber.
  for (const texto of Object.values(EXTRA_ERROR_TEXT)) assert.ok(texto.length <= 300);
});

// ─── Ordem da conversa para responder ───────────────────────

test("foto e texto seguidos: a segunda resposta vê a primeira e o texto novo fica por último", async () => {
  const { replyOrder, recentInbound } = await import("./history.ts");
  const at = (min: number) => new Date(Date.UTC(2026, 0, 10, 12, min));
  const rows = [
    { id: 10, direction: "in", author: "cliente", type: "image", text: "", fileName: "", status: "", createdAt: at(0) },
    { id: 11, direction: "in", author: "cliente", type: "text", text: "o resto foi em Pix", fileName: "", status: "", createdAt: at(0) },
    { id: 12, direction: "out", author: "margot", type: "text", text: "Vi o comprovante de R$ 100.", fileName: "", status: "enviada", createdAt: at(1) },
    { id: 13, direction: "out", author: "margot", type: "interactive", text: "Confirma?", fileName: "", status: "enviada", createdAt: at(1) },
  ];
  const ordered = replyOrder([...rows].reverse(), [11]);
  assert.deepEqual(ordered.map((r) => r.id), [10, 12, 13, 11]);
  const turns = buildHistory(ordered);
  assert.equal(turns[turns.length - 1].role, "user");
  assert.equal(turns[turns.length - 1].content, "o resto foi em Pix");
  assert.match(turns[turns.length - 2].content, /Vi o comprovante/);
  // A foto de minutos antes volta para a resposta; a de horas atrás, não.
  assert.deepEqual(recentInbound(rows, [11], at(3)).map((r) => r.id), [10]);
  assert.deepEqual(recentInbound(rows, [11], at(30)).map((r) => r.id), []);
});

test("foto repetida na resposta seguinte vai com aviso de que não é nova", async () => {
  const { avisoMidiaAnterior } = await import("./history.ts");
  assert.equal(avisoMidiaAnterior([]), "");
  const aviso = avisoMidiaAnterior([new Date(Date.UTC(2026, 10, 28, 11, 20))]);
  assert.match(aviso, /mensagem anterior/);
  assert.match(aviso, /08:20/); // hora de Brasília
  assert.match(aviso, /não diga que chegou agora/);
  assert.match(avisoMidiaAnterior([new Date(0), new Date(60_000)]), /mensagens anteriores/);
});

// ─── Anúncio de clique para o WhatsApp ───────────────────────

test("clique em anúncio: guarda de onde a pessoa veio; mensagem comum fica sem origem", () => {
  const r = parseWebhook(
    payload([
      {
        from: "555481112222",
        id: "w20",
        timestamp: "1700000000",
        type: "text",
        text: { body: "Olá! Tenho interesse e gostaria de mais informações." },
        referral: {
          source_url: "https://fb.me/exemplo",
          source_id: "120200000000000",
          source_type: "ad",
          headline: "Chegue ao casamento em um clássico",
          body: "Reserve a sua data",
          media_type: "video",
          ctwa_clid: "AfAbC123",
        },
      },
      { from: "555481112222", id: "w21", timestamp: "1700000010", type: "text", text: { body: "oi" } },
    ]),
  );
  assert.deepEqual(r.messages[0].referral, {
    sourceId: "120200000000000",
    sourceType: "ad",
    headline: "Chegue ao casamento em um clássico",
    body: "Reserve a sua data",
    sourceUrl: "https://fb.me/exemplo",
    clickId: "AfAbC123",
  });
  assert.equal(r.messages[1].referral, null);
});

test("referral sem id do anúncio nem clique, ou com lixo, é ignorado", () => {
  const msg = (referral: unknown, id: string) => ({ from: "555481112222", id, timestamp: "1", type: "text", text: { body: "x" }, referral });
  const r = parseWebhook(payload([msg({ headline: "só título" }, "w30"), msg("lixo", "w31"), msg(null, "w32"), msg({ source_id: 12345 }, "w33")]));
  assert.deepEqual(
    r.messages.map((m) => m.referral?.sourceId ?? null),
    [null, null, null, "12345"],
  );
  const longo = parseWebhook(payload([msg({ source_id: "1", headline: "x".repeat(900) }, "w34")]));
  assert.equal(longo.messages[0].referral?.headline.length, 200);
});

test("resposta ao dono nunca sai vazia, mesmo cortada pelo tamanho", () => {
  assert.equal(ownerReplyText({ text: "Tudo certo", exhausted: false, truncated: false }), "Tudo certo");
  assert.match(ownerReplyText({ text: "", exhausted: false, truncated: true }), /grande demais/);
  assert.match(ownerReplyText({ text: "  ", exhausted: false, truncated: false }), /pedir de novo/);
  assert.match(ownerReplyText({ text: "Parte 1", exhausted: false, truncated: true }), /^Parte 1[\s\S]*continua/);
  assert.match(ownerReplyText({ text: "x", exhausted: true }), /enrolei/);
});

test("histórico da secretária marca a conversa de dias anteriores, e só na virada do dia", () => {
  const m = (id: number, direction: string, text: string, createdAt: string) => ({
    id,
    direction,
    author: direction === "in" ? "cliente" : "margot",
    type: "text",
    text,
    fileName: "",
    status: "",
    createdAt: new Date(createdAt),
  });
  const rows = [
    m(1, "in", "registra 50 de gasolina", "2026-03-10T20:56:00Z"),
    m(2, "out", "Data: 10/03/2026", "2026-03-10T20:57:00Z"),
    m(3, "in", "obrigado", "2026-03-11T12:00:00Z"),
    m(4, "in", "registra 5 de gasolina", "2026-03-12T22:40:00Z"),
  ];
  const turns = buildHistory(rows, { now: new Date("2026-03-12T22:41:00Z") });
  assert.deepEqual(turns, [
    { role: "user", content: "[conversa de 10/03/2026] registra 50 de gasolina" },
    { role: "assistant", content: "Data: 10/03/2026" },
    { role: "user", content: "[conversa de 11/03/2026] obrigado\nregistra 5 de gasolina" },
  ]);
  // Fuso de Brasília: 01:30 UTC do dia 13 ainda é dia 12 lá, então não ganha marca.
  const tarde = buildHistory([m(5, "in", "oi", "2026-03-13T01:30:00Z")], { now: new Date("2026-03-13T02:00:00Z") });
  assert.equal(tarde[0].content, "oi");
  // Sem `now` (atendimento de clientes), nada muda.
  assert.equal(buildHistory(rows)[0].content, "registra 50 de gasolina");
});

test("waMeLink: link do WhatsApp do dono com o texto pronto", () => {
  assert.equal(waMeLink("(51) 98888-7777", "Olá, tudo bem?"), "https://wa.me/5551988887777?text=Ol%C3%A1%2C%20tudo%20bem%3F");
  assert.equal(waMeLink("5551988887777", "Oi"), "https://wa.me/5551988887777?text=Oi");
  assert.equal(waMeLink("123", "Oi"), null);
  assert.equal(waMeLink("", "Oi"), null);
});
