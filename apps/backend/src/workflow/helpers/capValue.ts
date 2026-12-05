/** Um item de uma lista nunca passa disto. */
const ITEM_MAX = 12_000;

export const sizeOf = (value: unknown) => JSON.stringify(value ?? null).length;

/**
 * Um valor dentro do orçamento, sem mudar de forma: um texto fica cortado com "…", uma
 * lista fica com os primeiros itens (cada um também cortado), um objeto corta cada campo.
 * Assim uma lista continua a ser uma lista (o "Para cada" e o "Filtrar" continuam a lê-la).
 */
export function capValue(value: unknown, budget: number): unknown {
  if (sizeOf(value) <= budget) return value;
  if (typeof value === 'string')
    return `${value.slice(0, Math.max(0, budget - 3))}…`;
  if (Array.isArray(value)) {
    const kept: unknown[] = [];
    let used = 2;
    for (const item of value) {
      const capped = capValue(item, Math.min(ITEM_MAX, budget));
      const size = sizeOf(capped) + 1;
      if (used + size > budget) break;
      kept.push(capped);
      used += size;
    }
    return kept;
  }
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>);
    const share = Math.max(
      200,
      Math.floor(budget / Math.max(1, entries.length)),
    );
    return Object.fromEntries(
      entries.map(([key, item]) => [key, capValue(item, share)]),
    );
  }
  return value;
}
