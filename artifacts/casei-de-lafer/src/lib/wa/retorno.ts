// A Margot não pode prometer a uma cliente o retorno da nossa equipe sem que a equipe tenha sido avisada.
//
// Caso de 01/12/2026 (21h41): com a ficha completa, a Margot escreveu "a nossa equipe o confirma e responde
// pessoalmente por aqui mesmo", mas não chamou encaminhar_para_equipe. Nenhum aviso chegou ao dono, a conversa não
// apareceu em Hoje (a última mensagem era da Margot) e a cliente ficou esperando o valor.
//
// Regra pura para achar a promessa. customer.ts devolve a resposta à Margot com LEMBRETE_AVISO (para ela chamar a
// ferramenta ou pedir o que falta) e, se ainda assim não houver aviso, o próprio código avisa o dono.
// Testada em retorno.test.ts.

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ");

// Um trecho sem ponto final entre as partes (até ~60 letras): "a nossa equipe ... responde ... por aqui".
const PERTO = "[^.!?\\n]{0,60}";

const PROMESSAS: RegExp[] = [
  // "Já avisei a nossa equipe", "já passei para a equipe", "acabei de encaminhar à equipe".
  new RegExp(`\\b(ja|acabei de) (avisei|avisar|passei|passar|encaminhei|encaminhar|informei|informar|acionei|acionar|repassei|repassar)\\b${PERTO}\\bequipe\\b`),
  // "A equipe já foi avisada", "nossa equipe já está ciente".
  new RegExp(`\\bequipe\\b${PERTO}\\b(ja )?(foi|esta|ficou) (avisada|informada|acionada|ciente)\\b`),
  // "Vou avisar a nossa equipe", "vou passar para a equipe".
  new RegExp(`\\b(vou|irei) (avisar|passar|encaminhar|repassar|levar)\\b${PERTO}\\bequipe\\b`),
  // "... e responde pessoalmente".
  /\bresponde(ra|rao)? pessoalmente\b/,
  // "A nossa equipe confirma o valor e te responde por aqui", "a equipe envia a proposta em breve".
  new RegExp(
    `\\bequipe\\b${PERTO}\\b(confirma|responde|retorna|envia|manda|passa|calcula|entra em contato)\\b${PERTO}\\b(por aqui|pessoalmente|em breve|assim que|ainda hoje|logo mais|em seguida|nas proximas horas)\\b`,
  ),
  // "A nossa equipe vai confirmar / vai te responder / vai enviar a proposta".
  new RegExp(`\\bequipe\\b${PERTO}\\bvai (te )?(confirmar|responder|retornar|enviar|mandar|passar|calcular|entrar em contato)\\b`),
];

/** O texto promete à cliente um retorno (ou um aviso já feito) da nossa equipe? */
export function prometeRetornoDaEquipe(texto: string): boolean {
  const t = fold(texto);
  if (!t.includes("equipe") && !t.includes("pessoalmente")) return false;
  return PROMESSAS.some((r) => r.test(t));
}

/** O que vai para a Margot quando ela prometeu o retorno da equipe e nenhum aviso saiu nesta resposta. */
export const LEMBRETE_AVISO =
  "[sistema] Sua resposta diz à pessoa que a nossa equipe já foi avisada ou que vai confirmar, enviar ou responder, mas nenhum aviso saiu: você não chamou encaminhar_para_equipe com sucesso nesta resposta, então ninguém da equipe sabe. " +
  'Se a ficha do orçamento estiver completa (data, serviço, local exato da cerimônia, onde a noiva se arruma, horário e nome do casal), chame encaminhar_para_equipe agora, com tipo "valor_distancia" e todos os campos. ' +
  "Se for outro assunto que a equipe precisa resolver, chame encaminhar_para_equipe com o motivo. Se faltar algum dado, não prometa retorno da equipe: peça só o que falta, em negrito. " +
  "Depois escreva a mensagem para a pessoa como se fosse a primeira resposta, sem falar deste aviso.";

export interface PromessaSemAviso {
  nome: string;
  telefone: string;
  pedido: number | null;
  /** O que a pessoa escreveu por último (uma ou mais mensagens). */
  falaDaPessoa: string;
  /** O que a Margot respondeu (a promessa). */
  resposta: string;
}

const corta = (t: string, n: number) => {
  const s = t.replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
};

/**
 * Aviso que o próprio código manda ao dono quando a Margot prometeu o retorno e, mesmo lembrada, não avisou.
 * Melhor um aviso a mais do que uma cliente esperando sem ninguém saber.
 */
export function avisoDaPromessa(p: PromessaSemAviso): { text: string; summary: string; motivo: string } {
  const motivo = "a Margot disse que a nossa equipe responde por aqui";
  const text = [
    `🙋 ${p.nome} (${p.telefone}${p.pedido ? ` · pedido #${p.pedido}` : ""}) espera a nossa equipe.`,
    `A Margot respondeu que a equipe dá o retorno por aqui, mas não montou o aviso com a ficha. Confira a conversa.`,
    p.falaDaPessoa ? `💬 Cliente: “${corta(p.falaDaPessoa, 220)}”` : "",
    `🤖 Margot: “${corta(p.resposta, 220)}”`,
  ]
    .filter(Boolean)
    .join("\n");
  return { text, summary: `${p.nome} espera a nossa equipe: ${corta(p.falaDaPessoa || p.resposta, 120)}`, motivo };
}
