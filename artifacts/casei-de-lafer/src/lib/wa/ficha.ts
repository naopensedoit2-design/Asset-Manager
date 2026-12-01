// Quando a Margot pode avisar o dono de um "valor por distância". Puro: testado em ficha.test.ts.
//
// O dono calcula o valor final pela distância e precisa da ficha inteira: data, local exato da cerimônia, onde a
// noiva se arruma, horário, serviço e nome do casal. Caso de 30/11/2026: a Margot avisou "precisa de você" só com a
// cidade e a data, e ainda faltavam quatro dados. Agora, enquanto faltar algo, a ferramenta não avisa: devolve à
// Margot o que falta, para ela continuar pedindo (em negrito). Outros motivos (desconto, reclamação, parceria) avisam
// na hora, como antes.

export interface Ficha {
  data?: string;
  servico?: string;
  cidade?: string;
  local_cerimonia?: string;
  onde_se_arruma?: string;
  horario?: string;
  nome_casal?: string;
}

/** Campos na ordem em que aparecem no aviso e no que falta, com o nome que a Margot usa com a cliente. */
export const CAMPOS_FICHA: { campo: keyof Ficha; rotulo: string; pedir: string }[] = [
  { campo: "data", rotulo: "Data", pedir: "a data do casamento" },
  { campo: "servico", rotulo: "Serviço", pedir: "o serviço" },
  { campo: "local_cerimonia", rotulo: "Cerimônia", pedir: "o local exato da cerimônia" },
  { campo: "onde_se_arruma", rotulo: "Noiva se arruma em", pedir: "onde a noiva vai se arrumar" },
  { campo: "horario", rotulo: "Horário", pedir: "o horário da cerimônia" },
  { campo: "nome_casal", rotulo: "Casal", pedir: "o nome do casal" },
];

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Respostas que não dizem nada: "não sei", "a definir", "?"… */
const VAZIO = /^(nao sei( ainda)?|a definir|indefinido|ainda nao sei|sem( local)?|nenhum|nada|pendente|falta|nao informado|n a|na)$/;

function preenchido(v: string | undefined): boolean {
  const n = norm(String(v ?? ""));
  return n.length > 0 && !VAZIO.test(n);
}

/**
 * O local da cerimônia é "exato" quando diz mais do que a cidade: nome do lugar (igreja, vinícola, salão) ou
 * endereço. "Tramandaí" sozinho, ou "Igreja em Tramandaí" sem nome, não basta para calcular o trajeto.
 */
export function localExato(local: string | undefined, cidade?: string): boolean {
  if (!preenchido(local)) return false;
  let n = norm(String(local));
  const c = norm(String(cidade ?? ""));
  if (c) n = n.replace(new RegExp(`\\b${c}\\b`, "g"), " ");
  // Tira palavras que não identificam o lugar; se sobrar um nome (ou endereço), é exato.
  const resto = n
    .replace(/\b(rs|centro|cidade|em|no|na|de|do|da|dos|das|perto|proximo|regiao|interior|zona|rural)\b/g, " ")
    .replace(/\b(igreja|capela|salao|espaco|local|cerimonia|casamento|evento|festa)\b/g, " ")
    .replace(/\s+/g, "");
  return resto.length >= 3;
}

/** O que ainda falta na ficha, na ordem de CAMPOS_FICHA (vazio = pode avisar o dono). */
export function faltandoNaFicha(f: Ficha): (typeof CAMPOS_FICHA)[number][] {
  return CAMPOS_FICHA.filter(({ campo }) =>
    campo === "local_cerimonia" ? !localExato(f.local_cerimonia, f.cidade) : !preenchido(f[campo]),
  );
}

/** O motivo fala de valor por distância (a Margot às vezes não marca o tipo). */
export function falaDeDistancia(motivo: string): boolean {
  const n = norm(motivo);
  return /\bdistancia\b|\bdeslocamento\b|\bvalor final\b|fora da regiao|fora da serra/.test(n);
}

/** Instrução à Margot quando ainda falta algo: não avisa ninguém e pede o que falta em negrito. */
export function instrucaoFaltando(faltam: (typeof CAMPOS_FICHA)[number][]): string {
  const itens = faltam.map((f) => `*${f.pedir}*`);
  const lista = itens.length === 1 ? itens[0] : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
  return (
    `Ainda NÃO avisei a equipe: para calcular o valor por distância ela precisa da ficha completa. Falta: ${lista}. ` +
    "Continue a conversa pedindo só o que falta (no máximo dois itens por mensagem), cada informação pedida em *negrito*, " +
    "sem dizer que a equipe foi avisada. Quando tiver tudo, chame encaminhar_para_equipe de novo com a ficha inteira."
  );
}

/** Linhas da ficha para o aviso ao dono. */
export function linhasFicha(f: Ficha): string {
  const linhas = CAMPOS_FICHA.map(({ campo, rotulo }) => {
    const v = String(f[campo] ?? "").trim();
    const extra = campo === "local_cerimonia" && f.cidade?.trim() && !norm(v).includes(norm(f.cidade)) ? ` (${f.cidade.trim()})` : "";
    return v ? `• ${rotulo}: ${v.slice(0, 120)}${extra}` : "";
  }).filter(Boolean);
  return linhas.join("\n");
}
