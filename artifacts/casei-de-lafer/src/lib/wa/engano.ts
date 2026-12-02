// Mensagem padrão para quem escreveu no número errado (pedido do dono em 24/11/2026). Puro: testado em engano.test.ts.
//
// Sai pelo código, não pelo modelo: o texto é sempre o mesmo, aprovado, e a Margot não gasta outra chamada
// escrevendo. Depois dela a conversa fica ignorada (motivo "engano"): a Margot não responde mais nem avisa o dono.
// Se a pessoa voltar falando de casamento, noiva, ensaio, carro ou valor, a conversa volta sozinha (triage.ts).

// 02/12/2026: o número já foi de outra pessoa (um salão de beleza), e os clientes dela ainda escrevem. A primeira frase
// diz isso, para a pessoa entender que precisa procurar o contato novo de quem ela queria.
export const ENGANO_TEXTO =
  "Olá! Este número agora é da Eu Casei de Lafer, então acredito que a sua mensagem tenha chegado ao número errado. " +
  "Eu sou a Margot, do nosso atendimento: levamos a noiva até a cerimônia em um carro clássico conversível, na Serra Gaúcha. " +
  "Se o seu assunto for casamento ou ensaio, é só nos contar por aqui que avisamos a nossa equipe. Agradecemos a compreensão!";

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
