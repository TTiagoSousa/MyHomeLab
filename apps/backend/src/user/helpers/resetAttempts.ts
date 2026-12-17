/**
 * O travão do «Repor tudo»: 5 palavras-passe erradas em 15 minutos bloqueiam o reset desse
 * utilizador até a janela passar. Sem ele, uma sessão roubada servia para adivinhar a
 * palavra-passe sem limite, e a tentativa certa apagava tudo. Fica em memória (um só
 * processo), como o travão do login.
 */
const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60_000;

const failures = new Map<string, number[]>();

const recent = (userId: string, now: number) =>
  (failures.get(userId) ?? []).filter((at) => now - at < WINDOW_MS);

/** Os minutos que faltam para poder tentar outra vez (0 = pode). */
export function resetWaitMinutes(userId: string, now = Date.now()): number {
  const list = recent(userId, now);
  if (list.length < MAX_FAILURES) return 0;
  const releasedAt = list[list.length - MAX_FAILURES] + WINDOW_MS;
  return Math.max(1, Math.ceil((releasedAt - now) / 60_000));
}

export function recordResetFailure(userId: string, now = Date.now()) {
  const list = [...recent(userId, now), now];
  if (list.length) failures.set(userId, list);
  for (const [key, times] of failures) {
    if (!times.some((at) => now - at < WINDOW_MS)) failures.delete(key);
  }
}

export function clearResetFailures(userId: string) {
  failures.delete(userId);
}
