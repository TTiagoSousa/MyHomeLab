import { UpdateWithAccount } from 'src/app-update/app-update.types';
import { updateLabel } from 'src/app-update/helpers/updateFields';
import { outcomeNotice } from 'src/app-update/helpers/outcomeNotice';
import {
  STATUS_NAMES,
  STUDY_RETRIES,
} from 'src/app-update/app-update.constants';
import {
  CheckRules,
  UpdateFilter,
} from 'src/app-update/update-workflow.service';
import { partsOf } from 'src/app-update/helpers/updateParts';
import { UpdatePart } from 'src/app-update/helpers/updateCronOptions';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { renderTemplate } from '../helpers/renderTemplate';
import { NodeResult, asText } from '../workflow.types';
import { NodeContext, NodeRunner, configList, configText } from './nodeContext';

/**
 * O nó "Atualização": o workflow que atualiza o Proxmox (ou as apps) passa pelas fases de
 * uma atualização. O estudo, a pergunta e a instalação continuam a ser os de sempre (o
 * agente estuda, a pergunta vai às Notificações, o MyHomeLab instala e verifica); cada
 * passo espera pela sua fase e segue pela saída certa. As validações são do workflow:
 * sem elas passarem, uma atualização tratada por um workflow ligado não se instala.
 */

/** De quanto em quanto tempo um passo à espera vai ver como está a atualização. */
const POLL_MS = 60_000;
const DEFAULT_HOURS = { study: 24, ask: 72, install: 12 };
const MAX_HOURS = 720;

const flow = (context: NodeContext) => context.deps.updateFlow;

const hoursOf = (context: NodeContext, fallback: number) =>
  Math.min(
    MAX_HOURS,
    Math.max(1, Number(context.node.config.waitHours) || fallback),
  );

const nextPoll = (deadline: Date) =>
  new Date(Math.min(deadline.getTime(), Date.now() + POLL_MS));

/** A atualização escolhida no campo "Atualização" (ex.: {{pegar.updateId}}). */
async function chosen(context: NodeContext, saved?: Record<string, unknown>) {
  const id =
    asText(saved?.updateId) ||
    renderTemplate(configText(context, 'updateId'), context.outputs).trim();
  if (!id) {
    throw new Error(
      'Escolhe no campo "Atualização" a de um "Pegar a próxima" (ex.: {{pegar.updateId}}).',
    );
  }
  return flow(context).get(context.userId, id);
}

const describe = (update: UpdateWithAccount) => ({
  updateId: update.id,
  label: `${updateLabel(update)} ${update.toVersion}`,
  status: STATUS_NAMES[update.status],
  task: update.boardTaskKey,
  taskId: update.boardTaskId,
  kind: update.hostServerId ? 'host' : 'app',
  packages: update.hostPackages,
  fromVersion: update.fromVersion,
  toVersion: update.toVersion,
  approved: Boolean(update.approvedAt),
  question: update.question,
  risk: update.risk,
  recommendation: update.recommendation,
  error: update.studyError,
});

const filterOf = (context: NodeContext): UpdateFilter => ({
  target: configText(context, 'target') === 'apps' ? 'apps' : 'host',
  serverIds: configList(context, 'serverIds'),
  accountIds: configList(context, 'accountIds'),
  providers: configList(context, 'providers'),
  parts: partsOf(configList(context, 'parts')),
});

/**
 * "Ver e abrir as novas" (apps): vê já se há versão nova nas apps do filtro (a própria
 * app e/ou as peças) e abre as disponíveis em Espera por estudo.
 */
async function openNew(context: NodeContext): Promise<NodeResult> {
  const filter = { ...filterOf(context), target: 'apps' as const };
  const accounts = await context.deps.prisma.connectedAccount.findMany({
    where: {
      userId: context.userId,
      ...(filter.accountIds.length ? { id: { in: filter.accountIds } } : {}),
      ...(filter.providers?.length
        ? { provider: { in: filter.providers as ConnectionProvider[] } }
        : { provider: { not: ConnectionProvider.GMAIL } }),
    },
    select: { id: true },
  });
  const parts = filter.parts ?? ['app'];
  const kinds: UpdatePart[] = [
    ...(parts.includes('app') ? (['app'] as const) : []),
    ...(parts.some((part) => part !== 'app') ? (['components'] as const) : []),
  ];
  const errors: string[] = [];
  for (const account of accounts) {
    for (const kind of kinds) {
      await context.deps.connected
        .runUpdatesCronJob(account.id, context.userId, kind, {
          board: false,
          projectId: null,
        })
        .catch((error: unknown) =>
          errors.push(error instanceof Error ? error.message : String(error)),
        );
    }
  }
  const opened = await flow(context).openAvailable(
    context.userId,
    filter,
    `pelo workflow «${context.workflow.name}»`,
  );
  const tasks = opened.map((update) => update.boardTaskKey).filter(Boolean);
  const labels = opened.map(
    (update) => `${updateLabel(update)} ${update.toVersion}`,
  );
  return {
    output: {
      opened: opened.length,
      tasks,
      updates: labels,
      apps: accounts.length,
      errors,
      text: labels.join('\n'),
    },
    summary: opened.length
      ? `${opened.length} aberta(s) em Espera por estudo: ${labels.join('; ')}`
      : `nada de novo em ${accounts.length} app(s)${errors.length ? ` (erro: ${errors[0]})` : ''}`,
  };
}

/** "Pegar a próxima": a próxima a tratar, pela fase em que está. */
async function takeNext(context: NodeContext): Promise<NodeResult> {
  const update = await flow(context).claimNext(
    context.userId,
    { id: context.workflow.id, name: context.workflow.name },
    context.runId,
    filterOf(context),
  );
  if (!update) {
    return {
      output: { found: false },
      port: 'nada',
      summary: 'nenhuma atualização para tratar',
    };
  }
  const phase = flow(context).phaseOf(update);
  return {
    output: { found: true, phase, ...describe(update) },
    port: phase,
    summary: `${updateLabel(update)} ${update.toVersion}${update.boardTaskKey ? ` (${update.boardTaskKey})` : ''} · ${STATUS_NAMES[update.status]}`,
  };
}

/**
 * "Pegar a próxima da coluna": a primeira tarefa de atualização na coluna escolhida (pela
 * ordem do quadro), uma de cada vez.
 */
async function takeFromColumn(context: NodeContext): Promise<NodeResult> {
  const stateId = configText(context, 'stateId');
  if (!stateId) throw new Error('Escolhe a coluna de onde se pega.');
  const update = await flow(context).claimFromColumn(
    context.userId,
    { id: context.workflow.id, name: context.workflow.name },
    context.runId,
    stateId,
  );
  if (!update) {
    return {
      output: { found: false },
      port: 'nada',
      summary: 'nenhuma atualização nessa coluna',
    };
  }
  return {
    output: { found: true, ...describe(update) },
    port: 'encontrou',
    summary: `${updateLabel(update)} ${update.toVersion}${update.boardTaskKey ? ` (${update.boardTaskKey})` : ''}`,
  };
}

/** "Tem mais na coluna?": se a "Pegar a próxima da coluna" ainda pegaria alguma (sim/nao). */
async function hasMore(context: NodeContext): Promise<NodeResult> {
  const stateId = configText(context, 'stateId');
  if (!stateId) throw new Error('Escolhe a coluna a ver.');
  const count = await flow(context).countInColumn(
    context.userId,
    context.workflow.id,
    context.runId,
    stateId,
  );
  return {
    output: { count, more: count > 0 },
    port: count ? 'sim' : 'nao',
    summary: count
      ? `ainda ${count === 1 ? 'há 1' : `há ${count}`} na coluna`
      : 'a coluna está vazia',
  };
}

/** Um passo que espera por uma fase: a primeira volta e as seguintes (ao acordar). */
async function waitFor(
  context: NodeContext,
  hours: number,
  outcome: (update: UpdateWithAccount) => string | null,
  waiting: string,
  saved?: Record<string, unknown>,
): Promise<NodeResult> {
  const update = await chosen(context, saved);
  const deadline = saved?.deadline
    ? new Date(asText(saved.deadline))
    : new Date(Date.now() + hours * 3_600_000);
  const port = outcome(update);
  const state = { ...describe(update), deadline: deadline.toISOString() };
  if (port) {
    return {
      output: state,
      port,
      summary:
        port === 'falhou' && update.studyError
          ? `o estudo falhou: ${update.studyError}`
          : `${updateLabel(update)}: ${STATUS_NAMES[update.status]}`,
    };
  }
  if (Date.now() >= deadline.getTime())
    return { output: state, port: '', summary: '' };
  return {
    output: state,
    summary: `${waiting} (até ${deadline.toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon', dateStyle: 'short', timeStyle: 'short' })})`,
    waitUntil: nextPoll(deadline),
  };
}

/** Correr à mão é ele a querer tentar outra vez: um estudo que já desistiu volta à fila. */
async function retryFailedStudy(context: NodeContext) {
  if (context.triggerData.trigger !== 'manual') return;
  const update = await chosen(context);
  if (flow(context).studyOutcome(update) === 'falhou')
    await flow(context).retryStudy(update);
}

/**
 * O estudo só acontece porque este passo o pede: em Espera por estudo, o agente das
 * atualizações estuda-a já (em segundo plano; o passo vê o resultado a cada volta). Um
 * estudo que falhou é pedido outra vez uma só vez.
 */
async function askForStudy(
  context: NodeContext,
  saved?: Record<string, unknown>,
) {
  const update = await chosen(context, saved);
  if (update.status !== 'STUDY') return;
  if (update.studyError && update.studyRetries > STUDY_RETRIES) return;
  void context.deps.assistant
    .studyUpdate(
      context.userId,
      update.id,
      `${updateLabel(update)} ${update.toVersion}`,
    )
    .catch(() => undefined);
}

async function studyStep(
  context: NodeContext,
  saved?: Record<string, unknown>,
): Promise<NodeResult> {
  if (!saved) {
    await retryFailedStudy(context);
    // Vinda de uma coluna qualquer (ou já estudada): volta a estudar-se.
    const update = await chosen(context);
    const refused = await flow(context).queueStudy(update);
    if (refused) {
      return {
        output: describe(update),
        port: 'falhou',
        summary: `${updateLabel(update)} ${refused}`,
      };
    }
  }
  await askForStudy(context, saved);
  return waitFor(
    context,
    hoursOf(context, DEFAULT_HOURS.study),
    (update) => flow(context).studyOutcome(update),
    'à espera do estudo do agente',
    saved,
  ).then((result) =>
    result.port === ''
      ? { ...result, port: 'falhou', summary: 'o estudo não acabou a tempo' }
      : result,
  );
}

async function askStep(
  context: NodeContext,
  saved?: Record<string, unknown>,
): Promise<NodeResult> {
  if (!saved) {
    const update = await chosen(context);
    const question = renderTemplate(
      configText(context, 'question'),
      context.outputs,
    ).trim();
    await flow(context).ask(
      update,
      question ||
        `Preciso da tua decisão sobre ${updateLabel(update)} ${update.toVersion}: Ready to update (instala), Mais tarde ou Cancelar. Podes perguntar o que quiseres na tarefa.`,
    );
  }
  const result = await waitFor(
    context,
    hoursOf(context, DEFAULT_HOURS.ask),
    (update) => flow(context).decisionOutcome(update),
    'à espera da tua decisão',
    saved,
  );
  return result.port === ''
    ? { ...result, port: 'semResposta', summary: 'sem resposta até ao prazo' }
    : result;
}

function rulesOf(context: NodeContext): CheckRules {
  const flag = (key: string) => context.node.config[key] !== false;
  return {
    window: configText(context, 'window'),
    minFreeGb: Math.max(1, Number(context.node.config.minFreeGb) || 5),
    kernelApproval: flag('kernelApproval'),
    pveApproval: flag('pveApproval'),
    majorApproval: flag('majorApproval'),
  };
}

/** "Se falhar: Failed" (nas Validações e no Instalar): sem pergunta, fica Failed com o motivo. */
const failsToFailed = (context: NodeContext) =>
  context.node.config.onProblem === 'fail';

/** As Validações com "Fora da janela: acabar": sai por aqui em vez de esperar pela janela. */
const OUTSIDE_WINDOW_PORT = 'foraDaJanela';

async function checkStep(
  context: NodeContext,
  saved?: Record<string, unknown>,
): Promise<NodeResult> {
  const update = await chosen(context, saved);
  const { checks, waitUntil } = await flow(context).check(
    update,
    rulesOf(context),
  );
  if (waitUntil && context.node.config.outsideWindow === 'stop') {
    return {
      output: { ...describe(update), checks: [], outside: true },
      port: OUTSIDE_WINDOW_PORT,
      summary: `fora da janela ${configText(context, 'window')}: fica para a próxima`,
    };
  }
  if (waitUntil) {
    return {
      output: { ...describe(update), checks: [] },
      summary: `fora da janela ${configText(context, 'window')}: valida às ${waitUntil.toLocaleTimeString('pt-PT', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit' })}`,
      waitUntil,
    };
  }
  const failed = checks.filter((item) => !item.ok);
  const text = checks
    .map((item) => `${item.ok ? '✓' : '✗'} ${item.name}: ${item.detail}`)
    .join('\n');
  if (failed.length)
    await flow(context).failChecks(update, failed, failsToFailed(context));
  return {
    output: {
      ...describe(update),
      checks,
      failed: failed.map((item) => item.name),
      text,
    },
    port: failed.length ? 'falhou' : 'passou',
    summary: failed.length
      ? `falhou: ${failed.map((item) => item.name).join('; ')}`
      : `${checks.length} validações passaram`,
  };
}

async function installStep(
  context: NodeContext,
  saved?: Record<string, unknown>,
): Promise<NodeResult> {
  if (!saved) {
    await flow(context).clearForInstall(
      await chosen(context),
      failsToFailed(context),
    );
  }
  const result = await waitFor(
    context,
    hoursOf(context, DEFAULT_HOURS.install),
    (update) => flow(context).installOutcome(update),
    'a instalar e a verificar',
    saved,
  );
  if (result.port === 'feito' || result.port === 'falhou')
    await noticeOutcome(context, saved);
  return result.port === ''
    ? {
        ...result,
        port: 'falhou',
        summary: 'a instalação não acabou a tempo',
      }
    : result;
}

/**
 * "Avisar no fim" (ligado por omissão): o aviso "Instalado: …" ou "Falhou: …" nas
 * Notificações, com o workflow que o abriu.
 */
async function noticeOutcome(
  context: NodeContext,
  saved?: Record<string, unknown>,
) {
  if (context.node.config.notify === false) return;
  const notice = outcomeNotice(await chosen(context, saved));
  if (!notice) return;
  await context.deps.notifications.openUserSubject({
    userId: context.userId,
    ...notice,
    workflowId: context.workflow.id,
  });
}

/** "Atualização": a fase escolhida. */
export const runUpdate: NodeRunner = (context) => {
  switch (configText(context, 'operation') || 'update.next') {
    case 'update.open':
      return openNew(context);
    case 'update.next':
      return takeNext(context);
    case 'update.fromColumn':
      return takeFromColumn(context);
    case 'update.hasMore':
      return hasMore(context);
    case 'update.study':
      return studyStep(context);
    case 'update.ask':
      return askStep(context);
    case 'update.checks':
      return checkStep(context);
    case 'update.install':
      return installStep(context);
    default:
      throw new Error(
        `Escolhe a fase da atualização ("${configText(context, 'operation')}" não existe).`,
      );
  }
};

/** Ao acordar: o passo vê outra vez como está a atualização. */
export function resumeUpdate(
  context: NodeContext,
  saved: Record<string, unknown>,
): Promise<NodeResult | null> {
  switch (configText(context, 'operation')) {
    case 'update.study':
      return studyStep(context, saved);
    case 'update.ask':
      return askStep(context, saved);
    case 'update.checks':
      return checkStep(context, saved);
    case 'update.install':
      return installStep(context, saved);
    default:
      return Promise.resolve(null);
  }
}
