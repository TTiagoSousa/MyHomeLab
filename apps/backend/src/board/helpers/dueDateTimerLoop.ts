import type { ColumnTimerRule } from './columnTimer';

/**
 * Segue a cadeia de timers «na data de fim» a partir de uma coluna e diz se ela volta a uma
 * coluna já vista (A → B → A). Uma tarefa atrasada numa cadeia destas saltava de coluna a cada
 * minuto, e cada entrada arranca os workflows e os disparos da coluna. Os timers com dias não
 * entram: esses só voltam a disparar ao fim de N dias.
 */
export function dueDateTimerLoop(
  startId: string,
  rules: Map<string, ColumnTimerRule>,
): string[] | null {
  const path = [startId];
  let current = rules.get(startId);
  while (current?.timerStateId && !current.timerDays) {
    const next = current.timerStateId;
    if (path.includes(next)) return [...path, next];
    path.push(next);
    current = rules.get(next);
  }
  return null;
}
