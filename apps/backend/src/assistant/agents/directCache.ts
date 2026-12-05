/**
 * O que os MCP diretos (TREK, openGym, Google…) vão buscar antes de cada corrida — os
 * tokens e as listas de ferramentas — guardado por pouco tempo. Uma volta com o chefe e
 * três subagentes fazia o mesmo pedido à rede quatro vezes. Só se guarda o que deu
 * resultado: uma app por ligar ou em baixo volta a ver-se na corrida seguinte.
 */
export const DIRECT_TTL_MS = 5 * 60_000;

const entries = new Map<string, { at: number; value: Promise<unknown> }>();

export function cachedDirect<T>(
  key: string,
  load: () => Promise<T | null>,
  now = Date.now(),
): Promise<T | null> {
  const hit = entries.get(key);
  if (hit && now - hit.at < DIRECT_TTL_MS) return hit.value as Promise<T>;
  const value = load();
  entries.set(key, { at: now, value });
  // Nada guardado quando falha ou não há nada: a próxima corrida tenta de novo.
  const forget = () => {
    if (entries.get(key)?.value === value) entries.delete(key);
  };
  value.then((result) => {
    if (result === null || result === undefined) forget();
  }, forget);
  for (const [other, entry] of entries) {
    if (now - entry.at >= DIRECT_TTL_MS) entries.delete(other);
  }
  return value;
}
