import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import {
  createOpenGymClient,
  OPENGYM_REPOSITORY,
  openGymHealth,
  openGymVersion,
  OpenGymState,
} from 'src/opengym/opengym.client';
import { openGymCatalog, searchCatalog } from 'src/opengym/opengymCatalog';
import {
  cleanVersion,
  compareVersions,
  latestGithubRelease,
} from 'src/integrations/releases';
import {
  createRoutine,
  deleteRoutine,
  scheduleWeek,
} from 'src/assistant/tools/openGymTools';
import { updateLabel } from 'src/app-update/helpers/updateFields';
import { renderTemplate } from '../helpers/renderTemplate';
import { OpenGymOperation, openGymOperation } from '../openGymOperations';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';
import { lisbonToday } from 'src/utils/lisbonTime';

/**
 * O nó "openGym", sem IA: cada operação é uma rota da API do openGym no perfil
 * emparelhado em Apps ligadas. As que gravam reaproveitam as do Jarvis (nunca apagam
 * o que lá está sem ser pedido) e só correm a sério fora do "Testar passo" simulado.
 */

const DAYS = [
  'domingo',
  'segunda',
  'terça',
  'quarta',
  'quinta',
  'sexta',
  'sábado',
];
const DAY = 86_400_000;

const done = (
  output: Record<string, unknown>,
  summary: string,
): NodeResult => ({ output, summary });

/** Um campo com {{…}} já trocado. */
const field = (context: NodeContext, key: string) =>
  renderTemplate(configText(context, key), context.outputs).trim();

const numberField = (
  context: NodeContext,
  key: string,
  fallback: number,
  max: number,
) => {
  const value = Math.round(Number(field(context, key)));
  return Number.isFinite(value) && value > 0 ? Math.min(value, max) : fallback;
};

/** O openGym escolhido (ou o único ligado). */
async function target(context: NodeContext) {
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider.OPENGYM,
    )
  ).filter(
    (account) => account.isActive && account.accessToken && account.baseUrl,
  );
  if (!accounts.length) {
    throw new Error(
      'Não há nenhum openGym ligado. Liga-o em Apps ligadas → openGym.',
    );
  }
  const chosen = configText(context, 'accountId');
  const account = chosen
    ? accounts.find((item) => item.id === chosen)
    : accounts.length === 1
      ? accounts[0]
      : undefined;
  if (!account) {
    throw new Error(
      chosen
        ? 'O openGym escolhido já não está ligado: escolhe outro no passo.'
        : `Há ${accounts.length} openGym ligados: escolhe um no passo.`,
    );
  }
  return account;
}

const clientOf = (account: ConnectedAccount) =>
  createOpenGymClient(account.baseUrl!, account.accessToken!);

const stateOf = async (account: ConnectedAccount): Promise<OpenGymState> =>
  (await clientOf(account).data()).state ?? {};

const routineName = (state: OpenGymState, id: string) =>
  state.routines?.find((routine) => routine.id === id)?.name ?? id;

/** As do Jarvis respondem em texto; o que não começa assim é um erro. */
function written(message: string, success: string[]) {
  if (!success.some((start) => message.startsWith(start))) {
    throw new Error(message);
  }
  return done({ message }, message.split('\n')[0]);
}

async function healthGet(account: ConnectedAccount) {
  const health = await openGymHealth(account.baseUrl!);
  return done(
    health,
    health.ok
      ? `a responder${health.writable ? '' : ', mas o disco não aceita escritas'}`
      : 'o servidor diz que não está bem',
  );
}

async function profileGet(account: ConnectedAccount) {
  const client = clientOf(account);
  const [me, data] = await Promise.all([client.me(), client.data()]);
  const state = data.state ?? {};
  const routines = state.routines ?? [];
  const workouts = state.workouts ?? [];
  const last = workouts
    .filter((workout) => workout.d)
    .sort((a, b) => (a.d! < b.d! ? 1 : -1))[0];
  return done(
    {
      name: me.user.name,
      isAdmin: Boolean(me.user.admin),
      unit: state.unit ?? 'kg',
      routines: routines.length,
      workouts: workouts.length,
      lastWorkout: last?.d ?? null,
      version: account.appVersion ?? null,
    },
    `${me.user.name}: ${routines.length} rotinas, ${workouts.length} treinos${last ? `, o último a ${last.d}` : ''}`,
  );
}

async function routinesList(account: ConnectedAccount) {
  const state = await stateOf(account);
  const routines = (state.routines ?? []).map((routine) => ({
    id: routine.id,
    name: routine.name,
    emoji: routine.emoji ?? '',
    exercises: (routine.ex ?? []).length,
  }));
  return done(
    {
      count: routines.length,
      routines,
      text: routines
        .map((routine) => `${routine.name} (${routine.exercises} exercícios)`)
        .join('\n'),
    },
    routines.length
      ? `${routines.length} rotinas: ${routines.map((routine) => routine.name).join(', ')}`
      : 'nenhuma rotina',
  );
}

async function weekGet(account: ConnectedAccount) {
  const state = await stateOf(account);
  const days = DAYS.map((name, day) => {
    const ids = [state.week?.[String(day)] ?? []].flat().filter(Boolean);
    return {
      day,
      name,
      routines: ids.map((id) => routineName(state, id)),
    };
  });
  // O dia da semana em Portugal (0 = domingo), não no fuso da máquina.
  const today = days[new Date(`${lisbonToday()}T12:00:00Z`).getUTCDay()];
  const text = days
    .map(
      (day) =>
        `${day.name}: ${day.routines.length ? day.routines.join(' + ') : 'descanso'}`,
    )
    .join('\n');
  return done(
    { days, today: today.routines.join(' + '), text },
    `hoje: ${today.routines.join(' + ') || 'descanso'}`,
  );
}

async function workoutsList(account: ConnectedAccount, context: NodeContext) {
  const days = numberField(context, 'days', 30, 3650);
  const since = new Date(Date.now() - days * DAY).toISOString().slice(0, 10);
  const state = await stateOf(account);
  const workouts = (state.workouts ?? [])
    .filter((workout) => workout.d && workout.d.slice(0, 10) >= since)
    .sort((a, b) => (a.d! < b.d! ? 1 : -1))
    .map((workout) => ({
      id: workout.id,
      date: workout.d!.slice(0, 10),
      name: workout.name ?? '',
      routine: workout.routineId ? routineName(state, workout.routineId) : '',
    }));
  return done(
    {
      count: workouts.length,
      last: workouts[0] ?? null,
      workouts,
      text: workouts
        .map((workout) => `${workout.date}: ${workout.name || workout.routine}`)
        .join('\n'),
    },
    `${workouts.length} treinos nos últimos ${days} dias`,
  );
}

async function exercisesSearch(
  account: ConnectedAccount,
  context: NodeContext,
) {
  const found = searchCatalog(await openGymCatalog(account.appVersion), {
    query: field(context, 'search'),
    bodyPart: field(context, 'bodyPart') || undefined,
    limit: numberField(context, 'max', 20, 50),
  });
  const exercises = found.map((exercise) => ({
    id: exercise.id,
    name: exercise.pt ?? exercise.n,
    bodyPart: exercise.bp,
    equipment: exercise.eq,
    target: exercise.tg,
  }));
  return done(
    {
      count: exercises.length,
      exercises,
      text: exercises
        .map(
          (exercise) =>
            `${exercise.id} · ${exercise.name} (${exercise.bodyPart}, ${exercise.equipment})`,
        )
        .join('\n'),
    },
    `${exercises.length} exercícios`,
  );
}

/** Os dias (0 = domingo … 6 = sábado) escritos como "1, 3, 5". */
const daysOf = (text: string) =>
  text
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map(Number)
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);

async function routineCreate(account: ConnectedAccount, context: NodeContext) {
  const text = field(context, 'exercises');
  let exercises: unknown;
  try {
    exercises = JSON.parse(text || '[]');
  } catch {
    throw new Error(
      'Os exercícios têm de ser uma lista em JSON: [{"id": "…", "sets": 3, "reps": 10}].',
    );
  }
  if (!Array.isArray(exercises)) {
    throw new Error('Os exercícios têm de ser uma lista em JSON.');
  }
  return written(
    await createRoutine(account, {
      name: field(context, 'name'),
      emoji: field(context, 'emoji'),
      exercises: exercises as Parameters<typeof createRoutine>[1]['exercises'],
      days: daysOf(field(context, 'weekDays')),
    }),
    ['Criei'],
  );
}

async function routineDelete(account: ConnectedAccount, context: NodeContext) {
  return written(
    await deleteRoutine(account, {
      routine: field(context, 'routine'),
      confirm: true,
    }),
    ['Apaguei'],
  );
}

async function weekSchedule(account: ConnectedAccount, context: NodeContext) {
  const days = daysOf(field(context, 'weekDays'));
  if (!days.length) {
    throw new Error('Diz os dias: 0 = domingo, 1 = segunda … 6 = sábado.');
  }
  const routine = field(context, 'routine') || null;
  return written(
    await scheduleWeek(account, {
      plan: days.map((day) => ({ day, routine })),
    }),
    ['Plano da semana gravado'],
  );
}

/** A versão instalada e a mais recente, lidas agora (não grava nada). */
async function updatesList(account: ConnectedAccount) {
  const installed = cleanVersion(await openGymVersion(account.baseUrl!));
  const latest = await latestGithubRelease(OPENGYM_REPOSITORY);
  if (!latest) throw new Error('Não consegui ler as releases do openGym.');
  const pending = compareVersions(latest.version, installed) > 0;
  return done(
    {
      count: 1,
      pending: pending ? 1 : 0,
      installed,
      latest: latest.version,
      updates: pending
        ? [{ title: 'openGym', installed, latest: latest.version }]
        : [],
      text: pending ? `openGym: ${installed} → ${latest.version}` : '',
    },
    pending
      ? `versão nova: ${installed} → ${latest.version}`
      : `na versão mais recente (${installed})`,
  );
}

/** A versão nova vai para Espera por estudo (como no Home Assistant). */
async function updatesOpen(account: ConnectedAccount, context: NodeContext) {
  await context.deps.connected.runUpdatesCronJob(
    account.id,
    context.userId,
    'app',
    { board: false, projectId: null },
  );
  const opened = await context.deps.updateFlow.openAvailable(
    context.userId,
    { target: 'apps', serverIds: [], accountIds: [account.id], parts: ['app'] },
    `pelo workflow «${context.workflow.name}»`,
  );
  const labels = opened.map(
    (update) => `${updateLabel(update)} ${update.toVersion}`,
  );
  return done(
    {
      opened: opened.length,
      tasks: opened.map((update) => update.boardTaskKey).filter(Boolean),
      updates: labels,
    },
    opened.length
      ? `${opened.length} em Espera por estudo: ${labels.join('; ')}`
      : 'nada de novo por abrir',
  );
}

type Runner = (
  account: ConnectedAccount,
  context: NodeContext,
) => Promise<NodeResult>;

const RUNNERS: Record<OpenGymOperation, Runner> = {
  'health.get': healthGet,
  'profile.get': profileGet,
  'routines.list': routinesList,
  'week.get': weekGet,
  'workouts.list': workoutsList,
  'exercises.search': exercisesSearch,
  'routine.create': routineCreate,
  'routine.delete': routineDelete,
  'week.schedule': weekSchedule,
  'updates.list': updatesList,
  'updates.open': updatesOpen,
};

/** "openGym": a operação escolhida no perfil escolhido. */
export const runOpenGym: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'profile.get';
  if (!openGymOperation(operation)) {
    throw new Error(
      `Escolhe a operação do openGym ("${operation}" não existe).`,
    );
  }
  const account = await target(context);
  return RUNNERS[operation as OpenGymOperation](account, context);
};
