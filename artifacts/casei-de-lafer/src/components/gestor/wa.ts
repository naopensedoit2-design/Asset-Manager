// Tipos e utilidades compartilhados pelas telas de Conversas (WhatsApp da Margot).

export interface ConversationSummary {
  id: number;
  name: string;
  clientName: string | null;
  phone: string;
  waId: string;
  isOwner: boolean;
  paused: boolean;
  pausedUntil: string | null;
  windowOpen: boolean;
  unread: number;
  lastMessageAt: string | null;
  waiting: boolean;
  /** A pessoa escreveu por último (ou só recebeu o acolhimento automático) e ninguém respondeu. */
  clientWaiting?: boolean;
  /** A Margot chamou a nossa equipe (orçamento, "precisa de você") e o dono ainda não respondeu à pessoa. */
  team?: { since: string; reason: string } | null;
  /** Conversa ignorada: a Margot não responde, o dono não é avisado e nada conta como não lida. */
  ignored: boolean;
  /** Por que (manual, encaminhada, figurinha, video, contato, localizacao); vazio quando não está ignorada. */
  ignoredReason: string;
  /** Bloqueada no WhatsApp: a pessoa não consegue mais escrever. */
  blocked: boolean;
  /** Fixada à mão no topo da lista (a conversa do dono não precisa: é sempre a primeira). */
  pinned: boolean;
  pinOrder: number | null;
  /** Anúncio de clique para o WhatsApp de onde a pessoa veio (o primeiro); null quando não veio de anúncio. */
  ad: { id: string; headline: string; at: string | null } | null;
  /** A última mensagem é um aviso do WhatsApp sem conteúdo (enquete, "ver uma vez", chamada…). */
  onlyNotice: boolean;
  order: { id: number; status: string; statusLabel: string; eventDate: string | null } | null;
  last: { direction: string; author: string; type: string; text: string; status: string; at: string } | null;
}

const TZ = "America/Sao_Paulo";

export function whenLabel(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const day = (x: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(x);
  const today = day(new Date());
  const yesterday = day(new Date(Date.now() - 86_400_000));
  if (day(d) === today) return new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(d);
  if (day(d) === yesterday) return "ontem";
  return new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" }).format(d);
}

export interface Status {
  configurado: boolean;
  faltando: string[];
  dono: string | null;
}
