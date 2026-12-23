// Mensagem padrão para quem escreveu no número errado (pedido do dono em 24/11/2026). Puro: testado em engano.test.ts.
//
// Sai pelo código, não pelo modelo: o texto é sempre o mesmo, aprovado, e a Margot não gasta outra chamada
// escrevendo. Depois dela a conversa fica ignorada (motivo "engano"): a Margot não responde mais nem avisa o dono.
// Se a pessoa voltar falando de casamento, noiva, ensaio, carro ou valor, a conversa volta sozinha (triage.ts).

// 23/12/2026: tom mais leve, no jeito que o dono escreveria. O texto diz que o número mudou de dono e convida a voltar
// citando o carro (a palavra "carro" na resposta traz a conversa de volta, triage.ts). Só cita um nome quando se sabe
// quem a pessoa procura: um nome de Regras ou o que ela mesma escreveu.

const RESTO =
  " Aqui é a Margot, da Eu Casei de Lafer: a gente aluga um carro clássico conversível para casamentos e ensaios. Se for sobre o carro, é só me contar por aqui!";

/**
 * Nome limpo para a frase "não é mais ...": aceita "Fulana", "da Fulana" ou "do Fulano". Vazio se não parecer um nome
 * ou se for o de alguém da nossa equipe (a Margot não confirma nem nega esses nomes).
 */
export function deQuem(nome: string, daEquipe = ""): string {
  const m = (nome ?? "").trim().match(/^(?:(da|do|de)\s+)?(\p{L}{2,20}(?: \p{L}{2,20}){0,2})$/iu);
  if (!m) return "";
  const n = m[2].replace(/(^| )\p{L}/gu, (x) => x.toUpperCase());
  const partes = semAcentos(n).split(" ");
  if (semAcentos(daEquipe).split(/\s+/).some((x) => x.length > 2 && partes.includes(x)) || partes.includes("margot")) return "";
  return `${m[1]?.toLowerCase() ?? (/a$/i.test(partes[0]) ? "da" : "de")} ${n}`;
}

/** Mensagem de número errado; `quem` já vem de deQuem ("da Fulana") ou vazio. */
export function enganoTexto(quem = ""): string {
  return quem
    ? `Oii! Tudo bem? Esse contato não é mais ${quem} ☺️${RESTO}`
    : `Oii! Tudo bem? Acho que a sua mensagem era para outra pessoa, esse contato mudou de dono ☺️${RESTO}`;
}

// ─── Engano óbvio antes da IA ────────────────────────────────
// Caso de 01/12/2026: no primeiro contato, a pessoa chamou a Margot por outro nome e pediu para "marcar progressiva
// e corte", e a Margot respondeu com a apresentação e a pergunta da data do casamento. O número já foi de outra
// pessoa (salão de beleza), então esse tipo de mensagem volta a chegar. Agora, no primeiro contato de um número que
// não é cliente, assunto de salão sem nenhuma palavra de casamento ou carro recebe a mensagem padrão direto, sem
// chamar a IA; o resto continua com a Margot (que ainda tem marcar_engano para os casos menos óbvios).

const semAcentos = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Serviços de salão de beleza e estética: não são da Eu Casei de Lafer. */
const SALAO = new RegExp(
  "\\b(" +
    [
      "progressivas?",
      "escovas?( progressiva| definitiva)?",
      "selagem",
      "botox (capilar|no cabelo)",
      "hidratacao (capilar|no cabelo)",
      "cort(e|ar) (de |o |meu )?cabelo",
      "cabelos?",
      "mechas",
      "luzes no cabelo",
      "tintura",
      "manicure",
      "pedicure",
      "unhas?",
      "alongamento de (unhas?|cilios)",
      "sobrancelhas?",
      "design de sobrancelha",
      "cilios",
      "depilacao",
      "limpeza de pele",
    ].join("|") +
    ")\\b",
);

/** Palavras que mostram que a pessoa pode, sim, ser um casal (noiva arrumando o cabelo, por exemplo). */
const CASAMENTO = /\b(casamento|casar|casei|noiv[ao]s?|ensaio|pre ?wedding|wedding|cerimonia|carro|lafer|conversivel|fusca)\b/;

/** Primeira conversa claramente por engano: assunto de salão e nenhuma palavra de casamento ou carro. */
export function enganoObvio(textos: string[]): boolean {
  const t = semAcentos(textos.join(" \n "));
  return SALAO.test(t) && !CASAMENTO.test(t);
}
