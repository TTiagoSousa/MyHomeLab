/**
 * Uma reposição nunca demora isto (mesmo um backup grande): "running" mais antigo é um
 * restore.sh que foi cortado (reinício do CT, falta de luz) e nunca escreveu o fim.
 */
export const STALE_RESTORE_MS = 3 * 60 * 60_000;

/** A reposição está marcada "running" há mais do que é possível: ficou presa. */
export function staleRestore(
  state: string | undefined,
  startedAt: string | null | undefined,
  now: number = Date.now(),
): boolean {
  if (state !== 'running') return false;
  // Sem hora de início não se sabe há quanto tempo: conta como presa.
  if (!startedAt) return true;
  const started = new Date(startedAt).getTime();
  return Number.isNaN(started) || now - started > STALE_RESTORE_MS;
}
