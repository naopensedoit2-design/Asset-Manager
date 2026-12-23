// O começo da conversa: a pessoa só cumprimentou, chamou a dona antiga do número ou já disse o que quer?
// Puro: testado em contato.test.ts. Casos de 12/2026: "Oi" recebia a apresentação inteira, e quem procurava a pessoa
// que usava este número antes recebia a pergunta da data do casamento (e contava como lead novo no resumo).
//
// Os nomes de quem usava o número ficam em Regras ("Nomes de quem usava este número antes"), nunca aqui: o repositório é público.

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

/** Palavras de quem pode ser cliente: com uma delas, quem responde é a Margot, mesmo que a pessoa erre o nome. */
const ASSUNTO_NOSSO =
  /\b(casamento|casar|casei|noiv[ao]s?|ensaio|pre ?wedding|wedding|cerimonia\w*|carro|lafer|conversivel|fusca|orcamentos?|alug\w+|fotograf\w+)\b/;

/**
 * A pessoa procura quem usava este número antes: chama por um dos nomes ("Oi Fulana, tudo bem?") ou pergunta por ela
 * ("É a Fulana?"), sem falar do nosso serviço. Quem se apresenta com esse nome ("Aqui é a Fulana") não entra.
 */
export function procuraDonaAntiga(textos: string[], nomes: string[]): boolean {
  const lista = nomes.map((n) => plain(n).replace(/\?/g, "")).filter(Boolean);
  if (!lista.length) return false;
  const todos = textos.map(plain);
  if (todos.some((t) => ASSUNTO_NOSSO.test(t))) return false;
  const nome = `(?:${lista.join("|")})`;
  const chama = new RegExp(`^(?:${SAUDACAO}[ ?]*)*${nome}\\b(?! (?:aqui|falando)\\b)`);
  const pergunta = new RegExp(
    `^(?:${SAUDACAO}[ ?]*)*(?:e|eh|seria|falo com|(?:estou |to )?falando com|(?:ess?e|este) (?:numero|whats|whatsapp|contato|telefone)(?: ainda)? (?:e|eh)) (?:a |o |da |do )?${nome}\\b[^\\n]*\\?`,
  );
  return todos.some((t) => t.split("\n").some((l) => chama.test(l) || pergunta.test(l)));
}

/** O que a Margot lê em "Esta conversa" sobre o momento do contato. */
export function momentoDoContato(c: { firstContact: boolean; soCumprimentoAgora: boolean; soCumprimentoAntes: boolean }): string {
  if (c.soCumprimentoAgora) {
    return c.firstContact
      ? "Primeiro contato: sim, e a pessoa só cumprimentou. Use a saudação curta do passo 1, sem descrever o serviço, sem site e sem perguntar a data."
      : "Primeiro contato: não. A pessoa só cumprimentou: responda curto, sem se apresentar de novo.";
  }
  if (c.firstContact) return "Primeiro contato: sim. Siga o passo 1: saudação, apresentação, site e a primeira pergunta. Se a pessoa só chamou por outro nome, sem dizer o assunto, use a saudação curta.";
  if (c.soCumprimentoAntes) {
    return "Primeiro contato: não. Até aqui vocês só trocaram cumprimentos e você já disse o seu nome: não se apresente de novo. Se a pessoa disse agora que quer casamento ou ensaio, é a hora da frase sobre o serviço, do site e da primeira pergunta do passo 1.";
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
