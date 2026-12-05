/** Preço aproximado por milhão de tokens, em dólares: entrada, saída, cache lida, cache escrita. */
const PRICES: { match: RegExp; price: [number, number, number, number] }[] = [
  { match: /opus-5-5/i, price: [4, 20, 0.2, 5] },
  { match: /opus/i, price: [5, 25, 0.5, 6.25] },
  { match: /haiku/i, price: [1, 5, 0.1, 1.25] },
  { match: /./, price: [3, 15, 0.3, 3.75] },
];
const EURO_PER_DOLLAR = 0.92;

/** O custo estimado (em euros) de uns tokens num modelo. */
export function estimateCost(
  model: string,
  row: {
    tokensIn: number;
    tokensOut: number;
    cacheRead: number;
    cacheWrite: number;
  },
) {
  const [input, output, read, write] = PRICES.find((item) =>
    item.match.test(model),
  )!.price;
  const dollars =
    (row.tokensIn * input +
      row.tokensOut * output +
      row.cacheRead * read +
      row.cacheWrite * write) /
    1_000_000;
  return dollars * EURO_PER_DOLLAR;
}
