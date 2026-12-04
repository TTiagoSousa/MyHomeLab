/** O tamanho máximo do que um passo guarda (em caracteres de JSON). */
const MAX_OUTPUT = 200_000;

/**
 * O que fica guardado de um passo: inteiro se for pequeno; se não, os campos curtos e uma
 * marca "cortado" (100 emails com o texto todo davam quase 1 MB por passo).
 */
export function capOutput(
  output: Record<string, unknown>,
): Record<string, unknown> {
  const size = JSON.stringify(output).length;
  if (size <= MAX_OUTPUT) return output;
  const kept: Record<string, unknown> = { cortado: true, tamanho: size };
  for (const [key, value] of Object.entries(output)) {
    const text = JSON.stringify(value);
    kept[key] = text.length <= 20_000 ? value : `${text.slice(0, 20_000)}…`;
  }
  return kept;
}
