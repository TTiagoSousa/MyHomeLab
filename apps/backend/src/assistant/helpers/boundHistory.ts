/** Uma mensagem do histórico como vai para o modelo (o texto já com as notas). */
export interface HistoryEntry {
  role: 'user' | 'assistant';
  content: string;
}

/** O máximo de cada mensagem antiga que vai para o modelo. */
export const MESSAGE_CHARS = 4_000;
/** O máximo do histórico todo (sem contar a mensagem desta volta). */
export const HISTORY_CHARS = 40_000;

/**
 * As respostas que não são respostas (o erro gravado quando a equipa falhou, o "parei",
 * o "estou ocupado"): ficam no chat para ele ver, mas não vão para o modelo.
 */
const NOT_AN_ANSWER = /^(⚠️ Não consegui responder|⏹️ |⏳ )/u;

export const isFailedReply = (entry: HistoryEntry) =>
  entry.role === 'assistant' && NOT_AN_ANSWER.test(entry.content);

/** Corta uma mensagem comprida: o princípio e o fim, com a nota do que saiu. */
export function trimMessage(content: string, max = MESSAGE_CHARS): string {
  if (content.length <= max) return content;
  const tail = Math.floor(max / 4);
  const head = max - tail;
  return `${content.slice(0, head)}\n[… ${content.length - head - tail} caracteres cortados do histórico …]\n${content.slice(-tail)}`;
}

/**
 * O histórico que vai para o modelo, com teto: tira as respostas falhadas, corta cada
 * mensagem a `perMessage` e, se o todo passar de `total`, larga as mais antigas (com
 * uma nota no início a dizer quantas). A ordem fica a de sempre (a mais antiga
 * primeiro), para o princípio do pedido se repetir de volta para volta e a cache valer.
 */
export function boundHistory(
  entries: HistoryEntry[],
  perMessage = MESSAGE_CHARS,
  total = HISTORY_CHARS,
): HistoryEntry[] {
  const kept = entries
    .filter((entry) => !isFailedReply(entry))
    .map((entry) => ({
      ...entry,
      content: trimMessage(entry.content, perMessage),
    }));
  let size = 0;
  let start = kept.length;
  while (start > 0 && size + kept[start - 1].content.length <= total) {
    start -= 1;
    size += kept[start].content.length;
  }
  const window = kept.slice(start);
  return start > 0
    ? [
        {
          role: 'user',
          content: `[Nota do sistema: ${start} mensagens mais antigas desta conversa ficaram de fora por serem muitas; se precisares de alguma coisa delas, pergunta-lhe.]`,
        },
        ...window,
      ]
    : window;
}

/**
 * Onde começa a janela do histórico numa conversa com `count` mensagens: entre `min` e
 * `min + step - 1` mensagens, a começar num múltiplo de `step`. Assim o princípio do
 * pedido fica igual durante várias voltas (a cache vale) em vez de mudar a cada uma.
 */
export function windowStart(count: number, min = 20, step = 10): number {
  return Math.max(0, Math.floor((count - min) / step) * step);
}
