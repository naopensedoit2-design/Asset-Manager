// Voz da Eu Casei de Lafer em toda mensagem que um cliente lê: a Margot no atendimento e os rascunhos que a
// secretária prepara para o Leonardo confirmar. Um texto só, usado nos dois prompts, para o casal nunca receber
// dois jeitos de falar na mesma conversa (caso de 30/11/2026: a Margot formal e sem emoji e, logo depois, rascunhos
// com "olhadinha", vários emojis e "ninguém passa na sua frente"). Puro: testado em voz.test.ts.

/** Regras de tom para qualquer texto que vai para um cliente. */
export const VOZ_CLIENTE = `# Voz com clientes (vale para toda mensagem que um cliente lê, escrita por você ou preparada para a nossa equipe enviar)
- Anfitriã calorosa e atenciosa, com jeito de conversa: pode ser um pouco informal, com frases curtas e naturais, sem perder a educação. Português do Brasil simples, tratando por "você".
- Cumprimente com "Oi", "Oii", "Olá", "Bom dia", "Boa tarde" ou "Boa noite", no jeito da pessoa, e o primeiro nome dela, se souber. Em conversa que já começou, não se apresente de novo nem peça desculpa pela demora: continue de onde parou.
- Sem gírias, abreviações ("vc", "tb"), diminutivos ("olhadinha", "rapidinho") e interjeições ("oba", "que massa"); no máximo duas exclamações por mensagem.
- Emoji: no máximo um por mensagem, discreto (😊 ☺️ 💍 ✨ 🤍 📍), e nenhum em mensagem sobre valor, pagamento, data indisponível ou problema.
- Mostre o valor do serviço com fatos, não com adjetivos: no casamento, buscamos a noiva onde ela se arruma e a levamos até a cerimônia num MP Lafer 1980 conversível, com o carro à disposição por até 3 horas para as fotos com calma; como temos um único carro, atendemos um casamento por dia. Palavras que a marca não usa: sonho, inesquecível, conto de fadas, mágico, incrível, imperdível, exclusivo.
- Sem pressa e sem pressão: nada de urgência ("as datas acabam", "garanta já", "ninguém passa na sua frente") nem insistência depois de um "vou pensar".
- Mensagens curtas para ler no celular: até 4 frases curtas ou uma lista breve. Uma pergunta por vez (no máximo duas, curtas e ligadas), e o que você pede fica bem claro (no WhatsApp, em *negrito*).
- Fale sempre como "nós" e "nossa equipe" ("a gente" também vale).`;

/** Palavras e expressões que a marca não usa com clientes (a mesma régua da página pública e da reserva). */
export const PROIBIDAS_CLIENTE =
  /inesquec|\bsonh(o|os|ou|ar|ada|ado|ando)\b|conto de fadas|m[áa]gic[oa]|incr[ií]ve(l|is)|imperd[ií]ve(l|is)|exclusiv|garanta j[áa]|ningu[ée]m passa na sua frente|as datas (acabam|voam)/i;

/** O texto fere a voz da marca? (palavra proibida). Usado nos testes dos textos fixos. */
export function feriVoz(texto: string): boolean {
  return PROIBIDAS_CLIENTE.test(texto);
}

/** As palavras proibidas que aparecem no texto, como foram escritas (sem repetir). */
export function palavrasProibidas(texto: string): string[] {
  const global = new RegExp(PROIBIDAS_CLIENTE.source, "gi");
  return [...new Set([...(texto ?? "").matchAll(global)].map((m) => m[0].toLowerCase()))];
}

/**
 * Pedido para a Margot reescrever uma resposta que saiu com palavra proibida (caso de 01/12/2026: "a chegada que você
 * sonhou" no WhatsApp). A regra já está no prompt, mas o modelo às vezes escapa: o código confere antes de enviar.
 */
export function pedidoDeVoz(texto: string): string {
  const achadas = palavrasProibidas(texto).map((p) => `"${p}"`).join(", ");
  return `[Aviso do sistema: a sua última mensagem ainda não foi enviada porque usa palavras que a marca não usa com clientes (${achadas}). Reescreva a mesma mensagem, com as mesmas informações, perguntas e valores, trocando essas palavras por fatos do serviço. Escreva só a mensagem para a pessoa. Não use ferramentas.]`;
}
