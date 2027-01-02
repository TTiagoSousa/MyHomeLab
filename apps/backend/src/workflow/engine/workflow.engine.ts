import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { AssistantService } from 'src/assistant/assistant.service';
import { NotificationService } from 'src/notification/notification.service';
import { EmailCronService } from 'src/email-rule-proposal/email-cron.service';
import { TodoService } from 'src/todo/todo.service';
import { CalendarService } from 'src/calendar/calendar.service';
import { BoardService } from 'src/board/board.service';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import { ConnectedAccountService } from 'src/connected-account/connected-account.service';
import { DiskHealthService } from 'src/disk-health/disk-health.service';
import {
  NotificationKind,
  Prisma,
  Workflow,
  WorkflowRun,
  WorkflowRunStatus,
  WorkflowRunStep,
  WorkflowStepStatus,
} from 'src/generated/prisma/client/client';
import {
  getMessageSnippet,
  listMessageRefs,
} from 'src/email-rule/google/gmail-api.client';
import { RunOutputs } from '../helpers/renderTemplate';
import { nextRunnable } from '../helpers/nextRunnable';
import { capOutput, MAX_OUTPUT } from '../helpers/capOutput';
import { capValue } from '../helpers/capValue';
import { dryRunResult } from '../helpers/dryRunResult';
import { tokensToday } from '../helpers/tokensToday';
import { retryPlan } from '../helpers/retryPlan';
import { NODE_RUNNERS, resumeNode } from '../nodes/nodeRunners';
import { ServerConnectionService } from 'src/server-connection/server-connection.service';
import { AppUpdateService } from 'src/app-update/app-update.service';
import { UpdateWorkflowService } from 'src/app-update/update-workflow.service';
import { NodeContext, StepProgress } from '../nodes/nodeContext';
import { gmailAccounts, tokenCache } from '../nodes/gmailAccess';
import { latestGithubIssue } from './pollGithubTrigger';
import { callChainOf } from '../nodes/runSubworkflow';
import {
  CHILD_TRIGGERS,
  ERROR_PORT,
  ERROR_TRIGGER,
  FOR_EACH_TRIGGER,
  ITEM_PORT,
  NodeResult,
  RESTART_TRIGGER,
  SUBWORKFLOW_TRIGGER,
  WorkflowGraph,
  WorkflowNode,
  WorkflowSettings,
  isWriteNode,
} from '../workflow.types';
import { WorkflowService } from '../workflow.service';
import { isRepeatableWrite } from '../helpers/repeatableWrite';
import { ENGINE_TX, withDbRetry } from '../helpers/transientDbError';
import { openRunSignal } from './runAborts';
import type {
  SimulationResult,
  SimulationStep,
} from '../helpers/simulationTypes';

/** Um nó que estava a correr quando o backend parou fica assim (repete-se uma vez). */
export const INTERRUPTED = 'Interrompido por um reinício do MyHomeLab.';
/** Um nó que muda coisas e foi interrompido a meio: não se repete sozinho. */
const INTERRUPTED_WRITE =
  'Interrompido a meio por um reinício. Este passo muda coisas (envia, apaga, cria…) e pode já ter feito a ação, por isso não o repito sozinho: vê e corre de novo se for preciso.';
const MAX_INTERRUPTIONS = 1;
/** Uma simulação nunca corre mais passos do que isto (um desenho tem no máximo 100). */
const MAX_SIMULATED_STEPS = 200;
const OPEN_STATUSES: WorkflowRunStatus[] = [
  WorkflowRunStatus.QUEUED,
  WorkflowRunStatus.RUNNING,
  WorkflowRunStatus.WAITING,
];

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

type RunWithWorkflow = WorkflowRun & { workflow: Workflow };

/** O que uma volta do motor leva de passo para passo. */
interface RunState {
  run: RunWithWorkflow;
  graph: WorkflowGraph;
  steps: WorkflowRunStep[];
  outputs: RunOutputs;
  names: Record<string, string>;
  done: Set<string>;
  /** A saída por onde seguiu cada passo que já correu. */
  ports: Map<string, string>;
  pending: string[];
}

/** Como acabou um ramo de uma simulação e o que o último passo deu. */
interface BranchResult {
  status: 'done' | 'failed';
  error: string | null;
  last: Record<string, unknown> | null;
}

/**
 * O tempo máximo de um passo (min): o da config, ou 15 num agente, 30 no "Correr as regras"
 * (com muitas contas e o Gmail lento, 5 não chegavam) e 5 nos outros.
 */
const timeoutMs = (node: WorkflowNode) => {
  const minutes = Number(node.config.timeoutMinutes);
  const fallback =
    node.type === 'agent'
      ? 15
      : node.type === 'gmail' && node.config.operation === 'rules.run'
        ? 30
        : 5;
  return (
    Math.min(
      120,
      Math.max(1, Number.isFinite(minutes) && minutes > 0 ? minutes : fallback),
    ) * 60_000
  );
};

/** O erro de um passo que passou do tempo máximo (pode ainda estar a correr por trás). */
class StepTimeoutError extends Error {}

/** O teto de tokens do dia foi atingido (não vale a pena repetir o passo). */
class TokenCapError extends Error {}

/** A execução foi cancelada enquanto o passo corria. */
class RunCancelledError extends Error {}

/**
 * Corre o nó com tempo máximo: um passo pendurado não prende o workflow para sempre. No
 * fim do tempo aborta o `signal` do contexto (os nós que o usam param a meio) e o erro diz
 * onde o passo ia (`progress.at`, se o nó o escreve). Com `cancel` (o sinal da execução),
 * cancelar a execução também o aborta e não espera por ele.
 */
function withTimeout<T>(
  run: (signal: AbortSignal, progress: StepProgress) => Promise<T>,
  ms: number,
  cancel?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  const progress: StepProgress = {};
  let timer: NodeJS.Timeout | undefined;
  let onCancel: (() => void) | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(
        new StepTimeoutError(
          `Passou do tempo máximo (${Math.round(ms / 60_000)} min).` +
            (progress.at ? ` Ia em: ${progress.at}.` : ''),
        ),
      );
    }, ms);
    onCancel = () => {
      controller.abort();
      reject(new RunCancelledError('Cancelada.'));
    };
    if (cancel?.aborted) onCancel();
    else cancel?.addEventListener('abort', onCancel, { once: true });
  });
  return Promise.race([
    Promise.resolve().then(() => run(controller.signal, progress)),
    limit,
  ]).finally(() => {
    clearTimeout(timer);
    if (onCancel) cancel?.removeEventListener('abort', onCancel);
  });
}

/** Um passo que muda coisas e que não se pode repetir sem mal (enviar, apagar, criar…). */
const fragileWrite = (node: Pick<WorkflowNode, 'type' | 'config'>) =>
  isWriteNode(node) && !isRepeatableWrite(node);

/** "Se falhar: continuar": o erro fica no passo e a execução segue pela saída normal. */
const continuesOnFailure = (node: WorkflowNode) =>
  node.config.onFail === 'continue';

/** Um passo que muda coisas e passou do tempo: pode ter feito a ação, por isso não se repete. */
const TIMEOUT_WRITE =
  'Este passo muda coisas (envia, apaga, cria…) e pode já ter feito a ação, por isso não o repito sozinho: vê e corre de novo se for preciso.';

/** Uma linha que diz qual é o item (o assunto de um email, o nome, o próprio texto). */
const itemPreview = (item: unknown): string => {
  if (item === null || item === undefined) return '';
  if (typeof item !== 'object')
    return typeof item === 'string' ? item.slice(0, 120) : JSON.stringify(item);
  const record = item as Record<string, unknown>;
  const label = ['subject', 'name', 'title', 'from', 'id']
    .map((key) => record[key])
    .find((value) => typeof value === 'string' && value.trim());
  return (typeof label === 'string' ? label : JSON.stringify(item)).slice(
    0,
    120,
  );
};

const triggerDataOf = (run: Pick<WorkflowRun, 'triggerData'>) =>
  (run.triggerData ?? {}) as Record<string, unknown>;

/** O que um passo deu da última vez numa execução (o resultado de uma volta ou de um "Correr workflow"). */
const lastOutputOf = (
  steps: Pick<WorkflowRunStep, 'status' | 'output'>[],
): Record<string, unknown> | null => {
  const last = [...steps]
    .reverse()
    .find((step) => step.status === WorkflowStepStatus.DONE);
  return last ? ((last.output ?? {}) as Record<string, unknown>) : null;
};

/**
 * O motor: corre uma execução nó a nó e guarda cada passo (o que deu, por onde seguiu)
 * junto com a fila (`pending`), na mesma transação — um reinício continua do último
 * passo guardado sem saltar nada. Um passo com vários "pais" espera pelos ramos que
 * ainda podem chegar (junção). Um "Esperar" pára a execução até à hora; um "Parar"
 * acaba-a; um "Para cada" cria uma execução-filha por item e espera que acabem todas; um
 * "Correr workflow" cria a execução do outro e (se pedido) espera por ela. Uma falha
 * repete se o nó o pedir, segue pela saída "erro" se houver, ou acaba a execução como
 * falhada (avisa e corre o workflow de erro, se houver). Uma execução cancelada nunca
 * volta: todas as mudanças de estado só valem se ela ainda estiver a correr.
 */
@Injectable()
export class WorkflowEngine implements OnModuleInit {
  private readonly logger = new Logger(WorkflowEngine.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly assistant: AssistantService,
    private readonly notifications: NotificationService,
    private readonly emailCron: EmailCronService,
    private readonly todos: TodoService,
    private readonly calendar: CalendarService,
    private readonly board: BoardService,
    private readonly accounts: PrismaConnectedAccountRepository,
    private readonly workflows: WorkflowService,
    private readonly servers: ServerConnectionService,
    private readonly updates: AppUpdateService,
    private readonly updateFlow: UpdateWorkflowService,
    private readonly connected: ConnectedAccountService,
    private readonly diskHealth: DiskHealthService,
  ) {}

  /** O serviço dos workflows (e as ferramentas do Jarvis) simulam pelo motor. */
  onModuleInit() {
    this.workflows.useSimulator((userId, workflow, graph, data) =>
      this.simulate(userId, workflow, graph, data),
    );
  }

  /**
   * Avança a execução até parar (acabar, esperar, falhar). Cancelá-la a meio aborta o
   * passo que está a correr.
   */
  async advance(runId: string): Promise<void> {
    const { signal, release } = openRunSignal(runId);
    try {
      await this.advanceRun(runId, signal);
    } finally {
      release();
    }
  }

  private async advanceRun(runId: string, cancel: AbortSignal): Promise<void> {
    const run = await this.prisma.workflowRun.findUnique({
      where: { id: runId },
      include: { workflow: true },
    });
    if (!run || run.status !== WorkflowRunStatus.RUNNING) return;
    const graph = run.graph as unknown as WorkflowGraph;
    let steps = await this.prisma.workflowRunStep.findMany({
      where: { runId },
      orderBy: { startedAt: 'asc' },
    });
    // Um passo ainda "a correr" de uma volta anterior (a base falhou ao guardá-lo): ninguém
    // está a tratar dele, por isso trata-se como interrompido antes de seguir.
    const stale = steps.filter(
      (step) => step.status === WorkflowStepStatus.RUNNING,
    );
    if (stale.length) {
      for (const step of stale) await this.recoverStep(run, step);
      if (await this.cancelled(runId)) return;
      steps = await this.prisma.workflowRunStep.findMany({
        where: { runId },
        orderBy: { startedAt: 'asc' },
      });
    }
    const state: RunState = {
      run,
      graph,
      steps,
      outputs: { ...((run.seed ?? {}) as RunOutputs) },
      names: {},
      done: new Set<string>(),
      ports: new Map<string, string>(),
      pending: [...run.pending],
    };
    for (const id of Object.keys(state.outputs)) {
      state.done.add(id);
      state.names[id] = graph.nodes.find((node) => node.id === id)?.name ?? id;
    }
    for (const step of steps) {
      // Um passo falhado com saída seguiu em frente: pela saída "erro" ou, com "Se falhar:
      // continuar", pela saída normal.
      const handledFailure =
        step.status === WorkflowStepStatus.FAILED && Boolean(step.port);
      if (step.status !== WorkflowStepStatus.DONE && !handledFailure) continue;
      state.outputs[step.nodeId] = (step.output ?? {}) as Record<
        string,
        unknown
      >;
      state.names[step.nodeId] = step.nodeName;
      state.done.add(step.nodeId);
      state.ports.set(step.nodeId, step.port ?? 'out');
    }

    while (state.pending.length) {
      if (await this.cancelled(runId)) return;
      const nodeId = nextRunnable(graph, state.pending, state.done);
      const rest = state.pending.filter((id) => id !== nodeId);
      const node = graph.nodes.find((item) => item.id === nodeId);
      if (!node) {
        state.pending = rest;
        await this.savePending(runId, state.pending);
        continue;
      }
      if (state.done.has(nodeId)) {
        // Já correu mas a fila não chegou a ser guardada: segue pela saída que deu.
        const port = state.ports.get(nodeId);
        state.pending = port
          ? [...rest, ...this.next(graph, nodeId, port, state.done, rest)]
          : rest;
        await this.savePending(runId, state.pending);
        continue;
      }

      const failures = steps.filter(
        (step) =>
          step.nodeId === nodeId &&
          step.status === WorkflowStepStatus.FAILED &&
          step.error !== INTERRUPTED,
      );
      // Um "Esperar", uma espera pelas voltas ou pelo workflow chamado, que já acabou.
      const waiting = await this.prisma.workflowRunStep.findFirst({
        where: { runId, nodeId, status: WorkflowStepStatus.WAITING },
      });
      if (waiting) {
        if (waiting.waitUntil && waiting.waitUntil > new Date()) {
          await this.setRun(runId, {
            status: WorkflowRunStatus.WAITING,
            waitUntil: waiting.waitUntil,
          });
          return;
        }
        if (!waiting.waitUntil && (await this.openChildren(runId, nodeId))) {
          await this.setRun(runId, {
            status: WorkflowRunStatus.WAITING,
            waitUntil: null,
          });
          return;
        }
        let resumed: NodeResult;
        try {
          if (waiting.waitUntil) {
            const saved = (waiting.output ?? {}) as Record<string, unknown>;
            const summary = waiting.summary ?? '';
            resumed = (await resumeNode(
              this.contextFor(run, graph, node, state),
              saved,
              summary,
            )) ?? { output: saved, summary };
          } else {
            resumed = await this.childrenResult(run, node, waiting);
          }
        } catch (error) {
          if (
            !(await this.onFailure(
              state,
              node,
              waiting,
              errorText(error),
              failures.length + 1,
              rest,
              // A ação já foi feita antes da espera: a nova tentativa volta a esperar
              // (retoma) ou, num "Correr workflow", continua a execução chamada do passo
              // que falhou — não a repete.
              waiting,
            ))
          )
            return;
          continue;
        }
        if (!(await this.onSuccess(state, node, waiting.id, resumed, rest)))
          return;
        continue;
      }

      const step = await this.prisma.workflowRunStep.create({
        data: {
          runId,
          nodeId,
          nodeName: node.name,
          nodeType: node.type,
          attempt: failures.length + 1,
        },
      });
      const context = this.contextFor(run, graph, node, state);

      let result: NodeResult;
      try {
        await this.checkTokenCap(run.workflowId, run.workflow.settings, node);
        result = await withTimeout(
          (signal, progress) =>
            this.runNode(node, { ...context, signal, progress }),
          timeoutMs(node),
          cancel,
        );
        if (result.children && run.trigger === FOR_EACH_TRIGGER) {
          throw new Error(
            'Um "Para cada" dentro de outro não dá: usa um "Correr workflow" na volta.',
          );
        }
      } catch (error) {
        if (error instanceof RunCancelledError) return;
        const unsafe = error instanceof StepTimeoutError && fragileWrite(node);
        if (
          !(await this.onFailure(
            state,
            node,
            step,
            unsafe ? `${errorText(error)} ${TIMEOUT_WRITE}` : errorText(error),
            failures.length + 1,
            rest,
            undefined,
            unsafe || error instanceof TokenCapError,
          ))
        )
          return;
        continue;
      }
      if (!(await this.onSuccess(state, node, step.id, result, rest))) return;
    }

    await this.finish(run, null, '');
  }

  /** O runner do tipo do nó; um tipo que já não existe (uma execução antiga) explica-se. */
  private runNode(node: WorkflowNode, context: NodeContext) {
    const runner = NODE_RUNNERS[node.type];
    if (!runner) {
      throw new Error(
        `Este passo é de um tipo que já não existe («${node.type}»): corre o workflow de novo com o desenho de agora.`,
      );
    }
    return runner(context);
  }

  /**
   * O teto de custo: um passo de IA ou de agente não corre se o workflow já gastou hoje os
   * tokens do teto (`settings.maxTokensPerDay`; sem valor ou 0 = sem teto). Vale também
   * para os testes e as simulações.
   */
  private async checkTokenCap(
    workflowId: string,
    settings: unknown,
    node: WorkflowNode,
  ) {
    if (node.type !== 'ai' && node.type !== 'agent') return;
    const limit = Number(
      ((settings ?? {}) as WorkflowSettings).maxTokensPerDay,
    );
    if (!Number.isFinite(limit) || limit <= 0) return;
    const spent = await tokensToday(this.prisma, workflowId);
    if (spent >= limit) {
      throw new TokenCapError(
        `Este workflow já gastou hoje ${spent} tokens (o teto é ${limit}). Muda o teto nas definições do workflow se for preciso.`,
      );
    }
  }

  /**
   * Um passo que correu bem: guarda-o (com a fila, na mesma transação) e segue. Um
   * "Esperar", um "Para cada" com voltas ou um "Correr workflow" que espera param a
   * execução. Devolve false quando a execução não continua agora.
   */
  private async onSuccess(
    state: RunState,
    node: WorkflowNode,
    stepId: string,
    result: NodeResult,
    rest: string[],
  ): Promise<boolean> {
    const { run, graph } = state;
    let output = capOutput(result.output);
    const tokens = {
      tokensIn: result.tokensIn ?? 0,
      tokensOut: result.tokensOut ?? 0,
    };
    const runTokens = {
      tokensIn: { increment: tokens.tokensIn },
      tokensOut: { increment: tokens.tokensOut },
    };
    const summary = result.summary.slice(0, 2000);
    // Cancelada enquanto o passo corria: o passo fica cancelado (só guarda o que gastou) e
    // a execução não segue.
    if (await this.cancelled(run.id)) {
      if (tokens.tokensIn || tokens.tokensOut) {
        await this.prisma.workflowRunStep.updateMany({
          where: { id: stepId },
          data: tokens,
        });
      }
      return false;
    }
    const openStep = {
      id: stepId,
      status: {
        in: [WorkflowStepStatus.RUNNING, WorkflowStepStatus.WAITING],
      },
    };

    if (result.waitUntil) {
      const waitUntil = result.waitUntil;
      await withDbRetry(() =>
        this.prisma.$transaction(
          [
            this.prisma.workflowRunStep.updateMany({
              where: openStep,
              data: {
                status: WorkflowStepStatus.WAITING,
                output: output as Prisma.InputJsonValue,
                summary,
                waitUntil,
                ...tokens,
              },
            }),
            this.prisma.workflowRun.updateMany({
              where: { id: run.id, status: WorkflowRunStatus.RUNNING },
              data: {
                status: WorkflowRunStatus.WAITING,
                waitUntil,
                ...runTokens,
              },
            }),
          ],
          ENGINE_TX,
        ),
      );
      return false;
    }

    const items = result.children?.items ?? [];
    const starts = [
      ...new Set(
        graph.edges
          .filter((edge) => edge.from === node.id && edge.port === ITEM_PORT)
          .map((edge) => edge.to),
      ),
    ];
    if (result.children && items.length && starts.length) {
      const children = this.childRuns(
        run,
        node,
        state.outputs,
        items,
        starts,
        result.children.concurrency,
      );
      await this.waitForChildren(
        run,
        stepId,
        { count: output.count, total: output.total },
        summary,
        tokens,
        children,
      );
      return false;
    }
    if (result.children) {
      output = { count: 0, total: output.total ?? 0, failed: 0, results: [] };
    }

    let subRun: Prisma.WorkflowRunUncheckedCreateInput | null = null;
    if (result.subworkflow) {
      const target = await this.prisma.workflow.findFirst({
        where: { id: result.subworkflow.workflowId, userId: run.userId },
      });
      if (!target) {
        return this.onFailure(
          state,
          node,
          { id: stepId },
          'O workflow a correr já não existe.',
          1,
          rest,
        );
      }
      subRun = {
        ...this.workflows.runData(target, SUBWORKFLOW_TRIGGER, {
          data: result.subworkflow.data,
          callChain: [...callChainOf(triggerDataOf(run)), run.workflowId],
          parentNodeId: node.id,
        }),
        parentRunId: run.id,
      };
      if (result.subworkflow.wait) {
        await this.waitForChildren(run, stepId, output, summary, tokens, [
          subRun,
        ]);
        return false;
      }
    }

    const port = result.port ?? 'out';
    const created = subRun
      ? await this.prisma.workflowRun.create({ data: subRun })
      : null;
    if (created) output = { ...output, runId: created.id };
    const next = result.stop
      ? []
      : this.next(graph, node.id, port, state.done, rest);
    const pending = [...rest, ...next];
    const doneOutput = output;
    const [, saved] = await withDbRetry(() =>
      this.prisma.$transaction(
        [
          this.prisma.workflowRunStep.updateMany({
            where: openStep,
            data: {
              status: WorkflowStepStatus.DONE,
              port,
              output: doneOutput as Prisma.InputJsonValue,
              summary,
              finishedAt: new Date(),
              waitUntil: null,
              ...tokens,
            },
          }),
          this.prisma.workflowRun.updateMany({
            where: { id: run.id, status: WorkflowRunStatus.RUNNING },
            data: { pending, ...runTokens },
          }),
        ],
        ENGINE_TX,
      ),
    );
    state.outputs[node.id] = output;
    state.names[node.id] = node.name;
    state.done.add(node.id);
    state.ports.set(node.id, port);
    state.pending = pending;
    // Cancelada enquanto o passo corria: o passo fica (fez o que fez), a execução não segue.
    if (!saved.count) return false;

    if (result.stop) {
      await this.finish(
        run,
        result.stop.status === 'failed' ? node : null,
        result.stop.message,
        result.stop.restart,
      );
      return false;
    }
    return true;
  }

  /**
   * Um passo que falhou: repete mais tarde (se o nó o pedir), segue pela saída "erro" (se
   * houver) ou acaba a execução como falhada. Devolve false quando não continua agora.
   * Cada nova tentativa espera o dobro da anterior (5, 10, 20… min, no máximo 1 dia). Com
   * `resumeFrom` (falhou ao retomar uma espera), a nova tentativa volta a esperar com o que
   * o passo já tinha feito, em vez de o correr de novo. `noRetry`: não repete (um passo
   * que muda coisas e passou do tempo pode ter feito a ação). Sem saída "erro" e com "Se
   * falhar: continuar", o erro fica no passo e a execução segue pela saída normal.
   */
  private async onFailure(
    state: RunState,
    node: WorkflowNode,
    step: Pick<WorkflowRunStep, 'id'>,
    message: string,
    attempt: number,
    rest: string[],
    resumeFrom?: Pick<WorkflowRunStep, 'output' | 'summary' | 'waitUntil'>,
    noRetry = false,
  ): Promise<boolean> {
    const { run, graph } = state;
    // Cancelada enquanto o passo corria: o passo fica cancelado e nada segue.
    if (await this.cancelled(run.id)) return false;
    // Lido antes de mudar o passo (a espera que estava a ser retomada).
    const resumedWait = resumeFrom?.waitUntil ?? null;
    const resumed = resumeFrom
      ? { output: resumeFrom.output, summary: resumeFrom.summary }
      : null;
    const retries = noRetry
      ? 0
      : Math.min(5, Math.max(0, Number(node.config.retries) || 0));
    const errorTargets = this.next(
      graph,
      node.id,
      ERROR_PORT,
      state.done,
      rest,
    );
    const retrying = attempt <= retries;
    const continuing =
      !retrying && !errorTargets.length && continuesOnFailure(node);
    const continueTargets = continuing
      ? this.next(graph, node.id, 'out', state.done, rest)
      : [];
    const minutes = Math.min(
      1440,
      Math.max(1, Number(node.config.retryMinutes) || 5) *
        2 ** Math.max(0, attempt - 1),
    );
    const until = new Date(Date.now() + minutes * 60_000);
    const handled = !retrying && (errorTargets.length > 0 || continuing);
    const handledPort = errorTargets.length ? ERROR_PORT : 'out';
    const pending = [
      ...rest,
      ...(errorTargets.length ? errorTargets : continueTargets),
    ];
    const stepUpdate = () =>
      this.prisma.workflowRunStep.update({
        where: { id: step.id },
        data: {
          status: WorkflowStepStatus.FAILED,
          error: message.slice(0, 4000),
          summary: (retrying
            ? `${message} · nova tentativa daqui a ${minutes} min`
            : continuing
              ? `${message} · continua (Se falhar: continuar)`
              : message
          ).slice(0, 300),
          finishedAt: new Date(),
          waitUntil: retrying ? until : null,
          ...(handled ? { port: handledPort, output: { error: message } } : {}),
        },
      });
    const childRetry =
      retrying && resumed && !resumedWait && node.type === 'subworkflow'
        ? await this.childRetry(run, node, until)
        : null;
    const resumeStep = () =>
      retrying && resumed && (resumedWait || childRetry)
        ? [
            this.prisma.workflowRunStep.create({
              data: {
                runId: run.id,
                nodeId: node.id,
                nodeName: node.name,
                nodeType: node.type,
                attempt: attempt + 1,
                status: WorkflowStepStatus.WAITING,
                output: resumed.output ?? {},
                summary: resumed.summary,
                waitUntil: childRetry ? null : until,
              },
            }),
            ...(childRetry
              ? [this.prisma.workflowRun.create({ data: childRetry })]
              : []),
          ]
        : [];
    const [updated] = await withDbRetry(() =>
      this.prisma.$transaction(
        [
          stepUpdate(),
          ...resumeStep(),
          this.prisma.workflowRun.updateMany({
            where: { id: run.id, status: WorkflowRunStatus.RUNNING },
            data: retrying
              ? {
                  status: WorkflowRunStatus.WAITING,
                  // À espera da execução chamada (que só recomeça à hora), sem hora própria.
                  waitUntil: childRetry ? null : until,
                }
              : handled
                ? { pending }
                : {},
          }),
        ],
        ENGINE_TX,
      ),
    );
    state.steps.push(updated);
    if (retrying) return false;
    if (handled) {
      state.outputs[node.id] = { error: message };
      state.names[node.id] = node.name;
      state.done.add(node.id);
      state.ports.set(node.id, handledPort);
      state.pending = pending;
      return !(await this.cancelled(run.id));
    }
    if (await this.cancelled(run.id)) return false;
    await this.fail(run, node, message);
    return false;
  }

  /**
   * A nova tentativa de um "Correr workflow" cuja execução chamada falhou: continua essa
   * execução a partir do passo que falhou (os passos feitos lá — envios, tarefas — não se
   * repetem), à espera até `until`. Sem passo falhado (um «Parar» com falha): null, e o
   * passo corre de novo do início.
   */
  private async childRetry(
    run: RunWithWorkflow,
    node: WorkflowNode,
    until: Date,
  ): Promise<Prisma.WorkflowRunUncheckedCreateInput | null> {
    const children = await this.childrenOf(run.id, node.id);
    const last = children[children.length - 1];
    if (!last || last.status !== WorkflowRunStatus.FAILED) return null;
    const child = await this.prisma.workflowRun.findUnique({
      where: { id: last.id },
      include: { steps: { orderBy: { startedAt: 'asc' } } },
    });
    if (!child) return null;
    const plan = retryPlan(
      child.steps,
      (child.seed ?? {}) as Record<string, unknown>,
      child.pending,
    );
    if (!plan) return null;
    return {
      workflowId: child.workflowId,
      userId: child.userId,
      status: WorkflowRunStatus.WAITING,
      waitUntil: until,
      trigger: SUBWORKFLOW_TRIGGER,
      triggerData: (child.triggerData ?? {}) as Prisma.InputJsonValue,
      graph: child.graph as Prisma.InputJsonValue,
      pending: plan.pending,
      seed: plan.seed as Prisma.InputJsonValue,
      parentRunId: run.id,
    };
  }

  /**
   * O passo fica à espera (sem hora) e a execução também, e as filhas ficam criadas — tudo
   * na mesma transação: um reinício nunca deixa um "Para cada" sem as voltas.
   */
  private async waitForChildren(
    run: RunWithWorkflow,
    stepId: string,
    output: Record<string, unknown>,
    summary: string,
    tokens: { tokensIn: number; tokensOut: number },
    children: Prisma.WorkflowRunUncheckedCreateInput[],
  ) {
    await withDbRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const changed = await tx.workflowRun.updateMany({
          where: { id: run.id, status: WorkflowRunStatus.RUNNING },
          data: {
            status: WorkflowRunStatus.WAITING,
            waitUntil: null,
            tokensIn: { increment: tokens.tokensIn },
            tokensOut: { increment: tokens.tokensOut },
          },
        });
        await tx.workflowRunStep.update({
          where: { id: stepId },
          data: {
            status: changed.count
              ? WorkflowStepStatus.WAITING
              : WorkflowStepStatus.SKIPPED,
            output: output as Prisma.InputJsonValue,
            summary,
            waitUntil: null,
            ...tokens,
          },
        });
        if (!changed.count) return;
        await tx.workflowRun.createMany({ data: children });
      }, ENGINE_TX),
    );
  }

  /**
   * "Para cada": uma execução-filha por item (na fila; o runner dá a vez a `concurrency`
   * de cada vez), que começa nos passos ligados à saída "item" com o que a mãe já tinha —
   * sem a lista inteira — e `{{<nó>.item}}`, `{{<nó>.index}}` e `{{<nó>.count}}`.
   */
  private childRuns(
    run: RunWithWorkflow,
    node: WorkflowNode,
    outputs: RunOutputs,
    items: unknown[],
    starts: string[],
    concurrency: number,
  ): Prisma.WorkflowRunUncheckedCreateInput[] {
    const others = Object.fromEntries(
      Object.entries(outputs).filter(([id]) => id !== node.id),
    );
    const base = capValue(others, MAX_OUTPUT) as RunOutputs;
    return items.map((item, index) => ({
      workflowId: run.workflowId,
      userId: run.userId,
      status: WorkflowRunStatus.QUEUED,
      trigger: FOR_EACH_TRIGGER,
      triggerData: {
        ...triggerDataOf(run),
        parentNodeId: node.id,
        index,
        concurrency,
        itemPreview: itemPreview(item),
      },
      graph: run.graph as Prisma.InputJsonValue,
      pending: starts,
      seed: {
        ...base,
        [node.id]: {
          item: capValue(item, MAX_OUTPUT / 2),
          index,
          count: items.length,
        },
      } as Prisma.InputJsonValue,
      parentRunId: run.id,
    }));
  }

  /** As filhas deste passo (voltas ou o workflow chamado), com os passos que deram. */
  private async childrenOf(runId: string, nodeId: string) {
    const children = await this.prisma.workflowRun.findMany({
      where: { parentRunId: runId, trigger: { in: CHILD_TRIGGERS } },
      orderBy: { startedAt: 'asc' },
      select: {
        id: true,
        status: true,
        error: true,
        trigger: true,
        triggerData: true,
        startedAt: true,
        steps: {
          orderBy: { startedAt: 'asc' },
          select: { status: true, output: true },
        },
      },
    });
    return children.filter(
      (child) => triggerDataOf(child).parentNodeId === nodeId,
    );
  }

  private async openChildren(runId: string, nodeId: string) {
    const children = await this.prisma.workflowRun.findMany({
      where: {
        parentRunId: runId,
        trigger: { in: CHILD_TRIGGERS },
        status: { in: OPEN_STATUSES },
      },
      select: { triggerData: true },
    });
    return children.filter(
      (child) => triggerDataOf(child).parentNodeId === nodeId,
    ).length;
  }

  /**
   * O que o passo dá quando as filhas acabaram: no "Para cada", o que cada volta deu
   * (`results`, pela ordem dos itens) e quantas falharam; no "Correr workflow", o que o
   * outro deu (ou falha, se ele falhou).
   */
  private async childrenResult(
    run: RunWithWorkflow,
    node: WorkflowNode,
    waiting: WorkflowRunStep,
  ): Promise<NodeResult> {
    const children = await this.childrenOf(run.id, node.id);
    const before = (waiting.output ?? {}) as Record<string, unknown>;
    if (node.type === 'subworkflow') {
      const child = children[children.length - 1];
      if (!child) throw new Error('A execução chamada desapareceu.');
      if (child.status === WorkflowRunStatus.FAILED)
        throw new Error(`O workflow chamado falhou: ${child.error ?? ''}`);
      if (child.status === WorkflowRunStatus.CANCELLED)
        throw new Error('A execução do workflow chamado foi cancelada.');
      const last = lastOutputOf(child.steps) ?? {};
      return {
        output: { ...last, result: last, runId: child.id, name: before.name },
        summary: `«${typeof before.name === 'string' ? before.name : ''}» acabou`,
      };
    }
    const ordered = [...children].sort(
      (a, b) =>
        Number(triggerDataOf(a).index ?? 0) -
        Number(triggerDataOf(b).index ?? 0),
    );
    const failed = ordered.filter(
      (child) => child.status !== WorkflowRunStatus.DONE,
    ).length;
    return {
      output: {
        count: ordered.length,
        total: before.total ?? ordered.length,
        failed,
        results: ordered.map(
          (child) =>
            lastOutputOf(child.steps) ??
            (child.error ? { error: child.error } : {}),
        ),
      },
      summary: `${ordered.length} voltas${failed ? ` · ${failed} falharam` : ''}`,
    };
  }

  /**
   * As execuções paradas à espera das filhas (sem hora) cujas filhas já acabaram todas
   * voltam a correr. O runner chama isto em cada volta.
   */
  async wakeFinishedParents(): Promise<void> {
    const parents = await this.prisma.workflowRun.findMany({
      where: { status: WorkflowRunStatus.WAITING, waitUntil: null },
      take: 200,
      select: {
        id: true,
        steps: {
          where: { status: WorkflowStepStatus.WAITING, waitUntil: null },
          select: { nodeId: true },
        },
      },
    });
    for (const parent of parents) {
      const nodes = parent.steps.map((step) => step.nodeId);
      let open = 0;
      for (const nodeId of nodes)
        open += await this.openChildren(parent.id, nodeId);
      if (open) continue;
      await this.prisma.workflowRun.updateMany({
        where: {
          id: parent.id,
          status: WorkflowRunStatus.WAITING,
          waitUntil: null,
        },
        data: { status: WorkflowRunStatus.RUNNING },
      });
    }
  }

  /** O que o nó recebe: o workflow como estava quando a execução começou (a fotografia). */
  private contextFor(
    run: RunWithWorkflow,
    graph: WorkflowGraph,
    node: WorkflowNode,
    state: Pick<RunState, 'outputs' | 'names'>,
  ): NodeContext {
    const snapshot = graph.workflow;
    return {
      userId: run.userId,
      runId: run.id,
      workflow: {
        id: run.workflowId,
        name: run.workflow.name,
        prompt: snapshot?.prompt ?? run.workflow.prompt,
        agentKey: snapshot ? snapshot.agentKey : run.workflow.agentKey,
        docIds: snapshot?.docIds ?? run.workflow.docIds,
        settings: (run.workflow.settings ?? {}) as WorkflowSettings,
      },
      node,
      graph,
      outputs: state.outputs,
      names: state.names,
      triggerData: { ...triggerDataOf(run), trigger: run.trigger },
      deps: this.deps(),
    };
  }

  /**
   * O que cada nó deu da última vez que correu (para a coluna "Entrada" e os testes): das
   * execuções de topo e, para os passos de dentro de um "Para cada", da última volta (com
   * o item dela).
   */
  async samples(workflowId: string): Promise<RunOutputs> {
    const runs = await this.prisma.workflowRun.findMany({
      where: { workflowId, trigger: { not: FOR_EACH_TRIGGER } },
      orderBy: { startedAt: 'desc' },
      take: 20,
      select: { id: true },
    });
    const steps = await this.prisma.workflowRunStep.findMany({
      where: {
        runId: { in: runs.map((run) => run.id) },
        status: WorkflowStepStatus.DONE,
      },
      orderBy: { startedAt: 'desc' },
      take: 300,
      select: { nodeId: true, output: true },
    });
    const samples: RunOutputs = {};
    for (const step of steps) {
      samples[step.nodeId] ??= (step.output ?? {}) as Record<string, unknown>;
    }
    const child = await this.prisma.workflowRun.findFirst({
      where: { workflowId, trigger: FOR_EACH_TRIGGER },
      orderBy: { startedAt: 'desc' },
      select: {
        triggerData: true,
        seed: true,
        steps: {
          where: { status: WorkflowStepStatus.DONE },
          orderBy: { startedAt: 'desc' },
          select: { nodeId: true, output: true },
        },
      },
    });
    if (child) {
      const forEachId = triggerDataOf(child).parentNodeId;
      const seed = (child.seed ?? {}) as RunOutputs;
      if (typeof forEachId === 'string' && seed[forEachId]) {
        samples[forEachId] = {
          ...(samples[forEachId] ?? {}),
          ...seed[forEachId],
        };
      }
      for (const step of child.steps) {
        samples[step.nodeId] ??= (step.output ?? {}) as Record<string, unknown>;
      }
    }
    return samples;
  }

  /**
   * "Testar passo": corre só este nó com o que os de trás deram (o que veio do editor,
   * senão a última execução). Em simulação (por omissão), um passo que muda coisas não
   * corre: devolve o que faria. Não fica execução nenhuma.
   */
  async testNode(
    userId: string,
    workflow: Workflow,
    graph: WorkflowGraph,
    nodeId: string,
    inputs: RunOutputs,
    dryRun: boolean,
  ) {
    const node = graph.nodes.find((item) => item.id === nodeId);
    if (!node) throw new Error('Esse passo não existe no desenho.');
    const outputs: RunOutputs = {
      ...(await this.samples(workflow.id)),
      ...inputs,
    };
    delete outputs[nodeId];
    const triggerData = await this.testTriggerData(userId, graph, node, {});
    const simulated = dryRun && isWriteNode(node);
    const context = this.testContext(
      userId,
      workflow,
      graph,
      node,
      outputs,
      triggerData,
    );
    if (!simulated)
      await this.checkTokenCap(workflow.id, workflow.settings, node);
    const result = simulated
      ? dryRunResult(node, outputs)
      : await withTimeout(
          (signal, progress) =>
            this.runNode(node, { ...context, signal, progress }),
          timeoutMs(node),
        );
    let output = capOutput(result.output);
    let summary = result.summary;
    // "Correr workflow" testado a sério: começa mesmo o outro (sem esperar por ele).
    if (result.subworkflow) {
      const started = await this.startTestedSubworkflow(
        userId,
        workflow,
        result.subworkflow,
      );
      output = { ...output, runId: started.id };
      summary = `${summary} · começou (vê em Execuções)`;
    }
    const items = result.children?.items ?? [];
    return {
      output: result.children
        ? { ...output, item: items[0] ?? null, index: 0 }
        : output,
      port: result.stop ? 'stop' : (result.port ?? 'out'),
      summary,
      tokens: (result.tokensIn ?? 0) + (result.tokensOut ?? 0),
      dryRun: simulated,
    };
  }

  /** A execução do workflow chamado num "Testar passo" a sério (fica nas Execuções dele). */
  private async startTestedSubworkflow(
    userId: string,
    workflow: Workflow,
    call: NonNullable<NodeResult['subworkflow']>,
  ) {
    const target = await this.prisma.workflow.findFirst({
      where: { id: call.workflowId, userId },
    });
    if (!target) throw new Error('O workflow a correr já não existe.');
    return this.prisma.workflowRun.create({
      data: this.workflows.runData(target, SUBWORKFLOW_TRIGGER, {
        data: call.data,
        callChain: [workflow.id],
      }),
    });
  }

  /**
   * Os dados do gatilho num teste: à mão (com os dados dados), o último email da pesquisa
   * ou a issue aberta mais recente do repositório.
   */
  private async testTriggerData(
    userId: string,
    graph: WorkflowGraph,
    node: WorkflowNode,
    data: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const trigger = graph.nodes.find((item) => item.type === 'trigger');
    const triggerData: Record<string, unknown> = {
      trigger: 'manual',
      ...(Object.keys(data).length ? { data } : {}),
    };
    if (
      node.type === 'trigger' &&
      trigger?.config.mode === 'gmail' &&
      !Object.keys(data).length
    ) {
      triggerData.trigger = 'gmail';
      triggerData.email = await this.latestEmail(userId, trigger);
    }
    if (
      node.type === 'trigger' &&
      trigger?.config.mode === 'github' &&
      !Object.keys(data).length
    ) {
      triggerData.trigger = 'github';
      triggerData.issue = await latestGithubIssue(
        this.accounts,
        userId,
        trigger,
      );
    }
    return triggerData;
  }

  private testContext(
    userId: string,
    workflow: Workflow,
    graph: WorkflowGraph,
    node: WorkflowNode,
    outputs: RunOutputs,
    triggerData: Record<string, unknown>,
  ): NodeContext {
    return {
      userId,
      runId: 'teste',
      workflow: {
        id: workflow.id,
        name: workflow.name,
        prompt: workflow.prompt,
        agentKey: workflow.agentKey,
        docIds: workflow.docIds,
        settings: (workflow.settings ?? {}) as WorkflowSettings,
      },
      node,
      graph,
      outputs,
      names: Object.fromEntries(
        graph.nodes.map((item) => [item.id, item.name]),
      ),
      triggerData,
      deps: this.deps(),
    };
  }

  /**
   * "Simular tudo": corre o desenho inteiro sem guardar execução. Os passos que mudam
   * coisas (Gmail que escreve, tarefas, avisos, agentes, "Correr workflow") não correm:
   * devolvem o que fariam. Os de IA correm a sério (gastam tokens) e os que leem também.
   * O "Esperar" não espera e o "Para cada" corre a volta só com o primeiro item.
   */
  async simulate(
    userId: string,
    workflow: Workflow,
    graph: WorkflowGraph,
    data: Record<string, unknown> = {},
  ): Promise<SimulationResult> {
    const trigger = graph.nodes.find((node) => node.type === 'trigger');
    if (!trigger) throw new Error('O workflow não tem o nó "Quando".');
    const steps: SimulationStep[] = [];
    const triggerData = await this.testTriggerData(
      userId,
      graph,
      trigger,
      data,
    );
    const branch = await this.simulateBranch(
      userId,
      workflow,
      graph,
      [trigger.id],
      {},
      triggerData,
      steps,
    );
    return { status: branch.status, error: branch.error, steps };
  }

  private async simulateBranch(
    userId: string,
    workflow: Workflow,
    graph: WorkflowGraph,
    starts: string[],
    seed: RunOutputs,
    triggerData: Record<string, unknown>,
    steps: SimulationStep[],
  ): Promise<BranchResult> {
    const outputs: RunOutputs = { ...seed };
    const done = new Set(Object.keys(seed));
    let pending = [...starts];
    let last: Record<string, unknown> | null = null;
    while (pending.length && steps.length < MAX_SIMULATED_STEPS) {
      const nodeId = nextRunnable(graph, pending, done);
      const rest = pending.filter((id) => id !== nodeId);
      const node = graph.nodes.find((item) => item.id === nodeId);
      pending = rest;
      if (!node || done.has(nodeId)) continue;
      const simulated = isWriteNode(node);
      const context = this.testContext(
        userId,
        workflow,
        graph,
        node,
        outputs,
        triggerData,
      );
      let result: NodeResult;
      try {
        if (!simulated)
          await this.checkTokenCap(workflow.id, workflow.settings, node);
        result = simulated
          ? dryRunResult(node, outputs)
          : await withTimeout(
              (signal, progress) =>
                this.runNode(node, { ...context, signal, progress }),
              timeoutMs(node),
            );
      } catch (error) {
        const message = errorText(error);
        const errorTargets = this.next(graph, nodeId, ERROR_PORT, done, rest);
        const continues = !errorTargets.length && continuesOnFailure(node);
        const targets = errorTargets.length
          ? errorTargets
          : continues
            ? this.next(graph, nodeId, 'out', done, rest)
            : [];
        steps.push({
          nodeId,
          nodeName: node.name,
          status: 'FAILED',
          port: errorTargets.length ? ERROR_PORT : continues ? 'out' : null,
          output: { error: message },
          summary: message.slice(0, 300),
          error: message,
          dryRun: false,
          tokens: 0,
        });
        if (!errorTargets.length && !continues)
          return { status: 'failed', error: message, last };
        outputs[nodeId] = { error: message };
        done.add(nodeId);
        pending = [...rest, ...targets];
        continue;
      }
      let output = capOutput(result.output);
      let summary = result.summary;
      if (result.children) {
        const items = result.children.items;
        const itemStarts = graph.edges
          .filter((edge) => edge.from === nodeId && edge.port === ITEM_PORT)
          .map((edge) => edge.to);
        let first: BranchResult | null = null;
        if (items.length && itemStarts.length) {
          first = await this.simulateBranch(
            userId,
            workflow,
            graph,
            itemStarts,
            {
              ...outputs,
              [nodeId]: { item: items[0], index: 0, count: items.length },
            },
            triggerData,
            steps,
          );
        }
        output = {
          count: items.length,
          total: output.total ?? items.length,
          failed: first?.status === 'failed' ? 1 : 0,
          results: first ? [first.last ?? {}] : [],
        };
        summary = `${items.length} voltas (simulada só a primeira)`;
      }
      if (result.waitUntil) summary = `${summary} · simulação: não esperou`;
      const port = result.stop ? null : (result.port ?? 'out');
      steps.push({
        nodeId,
        nodeName: node.name,
        status: 'DONE',
        port,
        output,
        summary,
        error: null,
        dryRun: simulated,
        tokens: (result.tokensIn ?? 0) + (result.tokensOut ?? 0),
      });
      outputs[nodeId] = output;
      done.add(nodeId);
      last = output;
      if (result.stop) {
        return result.stop.status === 'failed'
          ? {
              status: 'failed',
              error: result.stop.message || 'Parou aqui.',
              last,
            }
          : { status: 'done', error: null, last };
      }
      pending = [
        ...rest,
        ...this.next(graph, nodeId, port ?? 'out', done, rest),
      ];
    }
    return { status: 'done', error: null, last };
  }

  /** O email mais recente da pesquisa do "Email novo" (o exemplo do teste). */
  private async latestEmail(userId: string, trigger: WorkflowNode) {
    const chosen = Array.isArray(trigger.config.accountIds)
      ? trigger.config.accountIds.filter(
          (id): id is string => typeof id === 'string',
        )
      : [];
    const account = (await gmailAccounts(this.accounts, userId, chosen))[0];
    const access = await tokenCache(this.accounts, userId)(account.id);
    const query =
      (typeof trigger.config.query === 'string' &&
        trigger.config.query.trim()) ||
      'in:inbox';
    const [ref] = await listMessageRefs(access, query, 1);
    if (!ref)
      throw new Error('A pesquisa do gatilho não encontra nenhum email.');
    return {
      id: ref.id,
      threadId: ref.threadId,
      accountId: account.id,
      account: account.email,
      ...(await getMessageSnippet(access, ref.id)),
    };
  }

  private deps(): NodeContext['deps'] {
    return {
      prisma: this.prisma,
      assistant: this.assistant,
      notifications: this.notifications,
      emailCron: this.emailCron,
      todos: this.todos,
      calendar: this.calendar,
      board: this.board,
      accounts: this.accounts,
      servers: this.servers,
      updates: this.updates,
      updateFlow: this.updateFlow,
      connected: this.connected,
      diskHealth: this.diskHealth,
    };
  }

  /** Os nós ligados a esta saída que ainda não correram nem estão na fila. */
  private next(
    graph: WorkflowGraph,
    nodeId: string,
    port: string,
    done: Set<string>,
    pending: string[],
  ): string[] {
    return [
      ...new Set(
        graph.edges
          .filter((edge) => edge.from === nodeId && edge.port === port)
          .map((edge) => edge.to)
          .filter((to) => !done.has(to) && !pending.includes(to)),
      ),
    ];
  }

  /** Muda a execução só se ainda estiver a correr (uma cancelada nunca volta). */
  private async setRun(
    runId: string,
    data: Prisma.WorkflowRunUpdateManyMutationInput,
  ) {
    const changed = await this.prisma.workflowRun.updateMany({
      where: { id: runId, status: WorkflowRunStatus.RUNNING },
      data,
    });
    return changed.count > 0;
  }

  private async savePending(runId: string, pending: string[]) {
    await this.setRun(runId, { pending });
  }

  private async cancelled(runId: string) {
    const current = await this.prisma.workflowRun.findUnique({
      where: { id: runId },
      select: { status: true },
    });
    return current?.status !== WorkflowRunStatus.RUNNING;
  }

  /**
   * Acaba a execução: bem (fecha o aviso de falha — também quando é uma repetição que
   * correu bem) ou mal (um "Parar" com falha). As voltas de um "Para cada" não avisam: a
   * mãe, no fim, avisa se alguma falhou. Com `restart` (um "Recomeçar o workflow"), começa
   * logo outra execução igual, com o desenho de agora (se já houver uma dele em fila, é essa
   * que segue: não se juntam duas). Desligar o workflow pára a cadeia; uma cadeia que
   * começou à mão com o workflow já desligado (`manualDrain`) segue até ao máximo, para
   * esvaziar a coluna. Quando não recomeça, o resumo do último passo diz porquê. Uma
   * cancelada nunca chega aqui.
   */
  private async finish(
    run: RunWithWorkflow,
    failedAt: WorkflowNode | null,
    message: string,
    restart?: number,
  ) {
    if (failedAt) {
      await this.fail(run, failedAt, message || 'Parou aqui.');
      return;
    }
    const finished = await this.setRun(run.id, {
      status: WorkflowRunStatus.DONE,
      finishedAt: new Date(),
      pending: [],
      waitUntil: null,
      ...(message ? { error: null } : {}),
    });
    if (!finished || run.trigger === FOR_EACH_TRIGGER) return;
    if (restart) await this.restartAfter(run, restart);
    const failedLoops = await this.prisma.workflowRun.count({
      where: {
        parentRunId: run.id,
        trigger: FOR_EACH_TRIGGER,
        status: WorkflowRunStatus.FAILED,
      },
    });
    if (failedLoops) {
      await this.notifications
        .openUserSubject({
          userId: run.userId,
          subject: `workflow-failed:${run.workflowId}`,
          kind: NotificationKind.AGENT_NOTICE,
          title: `Workflow «${run.workflow.name}»: ${failedLoops} voltas falharam`,
          message: `A execução acabou, mas ${failedLoops} voltas do «Para cada» falharam. Vê-as na execução (Workflows → Execuções).`,
        })
        .catch(() => undefined);
      return;
    }
    // Passos com "Se falhar: continuar" que falharam: a execução acabou, mas avisa.
    const continued = await this.prisma.workflowRunStep.findMany({
      where: {
        runId: run.id,
        status: WorkflowStepStatus.FAILED,
        port: 'out',
      },
      select: { nodeName: true, error: true },
    });
    if (continued.length) {
      await this.notifications
        .openUserSubject({
          userId: run.userId,
          subject: `workflow-failed:${run.workflowId}`,
          kind: NotificationKind.AGENT_NOTICE,
          title: `Workflow «${run.workflow.name}»: acabou com ${continued.length} passo(s) falhado(s)`,
          message: continued
            .map((step) => `«${step.nodeName}»: ${step.error ?? ''}`)
            .join('\n')
            .slice(0, 4000),
        })
        .catch(() => undefined);
      return;
    }
    await this.notifications
      .resolveUserSubject(
        run.userId,
        `workflow-failed:${run.workflowId}`,
        NotificationKind.AGENT_NOTICE,
      )
      .catch(() => undefined);
  }

  /**
   * O "Recomeçar o workflow" no fim de uma execução: outra igual na fila (com o desenho de
   * agora), salvo se o workflow foi desligado (e a cadeia não é das de esvaziar à mão) ou
   * se já há uma dele em fila. Quando não recomeça, diz porquê no último passo.
   */
  private async restartAfter(run: RunWithWorkflow, restart: number) {
    const current = await this.prisma.workflow.findUnique({
      where: { id: run.workflowId },
    });
    const manualDrain = triggerDataOf(run).manualDrain === true;
    let skipped: string | null = null;
    if (!current) skipped = 'o workflow já não existe';
    else if (!current.enabled && !manualDrain)
      skipped = 'o workflow está desligado';
    else {
      const queued = await this.prisma.workflowRun.count({
        where: {
          workflowId: run.workflowId,
          status: WorkflowRunStatus.QUEUED,
          parentRunId: null,
        },
      });
      if (queued)
        skipped = 'já há uma execução dele na fila (é essa que segue)';
    }
    if (skipped || !current) {
      await this.noteLastStep(run.id, `não recomeçou: ${skipped}`);
      return;
    }
    await this.prisma.workflowRun
      .create({
        data: this.workflows.runData(current, RESTART_TRIGGER, {
          restarts: restart,
          restartedFrom: run.id,
          callChain: callChainOf(triggerDataOf(run)),
          ...(manualDrain ? { manualDrain: true } : {}),
        }),
      })
      .catch((error: unknown) =>
        this.logger.warn(
          `Recomeçar «${run.workflow.name}»: ${errorText(error)}`,
        ),
      );
  }

  /** Junta uma nota ao resumo do último passo feito da execução. */
  private async noteLastStep(runId: string, note: string) {
    const steps = await this.prisma.workflowRunStep.findMany({
      where: { runId, status: WorkflowStepStatus.DONE },
      orderBy: { startedAt: 'asc' },
      select: { id: true, summary: true },
    });
    const last = steps[steps.length - 1];
    if (!last) return;
    await this.prisma.workflowRunStep.update({
      where: { id: last.id },
      data: {
        summary: `${last.summary ? `${last.summary} · ` : ''}${note}`.slice(
          0,
          2000,
        ),
      },
    });
  }

  /**
   * Uma falha fora de um nó (a base, um desenho estragado): acaba a execução como falhada,
   * com o aviso e o workflow de erro, como uma falha num passo.
   */
  async failOutside(runId: string, message: string): Promise<void> {
    const run = await this.prisma.workflowRun.findUnique({
      where: { id: runId },
      include: { workflow: true },
    });
    if (!run) return;
    await this.fail(run, null, message);
    // Nenhum passo fica "a correr" numa execução que já acabou.
    await this.prisma.workflowRunStep.updateMany({
      where: { runId, status: WorkflowStepStatus.RUNNING },
      data: {
        status: WorkflowStepStatus.FAILED,
        error: message.slice(0, 4000),
        summary: message.slice(0, 300),
        finishedAt: new Date(),
      },
    });
  }

  /**
   * Acaba a execução como falhada. Avisa (salvo se o workflow o desligou) e corre o
   * workflow de erro, se houver — nunca a partir de outro workflow de erro nem de um
   * workflow que já está na cadeia (quem chamou quem): sem ciclos. Uma volta de um "Para
   * cada" não avisa: conta na mãe. `node` null = falhou fora de um passo.
   */
  private async fail(
    run: RunWithWorkflow,
    node: WorkflowNode | null,
    message: string,
  ) {
    const changed = await this.prisma.workflowRun.updateMany({
      where: {
        id: run.id,
        status: { in: [WorkflowRunStatus.RUNNING, WorkflowRunStatus.WAITING] },
      },
      data: {
        status: WorkflowRunStatus.FAILED,
        error: (node ? `${node.name}: ${message}` : message).slice(0, 4000),
        finishedAt: new Date(),
        waitUntil: null,
      },
    });
    if (!changed.count || run.trigger === FOR_EACH_TRIGGER) return;
    const onError = ((run.workflow.settings ?? {}) as WorkflowSettings).onError;
    if (onError?.notify !== false) {
      // Uma execução que falha avisa; a seguinte que correr bem fecha o aviso.
      await this.notifications
        .openUserSubject({
          userId: run.userId,
          subject: `workflow-failed:${run.workflowId}`,
          kind: NotificationKind.AGENT_NOTICE,
          title: `Workflow «${run.workflow.name}» falhou`,
          message: (node
            ? `Parou em «${node.name}»: ${message}`
            : `Falhou fora de um passo: ${message}`
          ).slice(0, 4000),
        })
        .catch((error: unknown) =>
          this.logger.warn(`Aviso do workflow: ${errorText(error)}`),
        );
    }
    const chain = [...callChainOf(triggerDataOf(run)), run.workflowId];
    if (
      onError?.workflowId &&
      !chain.includes(onError.workflowId) &&
      run.trigger !== ERROR_TRIGGER
    ) {
      await this.workflows
        .startRun(run.userId, onError.workflowId, ERROR_TRIGGER, {
          data: {
            failedRun: { id: run.id, startedAt: run.startedAt.toISOString() },
            workflow: { id: run.workflowId, name: run.workflow.name },
            error: message,
            node: node
              ? { id: node.id, name: node.name, type: node.type }
              : null,
          },
          callChain: chain,
        })
        .catch((error: unknown) =>
          this.logger.warn(`Workflow de erro: ${errorText(error)}`),
        );
    }
  }

  /**
   * No arranque: os passos que estavam a correr ficam falhados. Um que só lê, ou que muda
   * coisas mas se pode repetir sem mal (etiquetas, arquivar, correr as regras, abrir para
   * estudo), volta a correr (uma vez; à segunda interrupção falha). Um que muda coisas e
   * não se pode repetir (envia, apaga, cria) não volta: pode já ter feito a ação — a
   * execução falha e avisa.
   */
  async recoverInterrupted(): Promise<void> {
    const stuck = await this.prisma.workflowRunStep.findMany({
      where: { status: WorkflowStepStatus.RUNNING },
      select: { id: true, runId: true, nodeId: true },
    });
    for (const step of stuck) {
      const run = await this.prisma.workflowRun.findUnique({
        where: { id: step.runId },
        include: { workflow: true },
      });
      await this.recoverStep(run, step);
    }
  }

  /** Um passo interrompido (ver `recoverInterrupted`). */
  private async recoverStep(
    run: RunWithWorkflow | null,
    step: Pick<WorkflowRunStep, 'id' | 'runId' | 'nodeId'>,
  ) {
    const node = (
      run?.graph as unknown as WorkflowGraph | undefined
    )?.nodes.find((item) => item.id === step.nodeId);
    const unsafe = node ? fragileWrite(node) : false;
    await this.prisma.workflowRunStep.update({
      where: { id: step.id },
      data: {
        status: WorkflowStepStatus.FAILED,
        error: unsafe ? INTERRUPTED_WRITE : INTERRUPTED,
        summary: (unsafe ? INTERRUPTED_WRITE : INTERRUPTED).slice(0, 300),
        finishedAt: new Date(),
      },
    });
    if (!run || !node) return;
    if (unsafe) {
      await this.fail(run, node, INTERRUPTED_WRITE);
      return;
    }
    const interruptions = await this.prisma.workflowRunStep.count({
      where: { runId: step.runId, nodeId: step.nodeId, error: INTERRUPTED },
    });
    if (interruptions > MAX_INTERRUPTIONS)
      await this.fail(run, node, INTERRUPTED);
  }
}
