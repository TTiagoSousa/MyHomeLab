import { parseTime } from 'src/agent-schedule/helpers/nextRunAt';
import { WorkflowSettings } from '../workflow.types';

/** Os minutos do dia em Lisboa. */
const lisbonMinutes = (date: Date) => {
  const [hour, minute] = date
    .toLocaleTimeString('en-GB', {
      timeZone: 'Europe/Lisbon',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    .split(':')
    .map(Number);
  return hour * 60 + minute;
};

/**
 * Está dentro das horas de silêncio do workflow (hora de Lisboa)? A janela pode passar a
 * meia-noite ("22:00" a "07:00"). Sem as duas horas, nunca.
 */
export function inQuietHours(settings: WorkflowSettings, now: Date): boolean {
  const from = parseTime(settings.quietFrom ?? null);
  const to = parseTime(settings.quietTo ?? null);
  if (!from || !to) return false;
  const start = from.hour * 60 + from.minute;
  const end = to.hour * 60 + to.minute;
  const current = lisbonMinutes(now);
  if (start === end) return false;
  return start < end
    ? current >= start && current < end
    : current >= start || current < end;
}
