// O começo da conversa: a pessoa só cumprimentou, procura outra pessoa ou quer o carro?
// Puro: testado em contato.test.ts. Casos de 12/2026: "Oi" recebia a apresentação inteira, e quem procurava a pessoa
// que usava este número antes recebia a pergunta da data do casamento (e contava como lead novo no resumo).
//
// Os nomes de quem usava o número ficam em Regras ("Nomes de quem usava este número antes"), nunca aqui: o repositório é público.

import { falaDoServico } from "./lembrete.ts";

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9?\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/ +/g, " ")
    .trim();

const SAUDACAO =
  "(?:o+i+e*|ola+|opa|hey|hello|bom dia|boa tarde|boa noite|(?:tudo|td) (?:bem|bom|certo|joia)|tdb|como (?:vai|esta)|e ai|" +
  "(?:e )?(?:com |por )?(?:voces?|vcs?|ai)|margot|gente|pessoal|querid[ao]|amig[ao]|amor|dona|moca)";

const SO_SAUDACAO = new RegExp(`^(?:${SAUDACAO}[ ?\\n]*)+$`);

/** Todas as mensagens são só cumprimento ("Oi", "Boa tarde, tudo bem?"), sem dizer o assunto. */
export function soCumprimento(textos: string[]): boolean {
  const t = textos.map(plain);
  return t.length > 0 && t.every((x) => SO_SAUDACAO.test(x));
}

/** O texto de Regras (separado por vírgula, ponto e vírgula ou linha) vira lista de nomes. */
export function listaDeNomes(texto: string): string[] {
  return [...new Set((texto ?? "").split(/[,;\n]+/).map((n) => n.trim()).filter((n) => plain(n).length >= 3))];
}

// ─── O assunto é o nosso? ────────────────────────────────────
// Pedido do dono em 23/12/2026: não procuram só uma pessoa. Também procuram o marido dela, que canta em eventos, e já
// pediram o contrato de um show dele. Por isso o que decide é o assunto; os nomes de Regras são só uma pista.

const ALUGUEL = /\b(alug\w+|anuncios?|site|fotograf\w+)\b/;
const DO_CARRO = /\b(carro|lafer|conversivel|fusca|alug\w+)\b/;
/** Quem contrata música fala de casamento, ensaio e evento, mas não é com a gente. */
const MUSICA = /\b(cantor[ae]?s?|cantar|canta|show|shows|banda|musicas?|musicos?|musical|repertorio|voz e violao|dupla|palco)\b/;

/** A conversa fala do nosso serviço? Música sem falar do carro não conta, mesmo que seja para um casamento. */
export function falaDoNosso(textos: string[]): boolean {
  const t = textos.map(plain).join("\n");
  if (DO_CARRO.test(t)) return true;
  if (MUSICA.test(t)) return false;
  return ALUGUEL.test(t) || falaDoServico(t);
}

/** A Margot já tratava a conversa como atendimento (pediu a data do casamento, falou de valor)? */
const EM_ATENDIMENTO = /\bdata d[oe] (seu |sua )?(casamento|ensaio)\b|\bonde sera a cerimonia\b|\br \d/;

/**
 * Lead é quem quer o carro: tem pedido, veio de anúncio, fala do nosso serviço, ou respondeu a perguntas do
 * atendimento sem repetir o assunto ("12/12, em Gramado"). Um "Oi" sozinho ou alguém procurando outra pessoa, não.
 */
export function conversaELead(c: { temPedido: boolean; veioDeAnuncio: boolean; recebidas: string[]; nossas: string[] }): boolean {
  if (c.temPedido || c.veioDeAnuncio || falaDoNosso(c.recebidas)) return true;
  const t = plain(c.recebidas.join("\n"));
  return !MUSICA.test(t) && c.nossas.some((n) => EM_ATENDIMENTO.test(plain(n)));
}

const DOCUMENTO = /\b(contratos?|recibos?|comprovantes?|nota fiscal|boletos?|segunda via)\b/;
/** "Quero um orçamento" é lead (botão do anúncio); "me manda o orçamento de novo" fala de um que já existiria. */
const ORCAMENTO_ANTIGO =
  /\b(aquele|meu|nosso) orcamento\b|\borcamento\b[^\n]{0,40}\b(de novo|novamente|outra vez|que (eu )?(pedi|fiz)|que voces? (mandou|mandaram|fez|fizeram|passou))\b/;

/** A pessoa pede ou manda um documento de algo já combinado (contrato, recibo, comprovante, orçamento antigo)? */
export function falaDeDocumento(textos: string[]): boolean {
  const t = textos.map(plain).join("\n");
  return DOCUMENTO.test(t) || ORCAMENTO_ANTIGO.test(t);
}

/** Linha de "Esta conversa" quando pedem um documento e não há pedido nosso: confirmar o assunto antes de tudo. */
export const AVISO_DOCUMENTO =
  "Atenção: a pessoa fala de um documento ou pagamento (contrato, orçamento, comprovante…), mas não há pedido nosso nesta conversa e ela ainda não falou do carro. Pode ser assunto de outra pessoa. Antes de qualquer coisa, pergunte se é sobre o aluguel do MP Lafer. Não prometa enviar, não avise a equipe e não registre comprovante até ela confirmar.";

/**
 * Quem a pessoa procura, entre os nomes de Regras: chama por ele ("Oi Fulana, tudo bem?") ou pergunta por ele
 * ("É a Fulana?"), sem falar do nosso serviço. Quem se apresenta com esse nome ("Aqui é a Fulana") não entra.
 */
export function quemProcura(textos: string[], nomes: string[]): string | null {
  const t = textos.map(plain);
  if (falaDoNosso(textos)) return null;
  const linhas = t.flatMap((x) => x.split("\n"));
  for (const original of nomes) {
    const nome = plain(original).replace(/\?/g, "");
    if (!nome) continue;
    const chama = new RegExp(`^(?:${SAUDACAO}[ ?]*)*${nome}\\b(?! (?:aqui|falando)\\b)`);
    const pergunta = new RegExp(
      `^(?:${SAUDACAO}[ ?]*)*(?:e|eh|seria|falo com|(?:estou |to )?falando com|(?:ess?e|este) (?:numero|whats|whatsapp|contato|telefone)(?: ainda)? (?:e|eh)) (?:a |o |da |do )?${nome}\\b[^\\n]*\\?`,
    );
    if (linhas.some((l) => chama.test(l) || pergunta.test(l))) return original;
  }
  return null;
}

/** O que a Margot lê em "Esta conversa" sobre o momento do contato. */
export function momentoDoContato(c: {
  firstContact: boolean;
  soCumprimentoAgora: boolean;
  soCumprimentoAntes: boolean;
  /** Já dá para saber que é sobre o carro (falaDoNosso, anúncio, pedido ou cliente). */
  assuntoClaro: boolean;
}): string {
  if (c.soCumprimentoAgora) {
    return c.firstContact
      ? "Primeiro contato: sim, e a pessoa só cumprimentou. Use a saudação curta do passo 1, sem descrever o serviço, sem site e sem perguntar a data."
      : "Primeiro contato: não. A pessoa só cumprimentou: responda curto, sem se apresentar de novo.";
  }
  const duvida = "O assunto não está claro: se a mensagem não mostrar que é sobre o carro, faça só a pergunta leve do passo 0, sem apresentação, sem site e sem data.";
  if (c.firstContact) {
    return c.assuntoClaro ? "Primeiro contato: sim. Siga o passo 1: saudação, apresentação, site e a primeira pergunta." : `Primeiro contato: sim. ${duvida}`;
  }
  if (c.soCumprimentoAntes) {
    return `Primeiro contato: não. Até aqui vocês só trocaram cumprimentos e você já disse o seu nome: não se apresente de novo. ${
      c.assuntoClaro ? "Agora é a hora da frase sobre o serviço, do site e da primeira pergunta do passo 1." : duvida
    }`;
  }
  return "Primeiro contato: não. Vocês já conversaram; não se apresente de novo.";
}

// ─── Nome do casal: pede uma vez ─────────────────────────────

/** A nossa mensagem pediu o nome do casal? ("nome completo" é do contrato e "nome do lugar" é do local: não contam.) */
export function pedeNome(texto: string): boolean {
  const frases = (texto ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[^.!?\n]+[.!?\n]?/g) ?? [];
  return frases.some(
    (f) =>
      /\bnomes?\b(?! (complet|d[oae] (lugar|local|igreja|capela|salao|hotel|vinicola|espaco)))/.test(f) &&
      (/\?\s*$/.test(f) || /\*[^*]*\bnomes?\b[^*]*\*/.test(f) || /\b(saber|diga|dizer|informe|informar|conte|contar|passe|passar|confirme|confirmar)\b/.test(f)),
  );
}

/** Linha de "Esta conversa" quando o nome já foi pedido: o código conta, para a Margot não insistir. */
export function avisoNomePedido(vezes: number, nomePerfil: string): string {
  if (vezes < 1) return "";
  const nome = nomePerfil.trim() || "Cliente do WhatsApp";
  return `Nome do casal: você já pediu ${vezes === 1 ? "uma vez" : `${vezes} vezes`}. Não peça de novo. Se a pessoa já disse, use; se não disse, siga sem ele: registre com "${nome}" e escreva "nome do casal a confirmar" no resumo.`;
}
