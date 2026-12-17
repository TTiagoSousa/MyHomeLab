import { WorkflowNode } from '../workflow.types';

/** Por omissão, uma hora marcada que passou há mais de 30 min (o MyHomeLab estava parado) salta. */
const DEFAULT_LATE_MINUTES = 30;

/**
 * O atraso máximo do "A uma hora" (`maxLateMinutes`, em minutos; 0 = corre sempre, à hora
 * que for). "Uma vez" nunca salta: não haveria outra.
 */
export function lateLimitMinutes(trigger: WorkflowNode | undefined) {
  const config = trigger?.config ?? {};
  if (config.mode !== 'schedule' || config.repeat === 'ONCE') return 0;
  const raw = config.maxLateMinutes;
  if (raw === undefined || raw === null || raw === '')
    return DEFAULT_LATE_MINUTES;
  const minutes = Number(raw);
  return Number.isFinite(minutes) && minutes > 0
    ? Math.min(1440, Math.round(minutes))
    : 0;
}

/**
 * A hora marcada já passou há mais do que o gatilho deixa (o backend estava parado ou a
 * atualizar): esta vez não corre e fica para a próxima. Devolve os minutos de atraso, ou
 * null quando corre.
 */
export function missedBy(
  trigger: WorkflowNode | undefined,
  scheduledFor: Date | null,
  now: Date,
): number | null {
  const limit = lateLimitMinutes(trigger);
  if (!limit || !scheduledFor) return null;
  const late = Math.floor((now.getTime() - scheduledFor.getTime()) / 60_000);
  return late > limit ? late : null;
}
