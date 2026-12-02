// Arquivo que o dono manda pelo painel (Conversas → 📎) para a pessoa, pelo número da Margot. Puro: testado em anexo.test.ts.
//
// Só PDF, JPG e PNG: é o que o casal abre no celular sem susto (orçamento, Termo, foto do carro). O tipo é conferido
// pelo começo do arquivo, não pelo nome nem pelo tipo que o navegador informa: um arquivo renomeado para ".pdf" não
// sai como PDF. O limite é de 4 MB porque a Vercel recusa requisição acima de 4,5 MB (a Meta aceita bem mais:
// 100 MB para documento e 5 MB para imagem).

export const ANEXO_MAX_BYTES = 4 * 1024 * 1024;
/** Limite da legenda de documento e imagem na Meta. */
export const LEGENDA_MAX = 1024;
/** O que o seletor de arquivos do painel oferece. */
export const ANEXO_ACEITOS = "application/pdf,image/jpeg,image/png";

export type AnexoMime = "application/pdf" | "image/jpeg" | "image/png";
export interface Anexo {
  /** Como vai para o WhatsApp: documento (PDF) ou imagem (foto). */
  tipo: "document" | "image";
  mime: AnexoMime;
  /** Nome que a pessoa vê no WhatsApp. */
  nome: string;
}
export type ConferenciaAnexo = { ok: true; anexo: Anexo } | { ok: false; erro: string };

const EXTENSAO: Record<AnexoMime, string> = { "application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png" };
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPG = [0xff, 0xd8, 0xff];

const comeca = (b: Uint8Array, assinatura: number[], em = 0) => assinatura.every((x, i) => b[em + i] === x);

/** Qual arquivo é, pelos primeiros bytes. O PDF pode trazer alguns bytes antes do "%PDF-" (a norma tolera até 1.024). */
export function tipoPeloConteudo(inicio: Uint8Array): AnexoMime | null {
  if (comeca(inicio, PNG)) return "image/png";
  if (comeca(inicio, JPG)) return "image/jpeg";
  const limite = Math.min(inicio.length, 1024) - PDF.length;
  for (let i = 0; i <= limite; i++) if (comeca(inicio, PDF, i)) return "application/pdf";
  return null;
}

/** Nome que a pessoa vê: sem pastas nem caracteres de controle, até 100 caracteres e com a extensão do tipo real. */
export function nomeDoArquivo(nome: string, mime: AnexoMime): string {
  const base = (nome.split(/[\\/]/).pop() ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.(pdf|jpe?g|png|heic|heif|webp)$/i, "")
    .trim();
  const ext = EXTENSAO[mime];
  return (base || "arquivo").slice(0, 100 - ext.length).trim() + ext;
}

/** "1,1 MB", "820 KB": tamanho para o dono ler no painel. */
export function tamanhoLegivel(bytes: number): string {
  const n = (v: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(v);
  if (bytes >= 1024 * 1024) return `${n(bytes / (1024 * 1024))} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Confere o arquivo antes de subir para a Meta. `inicio` = primeiros bytes (1.024 bastam). */
export function conferirAnexo(arquivo: { nome: string; tamanho: number; inicio: Uint8Array }): ConferenciaAnexo {
  if (arquivo.tamanho <= 0) return { ok: false, erro: "O arquivo está vazio." };
  if (arquivo.tamanho > ANEXO_MAX_BYTES) {
    return { ok: false, erro: `O arquivo tem ${tamanhoLegivel(arquivo.tamanho)}, e o limite é de 4 MB. Diminua o PDF ou a foto e tente de novo.` };
  }
  const mime = tipoPeloConteudo(arquivo.inicio);
  if (!mime) return { ok: false, erro: "Por aqui dá para mandar PDF, JPG ou PNG." };
  return { ok: true, anexo: { tipo: mime === "application/pdf" ? "document" : "image", mime, nome: nomeDoArquivo(arquivo.nome, mime) } };
}

/** A legenda vai junto do arquivo, no mesmo balão do WhatsApp. */
export function conferirLegenda(texto: string): { ok: true; legenda: string } | { ok: false; erro: string } {
  const legenda = texto.trim();
  if (legenda.length > LEGENDA_MAX) {
    return {
      ok: false,
      erro: `A legenda do arquivo vai até ${LEGENDA_MAX} caracteres (esta tem ${legenda.length}). Mande o texto longo numa mensagem separada.`,
    };
  }
  return { ok: true, legenda };
}
