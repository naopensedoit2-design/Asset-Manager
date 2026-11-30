import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AVISO_SEM_IA_MS,
  deveAvisarSemIA,
  escolherModeloReserva,
  limparRespostaReserva,
  modeloSumiu,
  motivoFalhaIA,
  RESERVA_TEXTO_FIXO,
  respostaReservaSegura,
  voltaDoLimite,
} from "./reserva.ts";

test("resposta da reserva: acolhimento passa", () => {
  assert.ok(respostaReservaSegura("Olá! Que alegria receber sua mensagem sobre o casamento. Nossa equipe já foi avisada e te responde por aqui em breve."));
  assert.ok(respostaReservaSegura(RESERVA_TEXTO_FIXO));
});

test("resposta da reserva: valor, número, data livre ou confirmação não passam", () => {
  assert.equal(respostaReservaSegura("O carro fica a partir de R$ 2.400."), false);
  assert.equal(respostaReservaSegura("Para o dia 12 temos horário, nossa equipe confirma."), false);
  assert.equal(respostaReservaSegura("Essa data está disponível! Nossa equipe te chama."), false);
  assert.equal(respostaReservaSegura("Sua reserva está confirmada, obrigada!"), false);
  assert.equal(respostaReservaSegura("Vai ser um dia inesquecível! Nossa equipe te responde."), false);
  assert.equal(respostaReservaSegura("Oi"), false);
});

test("motivo da falha em palavras do dono", () => {
  assert.match(motivoFalhaIA('Claude API 401: {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}'), /chave .* recusada/);
  assert.match(motivoFalhaIA("Claude API 400: Your credit balance is too low to access the Anthropic API"), /crédito/);
  assert.match(motivoFalhaIA("Claude API 529: overloaded_error"), /fora do ar|sobrecarregada/);
  assert.match(motivoFalhaIA("sem chave"), /não está configurada/);
  assert.match(motivoFalhaIA("limite do mês"), /limite mensal/);
  assert.equal(motivoFalhaIA("Claude API 418: ?"), "a API do Claude falhou");
  assert.match(motivoFalhaIA("TypeError: x is undefined"), /erro inesperado/);
});

test("aviso ao dono: na primeira vez, quando o motivo muda e depois do intervalo", () => {
  const agora = 1_000_000_000;
  assert.ok(deveAvisarSemIA(null, agora, "x"));
  assert.equal(deveAvisarSemIA({ at: agora - 60_000, motivo: "x" }, agora, "x"), false);
  assert.ok(deveAvisarSemIA({ at: agora - 60_000, motivo: "x" }, agora, "y"));
  assert.ok(deveAvisarSemIA({ at: agora - AVISO_SEM_IA_MS, motivo: "x" }, agora, "x"));
});

test("limite de gasto do Console: motivo certo e hora de Brasília em que volta", () => {
  const erro =
    'Claude API 400: {"type":"error","error":{"type":"invalid_request_error","message":"You have reached your specified API usage limits. You will regain access on 2026-12-01 at 00:00 UTC."}}';
  assert.equal(voltaDoLimite(erro), "30/11 às 21h");
  const m = motivoFalhaIA(erro);
  assert.match(m, /limite de gasto .* Console do Claude/);
  assert.match(m, /Settings → Limits/);
  assert.match(m, /volta sozinha em 30\/11 às 21h/);
  assert.match(motivoFalhaIA("Claude API 400: You have reached your specified API usage limits."), /Console do Claude/);
  assert.equal(voltaDoLimite("sem data"), null);
});

test("reserva: modelo aposentado é detectado e outro é escolhido da lista do provedor", () => {
  assert.ok(modeloSumiu(404, '{"error":{"code":"model_not_found"}}'));
  assert.ok(modeloSumiu(400, '{"error":{"code":"model_decommissioned"}}'));
  assert.equal(modeloSumiu(401, '{"error":"invalid api key"}'), false);
  const ids = ["whisper-large-v3", "playai-tts", "meta-llama/llama-guard-4-12b", "groq/compound", "qwen/qwen3-32b", "openai/gpt-oss-120b", "llama-3.1-8b-instant"];
  assert.equal(escolherModeloReserva(ids, "llama-3.3-70b-versatile"), "openai/gpt-oss-120b");
  assert.equal(escolherModeloReserva(ids, "openai/gpt-oss-120b"), "qwen/qwen3-32b");
  assert.equal(escolherModeloReserva(["whisper-large-v3", "playai-tts"], "x"), null);
  assert.equal(escolherModeloReserva(["modelo-novo"], "x"), "modelo-novo");
});

test("reserva: raciocínio <think> não vai para a pessoa", () => {
  assert.equal(limparRespostaReserva("<think>pensando…</think>\nOlá! Nossa equipe te responde em breve."), "Olá! Nossa equipe te responde em breve.");
  assert.equal(limparRespostaReserva("<think>sem fim"), "");
});
