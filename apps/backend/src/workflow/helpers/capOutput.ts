import { capValue, sizeOf } from './capValue';

/** O tamanho máximo do que um passo guarda (em caracteres de JSON). */
export const MAX_OUTPUT = 200_000;
/** Um campo sozinho nunca passa disto. */
const FIELD_MAX = 60_000;
/**
 * O que fica guardado de um passo: inteiro se for pequeno; se não, cada campo cortado sem
 * mudar de forma (as listas ficam com os primeiros itens) e a marca "cortado" com o
 * tamanho original e as listas que ficaram mais curtas. O motor usa este mesmo objeto
 * para os passos seguintes, por isso os dados são iguais depois de um Esperar ou reinício.
 */
export function capOutput(
  output: Record<string, unknown>,
): Record<string, unknown> {
  const size = sizeOf(output);
  if (size <= MAX_OUTPUT) return output;
  const entries = Object.entries(output);
  const share = Math.max(
    2_000,
    Math.min(FIELD_MAX, Math.floor(MAX_OUTPUT / Math.max(1, entries.length))),
  );
  const kept: Record<string, unknown> = {};
  const lists: Record<string, { kept: number; total: number }> = {};
  for (const [key, value] of entries) {
    const capped = capValue(value, share);
    kept[key] = capped;
    if (
      Array.isArray(value) &&
      Array.isArray(capped) &&
      capped.length < value.length
    ) {
      lists[key] = { kept: capped.length, total: value.length };
    }
  }
  return {
    ...kept,
    cortado: true,
    tamanho: size,
    ...(Object.keys(lists).length ? { listasCortadas: lists } : {}),
  };
}
