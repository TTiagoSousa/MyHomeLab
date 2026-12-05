/** A partir desta falha seguida, a próxima vez espera mais (backoff exponencial). */
export const BACKOFF_AFTER = 3;
/** Ao fim de tantas falhas seguidas, a tarefa pausa sozinha e avisa. */
export const AUTO_PAUSE_AFTER = 10;
/** O backoff nunca passa de um dia (ou do próprio intervalo, se for maior). */
const MAX_BACKOFF_MINUTES = 1440;

/**
 * A próxima vez depois de uma falha: até à 2.ª falha seguida fica a vez normal
 * (`planned`); a partir da 3.ª, espera 2, 4, 8… intervalos desde agora, no máximo um
 * dia (ou um intervalo, se for maior). Nunca antes da vez normal.
 */
export function cronBackoffNextRun(
  planned: Date,
  failCount: number,
  intervalMinutes: number,
  now = new Date(),
): Date {
  if (failCount < BACKOFF_AFTER || intervalMinutes <= 0) return planned;
  const factor = 2 ** (failCount - BACKOFF_AFTER + 1);
  const minutes = Math.min(
    intervalMinutes * factor,
    Math.max(intervalMinutes, MAX_BACKOFF_MINUTES),
  );
  const delayed = new Date(now.getTime() + minutes * 60_000);
  return delayed > planned ? delayed : planned;
}
