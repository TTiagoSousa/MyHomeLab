import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { AssistantService } from 'src/assistant/assistant.service';
import { NotificationService } from 'src/notification/notification.service';
import { EmailCronService } from 'src/email-rule-proposal/email-cron.service';
import { TodoService } from 'src/todo/todo.service';
import { BoardService } from 'src/board/board.service';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import {
  NotificationKind,
  Prisma,
  Workflow,
  WorkflowRun,
  WorkflowRunStatus,
  WorkflowStepStatus,
} from 'src/generated/prisma/client/client';
import {
  getMessageSnippet,
  listMessageRefs,
} from 'src/email-rule/google/gmail-api.client';
import { RunOutputs } from '../helpers/renderTemplate';
import { nextRunnable } from '../helpers/nextRunnable';
import { capOutput } from '../helpers/capOutput';
import { dryRunResult } from '../helpers/dryRunResult';
import { NODE_RUNNERS } from '../nodes/nodeRunners';
import { NodeContext } from '../nodes/nodeContext';
import { gmailAccounts, tokenCache } from '../nodes/gmailAccess';
import {
  ERROR_PORT,
  ITEM_PORT,
  NodeResult,
  WorkflowGraph,
  WorkflowNode,
  WorkflowSettings,
  isWriteNode,
} from '../workflow.types';

/** Um nó que estava a correr quando o backend parou fica assim (repete-se uma vez). */
export const INTERRUPTED = 'Interrompido por um reinício do MyHomeLab.';
/** Um nó que muda coisas e foi interrompido a meio: não se repete sozinho. */
const INTERRUPTED_WRITE =
  'Interrompido a meio por um reinício. Este passo muda coisas (envia, apaga, cria…) e pode já ter feito a ação, por isso não o repito sozinho: vê e corre de novo se for preciso.';
const MAX_INTERRUPTIONS = 1;
/** "Para cada": no máximo tantas voltas. */
const MAX_ITEMS = 100;

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

type RunWithWorkflow = WorkflowRun & { workflow: Workflow };

/** O tempo máximo de um passo (min): o da config, ou 15 num agente e 5 nos outros. */
const timeoutMs = (node: WorkflowNode) => {
  const minutes = Number(node.config.timeoutMinutes);
  const fallback = node.type === 'agent' ? 15 : 5;
  return (
    Math.min(
      120,
      Math.max(1, Number.isFinite(minutes) && minutes > 0 ? minutes : fallback),
    ) * 60_000
  );
};

/** Corre o nó com tempo máximo: um passo pendurado não prende o workflow para sempre. */
function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error(`Passou do tempo máximo (${Math.round(ms / 60_000)} min).`),
        ),
      ms,
    );
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

/**
 * O motor: corre uma execução nó a nó e guarda cada passo (o que deu, por onde seguiu)
 * antes de passar ao seguinte. A fila (`pending`) fica na execução, por isso um reinício
 * continua do último passo guardado. Um passo com vários "pais" espera pelos ramos que
 * ainda podem chegar (junção). Um "Esperar" pára a execução até à hora; um "Parar" acaba-a;
 * um "Para cada" cria uma execução-filha por item. Uma falha repete se o nó o pedir, segue
 * pela saída "erro" se houver, ou acaba a execução como falhada e avisa. Uma execução
 * cancelada nunca volta: todas as mudanças de estado só valem se ela ainda estiver a correr.
 */
@Injectable()
export class WorkflowEngine {
  private readonly logger = new Logger(WorkflowEngine.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly assistant: AssistantService,
    private readonly notifications: NotificationService,
    private readonly emailCron: EmailCronService,
    private readonly todos: TodoService,
    private readonly board: BoardService,
    private readonly accounts: PrismaConnectedAccountRepository,
  ) {}

  async advance(runId: string): Promise<void> {
    const run = await this.prisma.workflowRun.findUnique({
      where: { id: runId },
      include: { workflow: true },
    });
    if (!run || run.status !== WorkflowRunStatus.RUNNING) return;
    const graph = run.graph as unknown as WorkflowGraph;
    const steps = await this.prisma.workflowRunStep.findMany({
      where: { runId },
      orderBy: { startedAt: 'asc' },
    });
    const outputs: RunOutputs = {
      ...((run.seed ?? {}) as RunOutputs),
    };
    const names: Record<string, string> = {};
    const done = new Set<string>(Object.keys(outputs));
    for (const step of steps) {
      const errorPath =
        step.status === WorkflowStepStatus.FAILED && step.port === ERROR_PORT;
      if (step.status !== WorkflowStepStatus.DONE && !errorPath) continue;
      outputs[step.nodeId] = (step.output ?? {}) as Record<string, unknown>;
      names[step.nodeId] = step.nodeName;
      done.add(step.nodeId);
    }
    let pending = [...run.pending];

    while (pending.length) {
      if (await this.cancelled(runId)) return;
      const nodeId = nextRunnable(graph, pending, done);
      const rest = pending.filter((id) => id !== nodeId);
      const node = graph.nodes.find((item) => item.id === nodeId);
      if (!node || done.has(nodeId)) {
        pending = rest;
        await this.savePending(runId, pending);
        continue;
      }

      // Um "Esperar" (ou uma nova tentativa) que já chegou à hora acaba e segue.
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
        await this.prisma.workflowRunStep.update({
          where: { id: waiting.id },
          data: {
            status: WorkflowStepStatus.DONE,
            port: 'out',
            finishedAt: new Date(),
          },
        });
        outputs[nodeId] = (waiting.output ?? {}) as Record<string, unknown>;
        names[nodeId] = waiting.nodeName;
        done.add(nodeId);
        pending = [...rest, ...this.next(graph, nodeId, 'out', done, rest)];
        await this.savePending(runId, pending);
        continue;
      }

      const failures = steps.filter(
        (step) =>
          step.nodeId === nodeId &&
          step.status === WorkflowStepStatus.FAILED &&
          step.error !== INTERRUPTED,
      );
      const step = await this.prisma.workflowRunStep.create({
        data: {
          runId,
          nodeId,
          nodeName: node.name,
          nodeType: node.type,
          attempt: failures.length + 1,
        },
      });
      const context = this.contextFor(run, graph, node, outputs, names);

      let result: NodeResult;
      try {
        result = await withTimeout(
          NODE_RUNNERS[node.type](context),
          timeoutMs(node),
        );
      } catch (error) {
        const message = errorText(error);
        const retries = Math.min(
          5,
          Math.max(0, Number(node.config.retries) || 0),
        );
        const errorTargets = this.next(graph, nodeId, ERROR_PORT, done, rest);
        const retrying = failures.length + 1 <= retries;
        const minutes = Math.min(
          1440,
          Math.max(1, Number(node.config.retryMinutes) || 5),
        );
        const until = new Date(Date.now() + minutes * 60_000);
        await this.prisma.workflowRunStep.update({
          where: { id: step.id },
          data: {
            status: WorkflowStepStatus.FAILED,
            error: message.slice(0, 4000),
            summary: (retrying
              ? `${message} · nova tentativa daqui a ${minutes} min`
              : message
            ).slice(0, 300),
            finishedAt: new Date(),
            ...(retrying ? { waitUntil: until } : {}),
            ...(!retrying && errorTargets.length
              ? { port: ERROR_PORT, output: { error: message } }
              : {}),
          },
        });
        steps.push({
          ...step,
          status: WorkflowStepStatus.FAILED,
          error: message,
        });
        if (await this.cancelled(runId)) return;
        if (retrying) {
          await this.setRun(runId, {
            status: WorkflowRunStatus.WAITING,
            waitUntil: until,
          });
          return;
        }
        if (errorTargets.length) {
          outputs[nodeId] = { error: message };
          names[nodeId] = node.name;
          done.add(nodeId);
          pending = [...rest, ...errorTargets];
          await this.savePending(runId, pending);
          continue;
        }
        await this.fail(run, node, message);
        return;
      }

      const output = capOutput(result.output);
      const tokens = {
        tokensIn: result.tokensIn ?? 0,
        tokensOut: result.tokensOut ?? 0,
      };
      if (result.waitUntil) {
        await this.prisma.workflowRunStep.update({
          where: { id: step.id },
          data: {
            status: WorkflowStepStatus.WAITING,
            output: output as Prisma.InputJsonValue,
            summary: result.summary.slice(0, 2000),
            waitUntil: result.waitUntil,
          },
        });
        await this.setRun(runId, {
          status: WorkflowRunStatus.WAITING,
          waitUntil: result.waitUntil,
        });
        return;
      }
      const port = result.port ?? 'out';
      await this.prisma.workflowRunStep.update({
        where: { id: step.id },
        data: {
          status: WorkflowStepStatus.DONE,
          port,
          output: output as Prisma.InputJsonValue,
          summary: result.summary.slice(0, 2000),
          finishedAt: new Date(),
          ...tokens,
        },
      });
      outputs[nodeId] = result.output;
      names[nodeId] = node.name;
      done.add(nodeId);
      // Cancelada enquanto o passo corria: o passo fica (fez o que fez), a execução não segue.
      if (await this.cancelled(runId)) return;

      if (result.stop) {
        await this.finish(
          run,
          result.stop.status === 'failed' ? node : null,
          result.stop.message,
        );
        return;
      }
      if (result.children) {
        await this.spawnChildren(
          run,
          graph,
          node,
          outputs,
          result.children.items,
        );
      }
      pending = [...rest, ...this.next(graph, nodeId, port, done, rest)];
      await this.setRun(runId, {
        pending,
        tokensIn: { increment: tokens.tokensIn },
        tokensOut: { increment: tokens.tokensOut },
      });
    }

    await this.finish(run, null, '');
  }

  /** O que o nó recebe: o workflow como estava quando a execução começou (a fotografia). */
  private contextFor(
    run: RunWithWorkflow,
    graph: WorkflowGraph,
    node: WorkflowNode,
    outputs: RunOutputs,
    names: Record<string, string>,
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
      outputs,
      names,
      triggerData: {
        ...((run.triggerData ?? {}) as Record<string, unknown>),
        trigger: run.trigger,
      },
      deps: this.deps(),
    };
  }

  /**
   * "Para cada": uma execução-filha por item, que começa nos passos ligados à saída "item"
   * com o que a mãe já tinha mais `{{<nó>.item}}` e `{{<nó>.index}}`. Correm logo (não
   * esperam pela vez do workflow: são parte desta execução).
   */
  private async spawnChildren(
    run: RunWithWorkflow,
    graph: WorkflowGraph,
    node: WorkflowNode,
    outputs: RunOutputs,
    items: unknown[],
  ) {
    const starts = [
      ...new Set(
        graph.edges
          .filter((edge) => edge.from === node.id && edge.port === ITEM_PORT)
          .map((edge) => edge.to),
      ),
    ];
    if (!starts.length) return;
    for (const [index, item] of items.slice(0, MAX_ITEMS).entries()) {
      await this.prisma.workflowRun.create({
        data: {
          workflowId: run.workflowId,
          userId: run.userId,
          status: WorkflowRunStatus.RUNNING,
          trigger: 'forEach',
          triggerData: run.triggerData ?? {},
          graph: run.graph as Prisma.InputJsonValue,
          pending: starts,
          seed: capOutput({
            ...outputs,
            [node.id]: { ...(outputs[node.id] ?? {}), item, index },
          }) as Prisma.InputJsonValue,
          parentRunId: run.id,
        },
      });
    }
  }

  /** O que cada nó deu da última vez que correu (para a coluna "Entrada" e os testes). */
  async samples(workflowId: string): Promise<RunOutputs> {
    const runs = await this.prisma.workflowRun.findMany({
      where: { workflowId },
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
    const triggerData: Record<string, unknown> = { trigger: 'manual' };
    if (node.type === 'trigger' && node.config.mode === 'gmail') {
      triggerData.trigger = 'gmail';
      triggerData.email = await this.latestEmail(userId, node);
    }
    const simulated = dryRun && isWriteNode(node);
    const names = Object.fromEntries(
      graph.nodes.map((item) => [item.id, item.name]),
    );
    const context: NodeContext = {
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
      outputs,
      names,
      triggerData,
      deps: this.deps(),
    };
    const result = simulated
      ? dryRunResult(node, outputs)
      : await withTimeout(NODE_RUNNERS[node.type](context), timeoutMs(node));
    return {
      output: capOutput(result.output),
      port: result.port ?? 'out',
      summary: result.summary,
      tokens: (result.tokensIn ?? 0) + (result.tokensOut ?? 0),
      dryRun: simulated,
    };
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
      board: this.board,
      accounts: this.accounts,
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

  /** Acaba a execução: bem (fecha o aviso de falha) ou mal (um "Parar" com falha). */
  private async finish(
    run: RunWithWorkflow,
    failedAt: WorkflowNode | null,
    message: string,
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
    if (!finished || run.parentRunId) return;
    await this.notifications
      .resolveUserSubject(
        run.userId,
        `workflow-failed:${run.workflowId}`,
        NotificationKind.AGENT_NOTICE,
      )
      .catch(() => undefined);
  }

  private async fail(
    run: RunWithWorkflow,
    node: WorkflowNode,
    message: string,
  ) {
    const changed = await this.prisma.workflowRun.updateMany({
      where: {
        id: run.id,
        status: { in: [WorkflowRunStatus.RUNNING, WorkflowRunStatus.WAITING] },
      },
      data: {
        status: WorkflowRunStatus.FAILED,
        error: `${node.name}: ${message}`.slice(0, 4000),
        finishedAt: new Date(),
        waitUntil: null,
      },
    });
    if (!changed.count) return;
    // Uma execução que falha avisa sempre; a seguinte que correr bem fecha o aviso.
    await this.notifications
      .openUserSubject({
        userId: run.userId,
        subject: `workflow-failed:${run.workflowId}`,
        kind: NotificationKind.AGENT_NOTICE,
        title: `Workflow «${run.workflow.name}» falhou`,
        message: `Parou em «${node.name}»: ${message}`.slice(0, 4000),
      })
      .catch((error: unknown) =>
        this.logger.warn(`Aviso do workflow: ${errorText(error)}`),
      );
  }

  /**
   * No arranque: os passos que estavam a correr ficam falhados. Um que só lê volta a
   * correr (uma vez; à segunda interrupção falha). Um que muda coisas (envia, apaga, cria)
   * não se repete: pode já ter feito a ação — a execução falha e avisa.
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
      const node = (
        run?.graph as unknown as WorkflowGraph | undefined
      )?.nodes.find((item) => item.id === step.nodeId);
      const write = node ? isWriteNode(node) : false;
      await this.prisma.workflowRunStep.update({
        where: { id: step.id },
        data: {
          status: WorkflowStepStatus.FAILED,
          error: write ? INTERRUPTED_WRITE : INTERRUPTED,
          summary: (write ? INTERRUPTED_WRITE : INTERRUPTED).slice(0, 300),
          finishedAt: new Date(),
        },
      });
      if (!run || !node) continue;
      if (write) {
        await this.fail(run, node, INTERRUPTED_WRITE);
        continue;
      }
      const interruptions = await this.prisma.workflowRunStep.count({
        where: { runId: step.runId, nodeId: step.nodeId, error: INTERRUPTED },
      });
      if (interruptions > MAX_INTERRUPTIONS)
        await this.fail(run, node, INTERRUPTED);
    }
  }
}
