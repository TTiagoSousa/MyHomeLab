import {
  MonitorStatus,
  NotificationKind,
  TodoStatus,
  WorkflowStepStatus,
} from 'src/generated/prisma/client/client';
import {
  CheckResult,
  checkTarget,
} from 'src/service-monitor/helpers/checkTarget';
import { lisbonTime } from 'src/service-monitor/helpers/lisbonTime';
import { PingTarget, pingTargets } from '../helpers/pingTargets';
import { pingTitle } from '../helpers/pingTitle';
import { savePingResults } from '../helpers/savePingResults';
import { BackService, closeBack } from '../helpers/closeBack';
import { renderTemplate } from '../helpers/renderTemplate';
import { NodeContext, NodeRunner, configText } from './nodeContext';

/**
 * O passo "Ping", sem IA: testa um endereço, uma lista ou as apps ligadas de um servidor,
 * uma a uma (com nova tentativa antes de dar como em baixo). O resultado de cada app fica
 * também no estado do serviço dela (página dos Serviços), que não tem vigia próprio, e o
 * de cada alvo no PingResult (o diagrama da Estrutura pinta-se daí).
 * Por cada uma em baixo pode abrir uma notificação e uma tarefa nas Tarefas, na lista e
 * na sub-lista escolhidas (criadas se não existirem) — ou deixar isso para os passos
 * seguintes (Para cada → Notificar / Tarefas). "Já em baixo" = o serviço ainda tem uma
 * notificação ou uma tarefa aberta (deste workflow, de qualquer passo, ou uma notificação de
 * outro workflow para essa app); só sem passos que as criem conta a execução anterior.
 * Quando um serviço volta a responder ("Fechar quando volta", ligado por omissão), fecha
 * o que ficou aberto dele: as notificações, as tarefas e as do quadro (ver closeBack).
 */

const DEFAULT_LIST = 'Servidores';
const DEFAULT_PARENT = 'Serviços em baixo';
/** Quantos endereços se testam ao mesmo tempo. */
const CONCURRENCY = 5;

const clamp = (value: unknown, min: number, max: number, fallback: number) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0
    ? Math.min(max, Math.max(min, Math.round(number)))
    : fallback;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const subjectOf = (context: NodeContext, target: PingTarget) =>
  `ping:${context.workflow.id}:${context.node.id}:${target.key}`.slice(0, 250);

/** Testa um endereço; se falhar, volta a tentar depois da pausa, até às tentativas. */
async function check(
  target: PingTarget,
  attempts: number,
  pauseMs: number,
): Promise<CheckResult> {
  let result = await checkTarget(target.kind, target.url);
  for (let attempt = 1; !result.up && attempt < attempts; attempt++) {
    await sleep(pauseMs);
    result = await checkTarget(target.kind, target.url);
  }
  return result;
}

async function checkAll(
  targets: PingTarget[],
  attempts: number,
  pauseMs: number,
) {
  const results: CheckResult[] = new Array<CheckResult>(targets.length);
  let next = 0;
  const worker = async () => {
    while (next < targets.length) {
      const index = next++;
      results[index] = await check(targets[index], attempts, pauseMs);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, targets.length) }, worker),
  );
  return results;
}

/** As chaves que estavam em baixo na última execução acabada deste passo (noutra execução). */
async function previousDown(context: NodeContext) {
  const step = await context.deps.prisma.workflowRunStep.findFirst({
    where: {
      nodeId: context.node.id,
      status: WorkflowStepStatus.DONE,
      run: { workflowId: context.workflow.id, id: { not: context.runId } },
    },
    orderBy: { startedAt: 'desc' },
    select: { output: true },
  });
  const down = (step?.output as { down?: unknown } | null)?.down;
  return new Set(
    (Array.isArray(down) ? down : [])
      .map((item) => (item as { key?: unknown } | null)?.key)
      .filter((key): key is string => typeof key === 'string'),
  );
}

/**
 * A chave do serviço num assunto deste workflow: `ping:<workflow>:<nó>:<chave>` (o Ping) ou
 * `workflow:<workflow>:<nó>:<chave>` (Notificar / Tarefas com "Um … por"). A chave pode ter
 * dois pontos (um endereço), por isso é tudo o que vem depois do nó.
 */
function keyOf(context: NodeContext, subject: string | null) {
  if (!subject) return null;
  const prefixes = [
    `ping:${context.workflow.id}:`,
    `workflow:${context.workflow.id}:`,
  ];
  const prefix = prefixes.find((item) => subject.startsWith(item));
  if (!prefix) return null;
  const rest = subject.slice(prefix.length);
  const colon = rest.indexOf(':');
  return colon < 0 ? null : rest.slice(colon + 1);
}

/**
 * As notificações e as tarefas ainda abertas de cada serviço: as deste workflow (de
 * qualquer passo, pela chave, pelo nome ou pelo endereço) e as de outros workflows para a
 * mesma app.
 */
async function openFor(context: NodeContext, targets: PingTarget[]) {
  const accountIds = targets
    .map((target) => target.accountId)
    .filter((id): id is string => Boolean(id));
  const ours = [
    { subject: { startsWith: `ping:${context.workflow.id}:` } },
    { subject: { startsWith: `workflow:${context.workflow.id}:` } },
  ];
  const [notifications, todos] = await Promise.all([
    context.deps.prisma.notification.findMany({
      where: {
        userId: context.userId,
        resolvedAt: null,
        OR: [
          ...ours,
          ...(accountIds.length
            ? [
                {
                  kind: NotificationKind.SERVICE_DOWN,
                  connectedAccountId: { in: accountIds },
                },
              ]
            : []),
        ],
      },
      select: { subject: true, connectedAccountId: true },
    }),
    context.deps.prisma.todo.findMany({
      where: {
        userId: context.userId,
        status: { in: [TodoStatus.OPEN, TodoStatus.IN_PROGRESS] },
        OR: ours,
      },
      select: { subject: true },
    }),
  ]);
  const matches = (target: PingTarget, keys: (string | null)[]) =>
    keys.some(
      (key) => key === target.key || key === target.name || key === target.url,
    );
  const noticeKeys = notifications.map((item) => keyOf(context, item.subject));
  const noticeAccounts = new Set(
    notifications.map((item) => item.connectedAccountId).filter(Boolean),
  );
  const taskKeys = todos.map((item) => keyOf(context, item.subject));
  return targets.map((target) => ({
    notice:
      matches(target, noticeKeys) ||
      Boolean(target.accountId && noticeAccounts.has(target.accountId)),
    task: matches(target, taskKeys),
  }));
}

/** O estado de cada app testada fica no serviço dela, para a página dos Serviços. */
async function saveMonitorStatus(
  context: NodeContext,
  targets: PingTarget[],
  results: CheckResult[],
) {
  const checkedAt = new Date();
  for (const [index, target] of targets.entries()) {
    if (!target.accountId) continue;
    const result = results[index];
    await context.deps.prisma.serviceMonitor.updateMany({
      where: { userId: context.userId, accountId: target.accountId },
      data: {
        status: result.up ? MonitorStatus.UP : MonitorStatus.DOWN,
        lastCheckedAt: checkedAt,
        lastLatencyMs: result.latencyMs,
        lastError: result.error,
      },
    });
  }
}

/** Há no workflow quem crie a notificação ou a tarefa (este passo ou um Notificar / Tarefas). */
const tracksOpen = (context: NodeContext, notify: boolean, todo: boolean) =>
  notify ||
  todo ||
  context.graph.nodes.some(
    (node) => node.type === 'notify' || node.type === 'todo',
  );

/** "Ping": o que respondeu, o que está em baixo (e o que caiu agora) e o que voltou. */
export const runPing: NodeRunner = async (context) => {
  const targets = await pingTargets(context);
  const attempts = clamp(context.node.config.attempts, 1, 5, 2);
  const pauseMs = clamp(context.node.config.retrySeconds, 1, 60, 10) * 1000;
  const notify = context.node.config.notify !== false;
  const todo = context.node.config.todo !== false;
  const onlyNew = context.node.config.onlyNew !== false;
  const closeWhenBack = context.node.config.closeBack !== false;
  const titleTemplate = renderTemplate(
    configText(context, 'title'),
    context.outputs,
  );
  const list =
    renderTemplate(configText(context, 'todoList'), context.outputs).trim() ||
    DEFAULT_LIST;
  const parent = renderTemplate(
    configText(context, 'todoParent') || DEFAULT_PARENT,
    context.outputs,
  ).trim();

  const results = await checkAll(targets, attempts, pauseMs);
  await saveMonitorStatus(context, targets, results);
  await savePingResults(context, targets, results);
  const subjects = targets.map((target) => subjectOf(context, target));
  const [open, before] = await Promise.all([
    openFor(context, targets),
    previousDown(context),
  ]);
  // Com quem crie a notificação ou a tarefa, conta o que está aberto (fechou = pode voltar a
  // avisar); sem ninguém, só a execução anterior evita repetir a cada volta.
  const tracked = tracksOpen(context, notify, todo);
  const wasDown = (index: number) =>
    open[index].notice ||
    open[index].task ||
    (!tracked && before.has(targets[index].key));
  const at = lisbonTime(new Date());

  const ok: Record<string, unknown>[] = [];
  const down: Record<string, unknown>[] = [];
  const newDown: Record<string, unknown>[] = [];
  const back: Record<string, unknown>[] = [];
  const backServices: BackService[] = [];

  for (const [index, target] of targets.entries()) {
    const result = results[index];
    const subject = subjects[index];
    const base = {
      key: target.key,
      name: target.name,
      url: target.url,
      server: target.server,
      vmid: target.vmid,
      accountId: target.accountId,
    };
    const error = result.error ?? 'Não respondeu';
    const title = pingTitle(titleTemplate, {
      service: target.name,
      server: target.server,
      url: target.url,
      error,
      vmid: target.vmid,
    }).slice(0, 200);
    if (result.up) {
      ok.push({ ...base, ms: result.latencyMs });
      if (wasDown(index)) {
        back.push({ ...base, title, ms: result.latencyMs });
        backServices.push({ target, title, ms: result.latencyMs });
      }
      continue;
    }
    const isNew = !wasDown(index);
    const item = {
      ...base,
      error,
      title,
      new: isNew,
      notificationOpen: open[index].notice,
      taskOpen: open[index].task,
    };
    down.push(item);
    if (isNew) newDown.push(item);
    // "Só quedas novas": cria só o que falta (a notificação ou a tarefa que não estão abertas).
    const makeNotice = notify && (!onlyNew || !open[index].notice);
    const makeTask = todo && (!onlyNew || !open[index].task);
    if (!makeNotice && !makeTask) continue;
    const details = [
      `Endereço: ${target.url}`,
      `Erro: ${error}`,
      `Hora: ${at}`,
      target.server
        ? `Servidor: ${target.server}${target.vmid ? ` · CT/VM ${target.vmid}` : ''}`
        : '',
      `Visto pelo workflow «${context.workflow.name}».`,
    ]
      .filter(Boolean)
      .join('\n');
    if (makeNotice) {
      await context.deps.notifications.openUserSubject({
        userId: context.userId,
        subject,
        kind: NotificationKind.SERVICE_DOWN,
        title,
        message: details,
        workflowId: context.workflow.id,
        ...(target.accountId ? { connectedAccountId: target.accountId } : {}),
        ...(target.serverConnectionId
          ? { serverConnectionId: target.serverConnectionId }
          : {}),
      });
    }
    if (makeTask) {
      const created = await context.deps.todos.openSubject(
        context.userId,
        subject,
        {
          list,
          parent: parent || null,
          title,
          notes: details,
          links: /^https?:/i.test(target.url) ? [target.url] : [],
          agentName: `Workflow ${context.workflow.name}`.slice(0, 60),
        },
      );
      Object.assign(item, { todoId: created.id });
    }
  }

  if (closeWhenBack) {
    const closed = await closeBack(context, backServices, at);
    closed.forEach((item, index) =>
      Object.assign(back[index], { closed: item }),
    );
  }

  const text = down
    .map((item) => `${String(item.name)}: ${String(item.error)}`)
    .join('\n');
  return {
    output: {
      total: targets.length,
      downCount: down.length,
      newCount: newDown.length,
      backCount: back.length,
      down,
      newDown,
      back,
      ok,
      text,
    },
    summary: `${targets.length} testados: ${down.length} em baixo${down.length ? ` (${newDown.length} novos)` : ''}${back.length ? `, ${back.length} voltaram` : ''}`,
  };
};
