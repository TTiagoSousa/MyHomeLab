import type { HealthServices } from './healthTools';
import { EXAM_KINDS, SPECIALTIES } from 'src/health/dto/save-health-logs.dto';
import { localToday } from 'src/health/helpers/localToday';
import { lisbonInstant } from 'src/health/helpers/medicationSchedule';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;

/** O instante e o fuso ("+0100") de um dia e hora de Portugal. */
const lisbonTimed = (day: string, time: string) => {
  const at = lisbonInstant(day, time);
  const offset = Math.round(
    (new Date(`${day}T${time}:00Z`).getTime() - at.getTime()) / 60_000,
  );
  const sign = offset < 0 ? '-' : '+';
  const abs = Math.abs(offset);
  const pad = (value: number) => String(value).padStart(2, '0');
  return {
    at: at.toISOString(),
    timeZone: `${sign}${pad(Math.floor(abs / 60))}${pad(abs % 60)}`,
  };
};

/**
 * A consulta a preparar: pelo id; senão a próxima da especialidade (ou a
 * próxima de todas); sem nenhuma marcada, a última da especialidade.
 */
async function findAppointment(
  services: HealthServices,
  userId: string,
  appointmentId?: string,
  specialty?: string,
) {
  const { appointments } = await services.medical.medical(userId);
  if (appointmentId)
    return appointments.find((item) => item.id === appointmentId);
  const now = Date.now();
  const same = appointments.filter(
    (item) => !specialty || item.specialty === specialty,
  );
  const upcoming = same
    .filter((item) => item.at.getTime() >= now)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  return upcoming[0] ?? same[0];
}

export async function healthVisitPrep(
  services: HealthServices,
  userId: string,
  input: { appointmentId?: string; specialty?: string },
) {
  const appointment = await findAppointment(
    services,
    userId,
    input.appointmentId,
    input.specialty,
  );
  if (!appointment) {
    return input.specialty
      ? `Não há consultas de ${input.specialty}. Marca-a primeiro (health_appointment).`
      : 'Não há consultas registadas. Marca-a primeiro (health_appointment).';
  }
  return JSON.stringify(await services.visitPrep.prep(userId, appointment.id));
}

export interface HealthAppointmentInput {
  action: 'create' | 'update';
  id?: string;
  specialty?: string;
  date?: string;
  time?: string;
  doctor?: string;
  place?: string;
  reason?: string;
  notes?: string;
  followUpDate?: string | null;
  durationMin?: number;
  requestedExams?: { title: string; kind?: string; bodyArea?: string }[];
}

/**
 * Marca uma consulta ou completa-a depois ("o médico disse…"): as notas, o
 * regresso e os exames pedidos (ficam REQUESTED e ligados à consulta). Numa
 * alteração só muda o que vier; as notas novas juntam-se às que havia.
 */
export async function healthAppointment(
  services: HealthServices,
  userId: string,
  input: HealthAppointmentInput,
) {
  if (input.date && !DAY.test(input.date))
    return 'A data tem de ser AAAA-MM-DD.';
  if (input.time && !TIME.test(input.time)) return 'A hora tem de ser HH:MM.';
  if (input.followUpDate && !DAY.test(input.followUpDate)) {
    return 'O regresso tem de ser AAAA-MM-DD.';
  }
  if (input.specialty && !SPECIALTIES.includes(input.specialty as never)) {
    return `Especialidade desconhecida. Usa uma de: ${SPECIALTIES.join(', ')}.`;
  }

  let appointment: Awaited<
    ReturnType<HealthServices['medical']['createAppointment']>
  >;
  if (input.action === 'create') {
    if (!input.specialty || !input.date) {
      return 'Para marcar uma consulta preciso da especialidade e do dia.';
    }
    appointment = await services.medical.createAppointment(userId, {
      ...lisbonTimed(input.date, input.time ?? '09:00'),
      specialty: input.specialty,
      doctor: input.doctor ?? null,
      place: input.place ?? null,
      reason: input.reason ?? null,
      notes: input.notes ?? null,
      followUpDate: input.followUpDate ?? null,
      durationMin: input.durationMin ?? null,
    });
  } else {
    const current = await findAppointment(
      services,
      userId,
      input.id,
      input.specialty,
    );
    if (!current)
      return 'Não encontrei a consulta (vê o id com health_metric medical).';
    const timed =
      input.date || input.time
        ? lisbonTimed(
            input.date ?? localToday(current.at),
            input.time ??
              new Intl.DateTimeFormat('en-GB', {
                timeZone: 'Europe/Lisbon',
                hour: '2-digit',
                minute: '2-digit',
                hourCycle: 'h23',
              }).format(current.at),
          )
        : {
            at: current.at.toISOString(),
            timeZone: current.timeZone ?? '+0000',
          };
    appointment = await services.medical.updateAppointment(userId, current.id, {
      ...timed,
      specialty: input.specialty ?? current.specialty,
      doctor: input.doctor ?? current.doctor,
      place: input.place ?? current.place,
      reason: input.reason ?? current.reason,
      notes: input.notes
        ? [current.notes, input.notes].filter(Boolean).join('\n\n')
        : current.notes,
      followUpDate:
        input.followUpDate !== undefined
          ? input.followUpDate
          : current.followUpDate,
      durationMin: input.durationMin ?? current.durationMin,
      conditionId: current.conditionId,
    });
  }

  const exams: Awaited<ReturnType<HealthServices['medical']['createExam']>>[] =
    [];
  for (const exam of input.requestedExams ?? []) {
    exams.push(
      await services.medical.createExam(userId, {
        status: 'REQUESTED',
        kind: EXAM_KINDS.includes(exam.kind as never) ? exam.kind! : 'OTHER',
        title: exam.title,
        bodyArea: exam.bodyArea ?? null,
        appointmentId: appointment.id,
        conditionId: appointment.conditionId,
        requestedBy: appointment.doctor,
      }),
    );
  }
  return JSON.stringify({
    saved: input.action,
    appointment,
    requestedExams: exams,
  });
}
