// Busca de conversa pelo nome, como o Leonardo fala ou dita: sem acento e sem diferença de maiúscula.
// O WhatsApp costuma guardar "Debora" (sem acento) e quem dita diz "Débora": a busca antiga (ILIKE) não achava.

export const semAcento = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export interface ContatoComNome {
  name: string | null;
  /** Nome do cliente do painel, quando a conversa já está ligada a um (ex.: "Débora e Deividi"). */
  clientName?: string | null;
}

/** Primeiro contato (a lista deve vir da mais recente para a mais antiga) cujo nome de perfil ou de cliente contém a busca. */
export function contatoPorNome<T extends ContatoComNome>(contatos: T[], busca: string): T | null {
  const alvo = semAcento(busca);
  if (!alvo) return null;
  return contatos.find((c) => semAcento(c.name ?? "").includes(alvo) || semAcento(c.clientName ?? "").includes(alvo)) ?? null;
}
