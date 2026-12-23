// A Margot não pode dizer que uma data está livre sem ter conferido a agenda. Puro: testado em data-livre.test.ts.
//
// Caso de 12/2026: num pedido para outro tipo de evento, ela disse que a data estava livre, só depois conferiu e teve
// que se corrigir. A regra já estava no prompt; agora customer.ts confere cada resposta antes de enviar.

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[*_]/g, "");

const DATA = "(?:datas?|dias?|agenda|sabado|domingo|(?:segunda|terca|quarta|quinta|sexta)(?:-feira)?|\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?)";
const LIVRE = "(?:livres?|disponive(?:l|is)|disponibilidade)";
const AFIRMA = [new RegExp(`\\b${DATA}\\b[^\\n]{0,60}\\b${LIVRE}\\b`), new RegExp(`\\b${LIVRE}\\b[^\\n]{0,30}\\b${DATA}\\b`)];
// Antes de "livre": condição, conferência ainda por fazer ou negação. Não é afirmar que a data está livre.
const NAO_AFIRMA =
  /\b(se|caso|conferir|confiro|conferindo|verificar|verifico|verificando|consultar|consulto|checar|ver|saber|confirmar|sem|outras?|qual|quais)\b|\bnao (esta|temos|ha|fica|segue|ficou)\b/;
/** "O traje de chofer está disponível no dia": fala do motorista, não da data. */
const OUTRO_ASSUNTO = /\b(traje|chofer|motorista)\b/;

function afirma(frase: string): boolean {
  if (frase.trim().endsWith("?") || OUTRO_ASSUNTO.test(frase) || !AFIRMA.some((r) => r.test(frase))) return false;
  const livre = [...frase.matchAll(new RegExp(`\\b${LIVRE}\\b`, "g"))];
  return livre.some((m) => !NAO_AFIRMA.test(frase.slice(0, m.index)));
}

/** A resposta afirma à pessoa que a data está livre? */
export function afirmaDataLivre(texto: string): boolean {
  const frases = fold(texto ?? "").match(/[^.!?\n]+[.!?\n]?/g) ?? [];
  return frases.some(afirma);
}

/** O que vai para a Margot quando ela afirmou a data sem uma consulta que dissesse "livre". */
export const LEMBRETE_DATA =
  "[sistema] Sua resposta ainda não foi enviada: ela diz que a data está livre, mas verificar_data não devolveu \"livre\" nesta resposta. " +
  "Chame verificar_data agora com a data da pessoa e escreva a mensagem de acordo com o resultado, como se fosse a primeira resposta, sem falar deste aviso. " +
  "Se não houver uma data completa, não fale de disponibilidade: peça a data.";

/** Se mesmo assim ela insistir, a pessoa recebe isto e o dono é avisado. */
export const DATA_TEXTO_SEGURO =
  "Obrigada por nos contar a data. Antes de confirmar a disponibilidade, a nossa equipe confere a agenda e responde por aqui mesmo.";
