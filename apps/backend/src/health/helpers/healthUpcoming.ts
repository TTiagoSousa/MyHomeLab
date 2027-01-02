import { addDays } from './addDays';
import { localToday } from './localToday';

export type UpcomingKind =
  'APPOINTMENT' | 'FOLLOW_UP' | 'VACCINE' | 'LENS' | 'EXAM';

export interface UpcomingItem {
  kind: UpcomingKind;
  id: string;
  date: string; // AAAA-MM-DD
  at: Date | null; // nas consultas, a hora
  title: string;
  overdue: boolean;
}

export interface UpcomingSources {
  appointments: {
    id: string;
    at: Date;
    specialty: string;
    doctor: string | null;
    followUpDate: Date | null;
  }[];
  /** As doses marcadas (PLANNED) com a data recomendada. */
  vaccines: {
    id: string;
    name: string;
    status: string;
    dueDate: Date | null;
  }[];
  lenses: { id: string; startDate: Date; replaceDays: number }[];
  /** Os exames marcados (SCHEDULED). */
  exams?: {
    id: string;
    title: string;
    status: string;
    scheduledAt: Date | null;
  }[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const iso = (date: Date) => date.toISOString().slice(0, 10);

/**
 * O que vem aí: consultas marcadas, voltas ao médico (followUpDate), reforços
 * de vacinas e a troca das lentes. Inclui o que já passou da data há menos de
 * `overdueDays` (para não se esquecer) e o que vem nos próximos `aheadDays`.
 */
export function healthUpcoming(
  sources: UpcomingSources,
  now: Date,
  aheadDays = 60,
  overdueDays = 30,
): UpcomingItem[] {
  // "hoje" na hora de Portugal; as datas (@db.Date) já são dias
  const today = localToday(now);
  const until = addDays(today, aheadDays);
  const since = addDays(today, -overdueDays);
  const items: UpcomingItem[] = [];
  const add = (item: Omit<UpcomingItem, 'overdue'>) => {
    if (item.date > until || item.date < since) return;
    items.push({ ...item, overdue: item.date < today });
  };

  // A volta ao médico só conta na consulta mais recente de cada especialidade:
  // se já há outra depois (passada ou marcada), essa volta já foi tratada.
  const latestBySpecialty = new Map<string, string>();
  for (const appointment of [...sources.appointments].sort(
    (a, b) => a.at.getTime() - b.at.getTime(),
  ))
    latestBySpecialty.set(appointment.specialty, appointment.id);

  for (const appointment of sources.appointments) {
    const title = appointment.doctor ?? appointment.specialty;
    if (appointment.at >= now)
      add({
        kind: 'APPOINTMENT',
        id: appointment.id,
        date: localToday(appointment.at),
        at: appointment.at,
        title,
      });
    if (
      appointment.followUpDate &&
      latestBySpecialty.get(appointment.specialty) === appointment.id
    )
      add({
        kind: 'FOLLOW_UP',
        id: appointment.id,
        date: iso(appointment.followUpDate),
        at: null,
        title,
      });
  }
  for (const vaccine of sources.vaccines) {
    if (vaccine.status === 'PLANNED' && vaccine.dueDate)
      add({
        kind: 'VACCINE',
        id: vaccine.id,
        date: iso(vaccine.dueDate),
        at: null,
        title: vaccine.name,
      });
  }
  for (const exam of sources.exams ?? []) {
    if (
      exam.status === 'SCHEDULED' &&
      exam.scheduledAt &&
      exam.scheduledAt >= now
    )
      add({
        kind: 'EXAM',
        id: exam.id,
        date: localToday(exam.scheduledAt),
        at: exam.scheduledAt,
        title: exam.title,
      });
  }
  const lens = [...sources.lenses].sort(
    (a, b) => b.startDate.getTime() - a.startDate.getTime(),
  )[0];
  if (lens)
    add({
      kind: 'LENS',
      id: lens.id,
      date: iso(new Date(lens.startDate.getTime() + lens.replaceDays * DAY_MS)),
      at: null,
      title: '',
    });

  return items.sort((a, b) => a.date.localeCompare(b.date));
}
