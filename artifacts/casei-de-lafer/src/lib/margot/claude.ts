// Conversa com a API do Claude (via fetch, sem SDK) e roda o ciclo de ferramentas.
// Usado pela Margot no site, pela Margot no WhatsApp e pelo modo secretária.

import { stampLastUserTurn } from "./clock.ts";
import type { CallUsage } from "./usage";

const API_URL = () => `${process.env["ANTHROPIC_BASE_URL"] ?? "https://api.anthropic.com"}/v1/messages`;
export const MODEL = () => process.env["MARGOT_MODEL"] || "claude-sonnet-5-5";

export interface ToolDef {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export type SystemBlock = { type: "text"; text: string; cache_control?: { type: "ephemeral" } };

type Block =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: unknown }
  | { type: string; [k: string]: unknown };

interface ClaudeResponse {
  model?: string;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
  };
  stop_reason: string;
  content: Block[];
}

/**
 * Instruções em dois blocos: a parte fixa (igual para todas as conversas) fica marcada para o cache,
 * e a parte que muda (data de hoje, pedido da conversa) vem depois.
 */
export function systemBlocks(fixed: string, variable: string): SystemBlock[] {
  const blocks: SystemBlock[] = [{ type: "text", text: fixed, cache_control: { type: "ephemeral" } }];
  if (variable.trim()) blocks.push({ type: "text", text: variable });
  return blocks;
}

/** Se a API recusar o cache (conta ou plataforma sem suporte), segue sem ele em vez de parar a Margot. */
let cacheRejected = false;

function plainSystem(system: string | SystemBlock[]): string | SystemBlock[] {
  return typeof system === "string" ? system : system.map(({ type, text }) => ({ type, text }));
}

async function callClaude(
  system: string | SystemBlock[],
  tools: ToolDef[],
  messages: unknown[],
  maxTokens: number,
  toolChoice?: { type: "none" },
) {
  const send = (withCache: boolean) =>
    fetch(API_URL(), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env["ANTHROPIC_API_KEY"]!,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL(),
        max_tokens: maxTokens,
        // Cache automático: o começo da conversa que se repete entre chamadas custa ~5% do preço.
        ...(withCache ? { cache_control: { type: "ephemeral" } } : {}),
        system: withCache ? system : plainSystem(system),
        tools,
        ...(toolChoice && tools.length ? { tool_choice: toolChoice } : {}),
        messages,
      }),
    });

  let res = await send(!cacheRejected);
  if (res.status === 400 && !cacheRejected) {
    const detail = await res.clone().text().catch(() => "");
    if (detail.includes("cache_control")) {
      cacheRejected = true;
      console.error("[margot] API recusou o cache de prompt; seguindo sem cache", detail.slice(0, 200));
      res = await send(false);
    }
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Claude API ${res.status}: ${detail.slice(0, 300)}`);
  }
  return (await res.json()) as ClaudeResponse;
}

export interface AgentRun {
  system: string | SystemBlock[];
  tools: ToolDef[];
  /** Mensagens no formato da API (o conteúdo pode ter texto, imagens e PDFs). */
  messages: unknown[];
  runTool: (name: string, input: any) => Promise<unknown>;
  usage: CallUsage[];
  maxRounds?: number;
  maxTokens?: number;
  /** Relógio usado no carimbo de data e hora (só os testes passam este valor). */
  now?: Date;
  /**
   * Consultado depois de cada rodada de ferramentas: true encerra sem chamar o modelo de novo (ex.: a conversa foi
   * marcada como engano e quem chamou manda a mensagem padrão). Economiza uma chamada paga.
   */
  stop?: () => boolean;
}

export interface AgentResult {
  text: string;
  /** true quando o modelo ainda queria usar ferramentas e o limite de rodadas acabou. */
  exhausted: boolean;
  /** true quando a resposta foi cortada pelo limite de tamanho (max_tokens). */
  truncated: boolean;
  /**
   * Quando o texto volta vazio: por quê (motivo de parada do modelo e, se houve, o erro da chamada de última chance).
   * Vai no aviso ao dono, porque o log da Vercel do plano grátis some em 1 h (caso de 02/12/2026, sem diagnóstico).
   */
  vazio?: string;
}

function registrarUso(run: AgentRun, response: ClaudeResponse) {
  const u = response.usage ?? {};
  run.usage.push({
    model: MODEL(),
    inputTokens: u.input_tokens ?? 0,
    outputTokens: u.output_tokens ?? 0,
    cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
    cacheReadTokens: u.cache_read_input_tokens ?? 0,
  });
}

type SemFerramentas = Pick<AgentRun, "system" | "tools" | "usage" | "maxTokens">;

async function pedirResposta(
  run: SemFerramentas,
  messages: { role: string; content: unknown }[],
  pedido = PEDIDO_DE_RESPOSTA,
): Promise<{ text: string; motivo: string }> {
  try {
    const response = await callClaude(run.system, run.tools, comPedidoDeResposta(messages, pedido), run.maxTokens ?? 800, { type: "none" });
    registrarUso(run as AgentRun, response);
    const text = response.content
      .filter((b) => b.type === "text")
      .map((b) => (b as { text: string }).text)
      .join("\n")
      .trim();
    return { text, motivo: `parou por ${response.stop_reason || "?"}` };
  } catch (e) {
    console.error("[margot] pedido de resposta falhou", e);
    return { text: "", motivo: `falhou: ${String((e as Error)?.message ?? e).slice(0, 160)}` };
  }
}

/**
 * Pede ao modelo que reescreva a última resposta, sem ferramentas (nada é registrado de novo). Usado quando a resposta
 * fere a voz da marca (voz.ts). Volta vazio se a chamada falhar: quem chamou mantém o texto original.
 */
export async function reescrever(
  run: SemFerramentas,
  messages: { role: string; content: unknown }[],
  resposta: string,
  pedido: string,
): Promise<string> {
  const conversa = [...messages, { role: "assistant", content: resposta }];
  return (await pedirResposta(run, conversa, pedido)).text;
}

/**
 * Pedido de última chance quando o modelo termina sem escrever nada (caso de 29/11/2026: a Margot registrou o
 * pedido e parou calada, e a cliente recebeu só o "Automático"). Vai junto da última fala da pessoa (ou dos
 * resultados das ferramentas), para a conversa continuar alternando usuário e assistente.
 */
const PEDIDO_DE_RESPOSTA =
  "[Aviso do sistema: você terminou sem escrever a mensagem para a pessoa. Escreva agora só a mensagem para ela, em português, no seu tom de sempre, com base no que já foi feito nesta conversa. Se registrou ou atualizou um pedido, resuma o que ficou combinado e diga o próximo passo; se ainda falta um dado, peça-o. Não use ferramentas.]";

export function comPedidoDeResposta(
  messages: { role: string; content: unknown }[],
  pedido = PEDIDO_DE_RESPOSTA,
): { role: string; content: unknown }[] {
  const copia = [...messages];
  const ultima = copia[copia.length - 1];
  if (ultima && ultima.role === "user") {
    const conteudo = Array.isArray(ultima.content)
      ? [...ultima.content, { type: "text", text: pedido }]
      : `${String(ultima.content ?? "")}\n\n${pedido}`;
    copia[copia.length - 1] = { role: "user", content: conteudo };
  } else {
    copia.push({ role: "user", content: pedido });
  }
  return copia;
}

export async function runAgent(run: AgentRun): Promise<AgentResult> {
  // Data e hora do servidor na última fala da pessoa: o modelo não tem relógio e, sem isso,
  // pode se apoiar em datas de mensagens antigas da conversa (ex.: o resumo de dias atrás).
  const messages = stampLastUserTurn([...run.messages] as { role: string; content: unknown }[], run.now);
  const maxRounds = run.maxRounds ?? 6;
  // O que o modelo escreveu ANTES de chamar uma ferramenta (ex.: respondeu à pessoa e só então marcou "engano").
  // Se a última rodada vier sem texto, é isso que a pessoa deve receber: antes, ninguém recebia nada.
  let spoken = "";
  for (let round = 0; round < maxRounds; round++) {
    const response = await callClaude(run.system, run.tools, messages, run.maxTokens ?? 800);
    registrarUso(run, response);
    const toolUses = response.content.filter((b) => b.type === "tool_use") as { id: string; name: string; input: unknown }[];
    const text = response.content
      .filter((b) => b.type === "text")
      .map((b) => (b as { text: string }).text)
      .join("\n")
      .trim();
    if (response.stop_reason !== "tool_use" || toolUses.length === 0) {
      const truncated = response.stop_reason === "max_tokens";
      if (text || spoken) return { text: text || spoken, exhausted: false, truncated };
      // Nada escrito em rodada nenhuma: uma última chamada, sem ferramentas, pedindo só a mensagem para a pessoa.
      // Se ela também falhar, volta vazio e quem chamou usa o retorno automático (a pessoa nunca fica sem nada).
      const ultima = await pedirResposta(run, messages);
      const vazio = ultima.text ? undefined : `modelo parou por ${response.stop_reason || "?"} sem texto; última chance ${ultima.motivo}`;
      return { text: ultima.text, exhausted: false, truncated, ...(vazio ? { vazio } : {}) };
    }
    if (text) spoken = text;
    messages.push({ role: "assistant", content: response.content });
    const results = [];
    for (const use of toolUses) {
      const output = await run.runTool(use.name, use.input);
      results.push({ type: "tool_result", tool_use_id: use.id, content: JSON.stringify(output) });
    }
    messages.push({ role: "user", content: results });
    if (run.stop?.()) return { text: spoken, exhausted: false, truncated: false };
  }
  return { text: "", exhausted: true, truncated: false };
}
