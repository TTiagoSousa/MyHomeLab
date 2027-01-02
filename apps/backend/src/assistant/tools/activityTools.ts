import type { HealthServices } from './healthTools';
import { HEALTH_TIME_ZONE, localToday } from 'src/health/helpers/localToday';
import { lisbonInstant } from 'src/health/helpers/medicationSchedule';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const LISBON_OFFSET = HEALTH_TIME_ZONE;

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/**
 * As atividades pessoais: as obrigações (o período atual, o que falta, a taxa
 * e a sequência), as atividades por categoria com o desta semana, os
 * cronómetros a correr e as últimas sessões (com o batimento do relógio).
 */
export async function activityStatus(services: HealthServices, userId: string) {
  const overview = await services.activities.overview(userId);
  const names = new Map(
    overview.categories.flatMap((category) =>
      category.activities.map((activity) => [
        activity.id,
        `${category.name} › ${activity.name}`,
      ]),
    ),
  );
  return JSON.stringify({
    today: overview.today,
    week: overview.week,
    goals: overview.goals.map((goal) => ({
      activity: goal.activityName,
      period: goal.period,
      unit: goal.unit,
      target: goal.target,
      weekdays: goal.weekdays,
      current: goal.current,
      remaining: goal.remaining,
      ratePercent: goal.rate,
      streak: goal.streak,
      missed: goal.history
        .filter((item) => item.required && !item.met && !item.current)
        .map((item) => ({ start: item.start, value: item.value })),
    })),
    activities: overview.categories.map((category) => ({
      category: category.name,
      activities: category.activities.map((activity) => ({
        id: activity.id,
        name: activity.name,
        mode: activity.mode,
        archived: activity.archived,
        week: activity.week,
        last: activity.last,
      })),
    })),
    running: overview.running.map((session) => ({
      ...session,
      activity: names.get(session.activityId),
    })),
    recent: overview.recent.slice(0, 8).map((session) => ({
      ...session,
      activity: names.get(session.activityId),
    })),
    units: 'MINUTES em minutos; TIMES em vezes. Os dias são os de Portugal.',
  });
}

export const ACTIVITY_LOG_ACTIONS = ['LOG', 'START', 'STOP'] as const;

export interface ActivityLogInput {
  activity: string;
  action?: (typeof ACTIVITY_LOG_ACTIONS)[number];
  date?: string;
  from?: string;
  to?: string;
  durationMin?: number;
  notes?: string;
}

/**
 * Regista uma atividade dita no chat ("toquei piano das 18 às 19", "banho de
 * água fria agora, 3 minutos"), começa ou para o cronómetro. A atividade é
 * pelo nome (ou id); se o nome servir a várias, devolve as opções. Não cria
 * atividades: essas fazem-se na página Atividades.
 */
export async function activityLog(
  services: HealthServices,
  userId: string,
  input: ActivityLogInput,
) {
  const overview = await services.activities.overview(userId);
  const all = overview.categories.flatMap((category) =>
    category.activities.map((activity) => ({
      ...activity,
      label: `${category.name} › ${activity.name}`,
    })),
  );
  const wanted = normalize(input.activity);
  const exact = all.filter(
    (activity) =>
      activity.id === input.activity || normalize(activity.name) === wanted,
  );
  // Sem nome exato, serve a que tiver todas as palavras ditas ("banho agua fria").
  const words = wanted.split(/\s+/).filter(Boolean);
  const matches = exact.length
    ? exact
    : all.filter((activity) => {
        const label = normalize(activity.label);
        return words.every((word) => label.includes(word));
      });
  if (!matches.length)
    return `Não há nenhuma atividade "${input.activity}". As que existem: ${all.map((activity) => activity.label).join(', ') || 'nenhuma'}. Cria-se na página Atividades.`;
  if (matches.length > 1)
    return `"${input.activity}" serve a várias: ${matches.map((activity) => activity.label).join(', ')}. Pergunta qual.`;
  const activity = matches[0];
  const action = input.action ?? 'LOG';

  if (action === 'START') {
    const session = await services.activities.start(userId, {
      activityId: activity.id,
      timeZone: LISBON_OFFSET,
    });
    return JSON.stringify({ started: activity.label, session });
  }
  if (action === 'STOP') {
    const running = overview.running.find(
      (session) => session.activityId === activity.id,
    );
    if (!running) return `O cronómetro de ${activity.label} não está a correr.`;
    const result = await services.activities.stop(userId, running.id);
    return JSON.stringify({ stopped: activity.label, result });
  }

  const day = input.date ?? localToday();
  if (!DAY.test(day)) return 'A data tem de ser AAAA-MM-DD.';
  if (!input.from || !TIME.test(input.from))
    return 'Diz a hora de início (from, HH:MM).';
  if (input.to && !TIME.test(input.to))
    return 'A hora de fim tem de ser HH:MM.';
  if (!input.to && !input.durationMin)
    return 'Diz a hora de fim (to) ou quanto tempo durou (durationMin).';
  const startAt = lisbonInstant(day, input.from);
  let endAt = input.to ? lisbonInstant(day, input.to) : null;
  if (endAt && endAt.getTime() <= startAt.getTime())
    endAt = new Date(endAt.getTime() + 24 * 3_600_000);
  const session = await services.activities.saveSession(userId, {
    activityId: activity.id,
    startAt: startAt.toISOString(),
    endAt: endAt?.toISOString() ?? null,
    durationMin: endAt ? undefined : input.durationMin,
    timeZone: LISBON_OFFSET,
    notes: input.notes ?? null,
  });
  return JSON.stringify({ logged: activity.label, session });
}
