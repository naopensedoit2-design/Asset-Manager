// Faixas de preço por região (decisão do dono em 02/12/2026). Puro: testado em regiao.test.ts.
//
// Cada região com preço próprio é um adicional em Regras cujo nome começa com "Região" e diz o serviço entre
// parênteses: "Região: Litoral Norte (Carro da Noiva)", "Região de Caxias (Ensaio Pré-Wedding)". No orçamento e no
// Termo, o casal não vê "adicional de região": o valor da região entra no próprio serviço, que aparece como
// "Carro da Noiva · Litoral Norte". As cidades de cada região ficam em Regras → Área de atendimento, nunca no código.

import type { QuoteItem } from "./rules.ts";

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** O item é uma faixa de região? Devolve a região e o serviço a que ela se aplica. */
export function faixaDeRegiao(nome: string): { regiao: string; servico: string } | null {
  const m = /^\s*regi[aã]o\s*(?::|-|–|de|do|da)?\s*(.+?)\s*\(([^)]+)\)\s*$/i.exec(nome);
  if (!m) return null;
  const regiao = m[1].trim();
  const servico = m[2].trim();
  return regiao && servico ? { regiao, servico } : null;
}

/** Junta cada faixa de região ao serviço dela (nome "Serviço · Região", valor somado). O total não muda. */
export function itensParaOCasal<T extends QuoteItem>(itens: readonly T[]): T[] {
  const saida = itens.map((i) => ({ ...i }));
  const usados = new Set<number>();
  saida.forEach((item, idx) => {
    const faixa = faixaDeRegiao(item.name);
    if (!faixa) return;
    const alvo = norm(faixa.servico);
    const principal = saida.findIndex(
      (o, j) => j !== idx && !usados.has(j) && !faixaDeRegiao(o.name) && (norm(o.name).includes(alvo) || alvo.includes(norm(o.name))),
    );
    if (principal < 0) return;
    saida[principal].priceCents += item.priceCents;
    saida[principal].name = `${saida[principal].name} · ${faixa.regiao}`;
    usados.add(idx);
  });
  return saida.filter((_, i) => !usados.has(i));
}
