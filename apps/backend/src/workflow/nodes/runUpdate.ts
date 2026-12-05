import { UpdateWithAccount } from 'src/app-update/app-update.types';
import { updateLabel } from 'src/app-update/helpers/updateFields';
import { STATUS_NAMES } from 'src/app-update/app-update.constants';
import { CheckRules } from 'src/app-update/update-workflow.service';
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
  kind: update.hostServerId ? 'host' : 'app',
  packages: update.hostPackages,
  fromVersion: update.fromVersion,
  toVersion: update.toVersion,
  approved: Boolean(update.approvedAt),
  question: update.question,
  risk: update.risk,
  recommendation: update.recommendation,
});

async function takeNext(context: NodeContext): Promise<NodeResult> {
  const target = configText(context, 'target') === 'apps' ? 'apps' : 'host';
  const update = await flow(context).claimNext(
    context.userId,
    { id: context.workflow.id, name: context.workflow.name },
    context.runId,
    {
      target,
      serverIds: configList(context, 'serverIds'),
      accountIds: configList(context, 'accountIds'),
    },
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
      summary: `${updateLabel(update)}: ${STATUS_NAMES[update.status]}`,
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

function studyStep(context: NodeContext, saved?: Record<string, unknown>) {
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

async function checkStep(
  context: NodeContext,
  saved?: Record<string, unknown>,
): Promise<NodeResult> {
  const update = await chosen(context, saved);
  const { checks, waitUntil } = await flow(context).check(
    update,
    rulesOf(context),
  );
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
  if (failed.length) await flow(context).failChecks(update, failed);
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
    await flow(context).clearForInstall(await chosen(context));
  }
  const result = await waitFor(
    context,
    hoursOf(context, DEFAULT_HOURS.install),
    (update) => flow(context).installOutcome(update),
    'a instalar e a verificar',
    saved,
  );
  return result.port === ''
    ? {
        ...result,
        port: 'falhou',
        summary: 'a instalação não acabou a tempo',
      }
    : result;
}

/** "Atualização": a fase escolhida. */
export const runUpdate: NodeRunner = (context) => {
  switch (configText(context, 'operation') || 'update.next') {
    case 'update.next':
      return takeNext(context);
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
