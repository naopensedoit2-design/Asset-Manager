import { test } from "node:test";
import assert from "node:assert/strict";
import { comPedidoDeResposta, runAgent } from "./claude.ts";

/** Responde às chamadas ao Claude com as respostas dadas, em ordem. */
async function comRespostas(respostas: object[], fn: () => Promise<void>) {
  const realFetch = globalThis.fetch;
  const realKey = process.env["ANTHROPIC_API_KEY"];
  process.env["ANTHROPIC_API_KEY"] = "chave-de-teste";
  let call = 0;
  globalThis.fetch = (async () => new Response(JSON.stringify({ usage: {}, ...respostas[call++] }), { status: 200 })) as unknown as typeof fetch;
  try {
    await fn();
  } finally {
    globalThis.fetch = realFetch;
    if (realKey === undefined) delete process.env["ANTHROPIC_API_KEY"];
    else process.env["ANTHROPIC_API_KEY"] = realKey;
  }
}

const run = () =>
  runAgent({
    system: "instruções",
    tools: [],
    messages: [{ role: "user", content: "oi" }],
    runTool: async () => ({ ok: true }),
    usage: [],
  });

const chamaFerramenta = (texto?: string) => ({
  stop_reason: "tool_use",
  content: [...(texto ? [{ type: "text", text: texto }] : []), { type: "tool_use", id: "t1", name: "marcar_engano", input: {} }],
});

test("última rodada sem texto: a pessoa recebe o que o modelo disse antes da ferramenta", async () => {
  await comRespostas([chamaFerramenta("Este é o WhatsApp da Eu Casei de Lafer. Tenha um bom dia!"), { stop_reason: "end_turn", content: [] }], async () => {
    const r = await run();
    assert.equal(r.text, "Este é o WhatsApp da Eu Casei de Lafer. Tenha um bom dia!");
    assert.equal(r.exhausted, false);
  });
});

test("última rodada com texto: vale o texto dela, não o de antes da ferramenta", async () => {
  await comRespostas([chamaFerramenta("Vou conferir a data."), { stop_reason: "end_turn", content: [{ type: "text", text: "A data está livre." }] }], async () => {
    assert.equal((await run()).text, "A data está livre.");
  });
});

test("nada escrito em rodada nenhuma e nem no pedido de resposta: volta vazio e quem chamou decide o que fazer", async () => {
  await comRespostas([chamaFerramenta(), { stop_reason: "end_turn", content: [] }, { stop_reason: "end_turn", content: [] }], async () => {
    const r = await run();
    assert.equal(r.text, "");
    assert.equal(r.exhausted, false);
    assert.equal(r.vazio, "modelo parou por end_turn sem texto; última chance parou por end_turn");
  });
});

test("ferramenta e depois silêncio (caso da Débora, 29/11): um pedido de resposta recupera a mensagem para a pessoa", async () => {
  const usage: Parameters<typeof runAgent>[0]["usage"] = [];
  await comRespostas(
    [chamaFerramenta(), { stop_reason: "end_turn", content: [] }, { stop_reason: "end_turn", content: [{ type: "text", text: "Anotei o pedido de vocês." }] }],
    async () => {
      const r = await runAgent({
        system: "instruções",
        tools: [],
        messages: [{ role: "user", content: "Débora e Deividi" }],
        runTool: async () => ({ ok: true }),
        usage,
      });
      assert.equal(r.text, "Anotei o pedido de vocês.");
      assert.equal(r.exhausted, false);
      assert.equal(usage.length, 3, "as três chamadas entram no custo");
    },
  );
});

test("o pedido de resposta vai sem ferramentas escolhidas e junto dos resultados da ferramenta", async () => {
  const bodies: any[] = [];
  const realFetch = globalThis.fetch;
  process.env["ANTHROPIC_API_KEY"] ??= "chave-de-teste";
  const respostas: object[] = [chamaFerramenta(), { stop_reason: "end_turn", content: [] }, { stop_reason: "end_turn", content: [{ type: "text", text: "Pronto!" }] }];
  let call = 0;
  globalThis.fetch = (async (_url: unknown, init?: { body?: string }) => {
    bodies.push(JSON.parse(init?.body ?? "{}"));
    return new Response(JSON.stringify({ usage: {}, ...respostas[call++] }), { status: 200 });
  }) as unknown as typeof fetch;
  try {
    const r = await runAgent({
      system: "instruções",
      tools: [{ name: "marcar_engano", description: "x", input_schema: { type: "object" } }],
      messages: [{ role: "user", content: "oi" }],
      runTool: async () => ({ ok: true }),
      usage: [],
    });
    assert.equal(r.text, "Pronto!");
    assert.equal(bodies.length, 3);
    assert.equal(bodies[0].tool_choice, undefined);
    assert.deepEqual(bodies[2].tool_choice, { type: "none" });
    const ultima = bodies[2].messages[bodies[2].messages.length - 1];
    assert.equal(ultima.role, "user");
    assert.ok(Array.isArray(ultima.content), "o conteúdo da última fala continua sendo a lista com o resultado da ferramenta");
    assert.equal(ultima.content[0].type, "tool_result");
    assert.match(ultima.content[ultima.content.length - 1].text, /Escreva agora só a mensagem/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("pedido de resposta que falha na API: volta vazio, sem derrubar o atendimento", async () => {
  const realFetch = globalThis.fetch;
  process.env["ANTHROPIC_API_KEY"] ??= "chave-de-teste";
  let call = 0;
  globalThis.fetch = (async () => {
    call++;
    if (call === 1) return new Response(JSON.stringify({ usage: {}, ...chamaFerramenta() }), { status: 200 });
    if (call === 2) return new Response(JSON.stringify({ usage: {}, stop_reason: "end_turn", content: [] }), { status: 200 });
    return new Response("erro", { status: 500 });
  }) as unknown as typeof fetch;
  const erro = console.error;
  console.error = () => {};
  try {
    const r = await run();
    assert.equal(r.text, "");
    // O motivo vai no aviso ao dono (o log da Vercel some em 1 h).
    assert.match(r.vazio ?? "", /end_turn/);
    assert.match(r.vazio ?? "", /falhou: Claude API 500/);
  } finally {
    console.error = erro;
    globalThis.fetch = realFetch;
  }
});

test("comPedidoDeResposta: junta ao texto da pessoa ou cria uma fala nova, sem mudar a lista original", () => {
  const original = [{ role: "user", content: "oi" }];
  const a = comPedidoDeResposta(original);
  assert.equal(original[0].content, "oi");
  assert.match(String(a[0].content), /^oi\n\n\[Aviso do sistema/);
  const b = comPedidoDeResposta([{ role: "user", content: [{ type: "image" }] }]);
  assert.equal((b[0].content as unknown[]).length, 2);
  const c = comPedidoDeResposta([{ role: "assistant", content: "x" }]);
  assert.equal(c.length, 2);
  assert.equal(c[1].role, "user");
});

test("resposta direta, sem ferramenta, continua igual", async () => {
  await comRespostas([{ stop_reason: "end_turn", content: [{ type: "text", text: "Olá!" }] }], async () => {
    assert.equal((await run()).text, "Olá!");
  });
});

test("stop depois da ferramenta: encerra sem chamar o modelo de novo", async () => {
  let chamadas = 0;
  const realFetch = globalThis.fetch;
  process.env["ANTHROPIC_API_KEY"] ??= "chave-de-teste";
  globalThis.fetch = (async () => {
    chamadas++;
    return new Response(JSON.stringify({ usage: {}, ...chamaFerramenta() }), { status: 200 });
  }) as unknown as typeof fetch;
  try {
    const r = await runAgent({
      system: "instruções",
      tools: [],
      messages: [{ role: "user", content: "oi" }],
      runTool: async () => ({ ok: true }),
      usage: [],
      stop: () => true,
    });
    assert.equal(chamadas, 1);
    assert.equal(r.text, "");
    assert.equal(r.exhausted, false);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("comPedidoDeResposta aceita outro pedido (reescrita pela voz da marca)", () => {
  const r = comPedidoDeResposta([{ role: "user", content: "oi" }, { role: "assistant", content: "texto" }], "[reescreva]");
  assert.deepEqual(r[r.length - 1], { role: "user", content: "[reescreva]" });
});
