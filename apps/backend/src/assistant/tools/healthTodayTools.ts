import type { HealthServices } from './healthTools';
import { localToday } from 'src/health/helpers/localToday';
import { lisbonInstant } from 'src/health/helpers/medicationSchedule';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/**
 * O dia de saúde: sem date é hoje, com a prontidão, a forma, as metas, o que
 * falta, o que vem aí, as sequências e as correlações; com date é esse dia
 * (linha do tempo, água, tomas, humor, nota e hábitos).
 */
export async function healthToday(
  services: HealthServices,
  userId: string,
  date?: string,
) {
  const today = localToday(new Date());
  if (date && !DAY.test(date)) return 'A data tem de ser AAAA-MM-DD.';
  const day = await services.day.day(userId, date ?? today);
  if (date && date !== today) return JSON.stringify(day);
  const overview = await services.today.today(userId);
  return JSON.stringify({
    ...overview,
    timeline: day.items,
    mood: day.mood,
    note: day.note,
    habits: day.habits,
    asNeeded: day.asNeeded,
    correlationsNote:
      'As correlações são comparações simples dos últimos 100 dias: podem ser coincidência.',
  });
}

export interface HealthDoseInput {
  medication: string;
  status?: 'TAKEN' | 'SKIPPED';
  date?: string;
  time?: string;
  takenAt?: string;
  note?: string;
}

/**
 * Regista uma toma dita no chat ("tomei o Ben-u-ron", "hoje não tomo a
 * vitamina D"): a medicação pelo nome ou id; a toma marcada é a da hora dada
 * (time) ou a primeira por registar do dia; sem tomas marcadas e se for SOS,
 * fica um SOS.
 */
export async function healthDose(
  services: HealthServices,
  userId: string,
  input: HealthDoseInput,
) {
  const now = new Date();
  const day = input.date ?? localToday(now);
  if (!DAY.test(day)) return 'A data tem de ser AAAA-MM-DD.';
  if (input.time && !TIME.test(input.time)) return 'A hora tem de ser HH:MM.';
  const status = input.status ?? 'TAKEN';
  const { doses, asNeeded } = await services.doses.today(userId, now, day);

  const wanted = normalize(input.medication);
  const matches = (name: string, id: string) =>
    id === input.medication || normalize(name).includes(wanted);
  const scheduled = doses.filter((dose) =>
    matches(dose.name, dose.medicationId),
  );
  const sos = asNeeded.filter((dose) => matches(dose.name, dose.medicationId));
  const ids = new Set([...scheduled, ...sos].map((dose) => dose.medicationId));
  if (!ids.size) {
    const names = [
      ...new Set([...doses, ...asNeeded].map((dose) => dose.name)),
    ];
    return `Não encontrei "${input.medication}" na medicação de ${day}. Há: ${names.join(', ') || 'nada marcado'}.`;
  }
  if (ids.size > 1) {
    const names = [...new Set([...scheduled, ...sos].map((dose) => dose.name))];
    return `"${input.medication}" serve a mais do que um: ${names.join(', ')}. Diz qual.`;
  }

  const takenAt = input.takenAt
    ? input.takenAt
    : input.time && status === 'TAKEN'
      ? lisbonInstant(day, input.time).toISOString()
      : undefined;

  if (scheduled.length) {
    const target = input.time
      ? scheduled.reduce((best, dose) =>
          Math.abs(
            dose.scheduledAt.getTime() -
              lisbonInstant(day, input.time!).getTime(),
          ) <
          Math.abs(
            best.scheduledAt.getTime() -
              lisbonInstant(day, input.time!).getTime(),
          )
            ? dose
            : best,
        )
      : (scheduled.find((dose) => !dose.doseId) ??
        scheduled[scheduled.length - 1]);
    const saved = await services.doses.record(userId, target.medicationId, {
      scheduledAt: target.scheduledAt.toISOString(),
      status,
      takenAt: status === 'TAKEN' ? takenAt : null,
      note: input.note ?? null,
    });
    return JSON.stringify({
      saved: status,
      medication: target.name,
      scheduled: target.time,
      day,
      dose: saved,
    });
  }

  if (status === 'SKIPPED')
    return 'Um SOS não se salta: só se regista quando se toma.';
  const target = sos[0];
  const saved = await services.doses.record(userId, target.medicationId, {
    status: 'TAKEN',
    takenAt,
    note: input.note ?? null,
  });
  return JSON.stringify({
    saved: 'TAKEN',
    medication: target.name,
    sos: true,
    takenToday: target.takenToday + 1,
    maxPerDay: target.maxPerDay,
    dose: saved,
  });
}
