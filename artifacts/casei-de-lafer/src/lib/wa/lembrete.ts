// Lembrete automático para lead que parou de responder. Puro, sem banco: decide quem recebe e o texto.
// Só uma vez por conversa parada, dentro da janela de 24 h do WhatsApp e em horário comercial.

export interface ConversaParada {
  isOwner: boolean;
  ignored: boolean;
  paused: boolean;
  blocked: boolean;
  /** Última mensagem da pessoa. */
  lastInboundAt: Date | null;
  /** Última mensagem da conversa (qualquer lado). */
  last: { direction: string; author: string; kind: string; createdAt: Date } | null;
  /** Já houve lembrete depois da última mensagem da pessoa. */
  lembradoDepois: boolean;
  /** Pedido da conversa já fechado (reservado, confirmado, realizado) ou encerrado (perdido, cancelado). */
  pedidoFechado: boolean;
  /** A conversa fala de casamento, ensaio, data ou valor (ou já tem pedido, ou veio de um anúncio). */
  pareceLead: boolean;
  /** A nossa equipe deve uma resposta (situacao.ts): quem recebe o lembrete é o dono, não a cliente. */
  equipeDeve?: boolean;
}

const HORA = 3_600_000;

/** Hora local (0 a 23) no fuso do Brasil. */
export function horaLocal(now: Date, timeZone = "America/Sao_Paulo"): number {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone }).format(now));
}

/**
 * Manda o lembrete quando: nós respondemos por último (a Margot, ou o dono por uma mensagem que a secretária preparou),
 * a pessoa está quieta há pelo menos 4 h e a nossa última mensagem tem pelo menos 3 h, ainda faltam 30 min para fechar
 * a janela de 24 h, é entre 9h e 21h, e ainda não houve lembrete. Se quem deve a resposta é a nossa equipe, a cliente
 * não recebe lembrete (ela está esperando a gente): quem é lembrado é o dono (lembrete-service.ts).
 */
export function precisaLembrete(c: ConversaParada, now: Date): boolean {
  if (c.isOwner || c.ignored || c.paused || c.blocked || c.pedidoFechado || !c.pareceLead || c.equipeDeve) return false;
  if (!c.lastInboundAt || !c.last || c.lembradoDepois) return false;
  // Mensagem do dono pelo painel pausa a Margot (paused); a que a secretária mandou em nome dele ("pelo_leonardo"), não.
  const nossa = c.last.author === "margot" || (c.last.author === "leonardo" && c.last.kind === "pelo_leonardo");
  if (c.last.direction !== "out" || !nossa || c.last.kind === "lembrete") return false;
  // Resposta nossa que saiu há pouco (ex.: o dono respondeu 8 h depois) não ganha lembrete logo em seguida.
  if (now.getTime() - c.last.createdAt.getTime() < 3 * HORA) return false;
  const quieta = now.getTime() - c.lastInboundAt.getTime();
  if (quieta < 4 * HORA || quieta > 23.5 * HORA) return false;
  const h = horaLocal(now);
  return h >= 9 && h < 21;
}

// Palavras que mostram interesse no serviço. "Valor" ou "preço" sozinhos não bastam: "qual o valor da progressiva?"
// é engano, não lead.
// "Quero um orçamento" é a mensagem pronta do botão do anúncio: é lead (caso de 01/12/2026, sem lembrete).
const SERVICO = /\b(casamento|casar|casei|noiv[ao]s?|ensaio|pre[\s-]?wedding|lafer|carro|cerimonia|cerimonialista|igreja|capela|chegada|datas? livres?|mp|orcamentos?)\b/;

const plain = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** A mensagem da pessoa fala de casamento, ensaio ou do carro? */
export function falaDoServico(text: string): boolean {
  return SERVICO.test(plain(text));
}

/**
 * O que a nossa última mensagem pediu, em negrito (a Margot destaca assim o que pede: "*qual é a data do casamento*").
 * Só pedidos: frases que começam como pergunta ou como "o/a ...", sem número (data e valor em negrito não são pedido).
 */
export function pedidosEmDestaque(texto: string): string[] {
  const achados = [...(texto ?? "").matchAll(/\*([^*\n]{4,90})\*/g)].map((m) => m[1].trim().replace(/[?.!:]+$/, ""));
  const pedido = /^(qual|quais|onde|em qu(e|al)|que hor|quando|como|o |a |os |as |seu |sua )/i;
  return [...new Set(achados.filter((t) => pedido.test(t) && !/\d|R\$|partir de/i.test(t)))].slice(0, 2);
}

/**
 * Lembrete para quem parou de responder. Retoma o que ficou pedido (em negrito, como na conversa) em vez de oferecer
 * "outra data" ou "a proposta" sem contexto (caso de 01/12/2026: a data estava livre e a proposta dependia da equipe).
 * O nome do casal, e o que já tinha sido pedido em mensagem anterior, não voltam no lembrete: seria insistir (12/2026).
 */
export function textoLembrete(nome: string, ultimaNossa = "", anteriores: string[] = []): string {
  const first = nome.trim().split(/\s|&/)[0];
  const ola = `Olá${first ? `, ${first}` : ""}.`;
  const jaPedidos = new Set(anteriores.flatMap(pedidosEmDestaque).map(plain));
  const pedidos = pedidosEmDestaque(ultimaNossa).filter((p) => !/\bnomes?\b/i.test(p) && !jaPedidos.has(plain(p)));
  if (pedidos.length) {
    const lista = pedidos.map((p) => `*${p.charAt(0).toLowerCase()}${p.slice(1)}*`).join(" e ");
    return `${ola} Para seguirmos com a sua proposta, só preciso saber ${lista}. Assim que puder, é só me contar por aqui.`;
  }
  return `${ola} Sigo à disposição para preparar a sua proposta. Se tiver qualquer dúvida sobre o carro ou sobre como funciona, é só me chamar por aqui.`;
}
