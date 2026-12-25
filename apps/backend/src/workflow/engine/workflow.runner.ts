import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { PrismaService } from 'src/prisma/prisma.service';
import { NotificationService } from 'src/notification/notification.service';
import {
  NotificationKind,
  Workflow,
  WorkflowRunStatus,
} from 'src/generated/prisma/client/client';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import { BoardService } from 'src/board/board.service';
import { WorkflowService } from '../workflow.service';
import { workflowNextRun } from '../helpers/workflowNextRun';
import { inQuietHours } from '../helpers/inQuietHours';
import { missedBy } from '../helpers/missedSchedule';
import { isTransientDbError } from '../helpers/transientDbError';
import {
  FOR_EACH_TRIGGER,
  WorkflowNode,
  WorkflowSettings,
} from '../workflow.types';
import { WorkflowEngine } from './workflow.engine';
import { pollGmailTrigger } from './pollGmailTrigger';
import { pollGithubTrigger } from './pollGithubTrigger';
import { deferUntilActive, instanceActive } from 'src/instance/instanceMode';

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** De quanto em quanto tempo se apagam as execuções antigas. */
const CLEANUP_EVERY_MS = 60 * 60_000;
const DEFAULT_RETENTION_DAYS = 30;
const QUEUED_PER_TICK = 200;
/** No máximo tantas execuções a avançar ao mesmo tempo (as outras esperam pela volta seguinte). */
const MAX_ACTIVE_RUNS = 20;
/** Falhas passageiras da base seguidas numa execução antes de ela falhar de vez. */
const MAX_TRANSIENT_FAILURES = 3;

/** Os gatilhos que vão ver de X em X minutos se há coisas novas (uma execução por cada). */
const POLLED_MODES = ['gmail', 'github'] as const;
type PolledMode = (typeof POLLED_MODES)[number];
const isPolled = (mode: unknown): mode is PolledMode =>
  POLLED_MODES.includes(mode as PolledMode);

const triggerDataOf = (run: { triggerData: unknown }) =>
  (run.triggerData ?? {}) as Record<string, unknown>;

/**
 * De 5 em 5 segundos: lança os gatilhos que chegaram (fora das horas de silêncio), acorda
 * as execuções cujo "Esperar" acabou (e as que esperavam por filhas que já acabaram), dá a
 * vez às que estão em fila (até ao máximo em paralelo de cada workflow — as que estão num
 * "Esperar" não ocupam vez; as voltas de um "Para cada" até ao máximo do passo) e põe o
 * motor a correr as que estão a correr e ninguém está a tratar (no máximo 20 de cada vez).
 * De hora a hora apaga as execuções mais antigas do que o workflow guarda.
 */
@Injectable()
export class WorkflowRunner implements OnApplicationBootstrap {
  private readonly logger = new Logger(WorkflowRunner.name);
  private ticking = false;
  private readonly active = new Set<string>();
  private readonly polling = new Set<string>();
  /** Falhas passageiras da base seguidas, por execução (volta a zero quando avança bem). */
  private readonly transient = new Map<string, number>();
  private lastCleanup = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly workflows: WorkflowService,
    private readonly engine: WorkflowEngine,
    private readonly accounts: PrismaConnectedAccountRepository,
    private readonly notifications: NotificationService,
    private readonly board: BoardService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (deferUntilActive(() => this.onApplicationBootstrap())) return;
    // "Quando uma tarefa entra numa coluna": o quadro avisa e a execução fica em fila.
    this.board.onTaskEntered((entry) => this.workflows.startColumnRuns(entry));
    await this.engine
      .recoverInterrupted()
      .catch((error: unknown) =>
        this.logger.warn(`Execuções interrompidas: ${errorText(error)}`),
      );
    // As tarefas que já estavam numa coluna com gatilho antes de arrancar.
    await this.workflows
      .catchUpColumnRuns()
      .then((started) => {
        if (started)
          this.logger.log(
            `${started} workflow(s) de coluna com tarefas à espera`,
          );
      })
      .catch((error: unknown) =>
        this.logger.warn(`Colunas à espera: ${errorText(error)}`),
      );
  }

  @Interval('Workflows', 5000)
  async tick(): Promise<void> {
    if (!instanceActive()) return;
    if (this.ticking) return;
    this.ticking = true;
    try {
      await this.launchDue();
      await this.wakeWaiting();
      await this.engine.wakeFinishedParents();
      await this.promoteQueued();
      await this.runRunning();
      await this.cleanup();
    } catch (error) {
      this.logger.warn(`Workflows: ${errorText(error)}`);
    } finally {
      this.ticking = false;
    }
  }

  private async launchDue() {
    const now = new Date();
    const due = await this.prisma.workflow.findMany({
      where: { enabled: true, nextRunAt: { lte: now } },
    });
    for (const workflow of due) {
      const nodes = workflow.nodes as unknown as WorkflowNode[];
      const trigger = nodes.find((node) => node.type === 'trigger');
      const mode = trigger?.config.mode;
      const scheduledFor = workflow.nextRunAt;
      // "De X em X": conta a partir da hora marcada (não do relógio), para não escorregar
      // (nem um segundo por volta). As horas marcadas são sempre depois de `base`.
      const base = mode === 'interval' && scheduledFor ? scheduledFor : now;
      let next = workflowNextRun(nodes, true, base);
      if (next && next <= now) next = workflowNextRun(nodes, true, now);
      // A próxima vez primeiro: um erro a criar a execução não a faz disparar em ciclo.
      await this.prisma.workflow.update({
        where: { id: workflow.id },
        data: { nextRunAt: next },
      });
      const settings = (workflow.settings ?? {}) as WorkflowSettings;
      if (
        (mode === 'interval' || isPolled(mode)) &&
        inQuietHours(settings, now)
      )
        continue;
      // "A uma hora" que já passou há muito (o MyHomeLab estava parado ou a atualizar):
      // esta vez salta, para não correr fora de horas (ex.: instalar às 14:00).
      const late = missedBy(trigger, scheduledFor, now);
      if (late !== null) {
        this.logger.warn(
          `Workflow "${workflow.name}": a hora marcada passou há ${late} min (o MyHomeLab estava parado); salta para a próxima.`,
        );
        continue;
      }
      if (isPolled(mode) && trigger) {
        // O Gmail e o GitHub podem demorar: correm à parte, para não atrasar os outros.
        if (!this.polling.has(workflow.id)) {
          this.polling.add(workflow.id);
          void this.launchPolled(workflow, trigger, mode).finally(() =>
            this.polling.delete(workflow.id),
          );
        }
        continue;
      }
      // "De X em X": se a volta anterior ainda não acabou, esta salta (não se empilham).
      if (
        mode === 'interval' &&
        (await this.workflows.hasOpenRun(workflow.id, 'interval'))
      )
        continue;
      await this.workflows
        .startRun(
          workflow.userId,
          workflow.id,
          mode === 'interval' ? 'interval' : 'schedule',
          { scheduledFor },
        )
        .catch((error: unknown) =>
          this.logger.warn(`Workflow "${workflow.name}": ${errorText(error)}`),
        );
    }
  }

  /** Uma volta de um gatilho que vai ver (o Gmail ou o GitHub): o que há de novo e o estado. */
  private async poll(
    workflow: Workflow,
    trigger: WorkflowNode,
    mode: PolledMode,
  ): Promise<{
    items: { id: string }[];
    state: Record<string, string[]>;
    key: string;
    batchKey: string | null;
  }> {
    const saved = (workflow.triggerState ?? {}) as Record<string, string[]>;
    if (mode === 'github') {
      const { issues, state } = await pollGithubTrigger(
        this.accounts,
        workflow.userId,
        trigger,
        saved,
        workflow.updatedAt,
      );
      return { items: issues, state, key: 'issue', batchKey: null };
    }
    const { emails, state } = await pollGmailTrigger(
      this.accounts,
      workflow.userId,
      trigger,
      saved,
    );
    return {
      items: emails,
      state,
      key: 'email',
      batchKey: trigger.config.batch === true ? 'emails' : null,
    };
  }

  /**
   * "Email novo" e "Issue nova no GitHub": uma execução por cada email ou issue que ainda
   * não tinha visto (ou, no Gmail em lote, uma só com todos). Cada execução e o estado (os
   * ids já vistos até esse) gravam-se na mesma transação, por isso um reinício a meio nunca
   * repete nenhum. Se o gatilho recomeçou entretanto (ligar de novo, mudar a pesquisa ou o
   * repositório), esta volta não grava nada. Uma falha (token revogado, conta desligada,
   * sem acesso ao repositório) avisa nas Notificações.
   */
  private async launchPolled(
    workflow: Workflow,
    trigger: WorkflowNode,
    mode: PolledMode,
  ) {
    const subject = `workflow-trigger:${workflow.id}`;
    const version = workflow.triggerVersion;
    try {
      const { items, state, key, batchKey } = await this.poll(
        workflow,
        trigger,
        mode,
      );
      if (batchKey || !items.length) {
        const saved =
          batchKey && items.length
            ? await this.workflows.startPolledRun(
                workflow,
                mode,
                { [batchKey]: items },
                state,
                version,
              )
            : await this.workflows.saveTriggerState(
                workflow.id,
                state,
                version,
              );
        if (!saved) return;
      } else {
        for (const [index, item] of items.entries()) {
          // O estado até este: os que ainda faltam não contam como vistos.
          const later = new Set(items.slice(index + 1).map((next) => next.id));
          const partial = Object.fromEntries(
            Object.entries(state).map(([account, ids]) => [
              account,
              ids.filter((id) => !later.has(id)),
            ]),
          );
          const started = await this.workflows.startPolledRun(
            workflow,
            mode,
            { [key]: item },
            partial,
            version,
          );
          if (!started) return;
        }
      }
      await this.notifications
        .resolveUserSubject(
          workflow.userId,
          subject,
          NotificationKind.AGENT_NOTICE,
        )
        .catch(() => undefined);
    } catch (error) {
      const github = mode === 'github';
      this.logger.warn(
        `${github ? 'Issue nova no GitHub' : 'Email novo'} de "${workflow.name}": ${errorText(error)}`,
      );
      await this.notifications
        .openUserSubject({
          userId: workflow.userId,
          subject,
          kind: NotificationKind.AGENT_NOTICE,
          title: github
            ? `Workflow «${workflow.name}»: o "Issue nova no GitHub" não conseguiu ver o GitHub`
            : `Workflow «${workflow.name}»: o "Email novo" não conseguiu ver o Gmail`,
          message: (github
            ? `${errorText(error)}. Vê se a conta GitHub continua ligada e se o token chega ao repositório (Apps ligadas → GitHub).`
            : `${errorText(error)}. Vê se a conta Gmail continua ligada (Apps ligadas → Gmail).`
          ).slice(0, 4000),
        })
        .catch(() => undefined);
    }
  }

  private async wakeWaiting() {
    await this.prisma.workflowRun.updateMany({
      where: {
        status: WorkflowRunStatus.WAITING,
        waitUntil: { lte: new Date() },
      },
      data: { status: WorkflowRunStatus.RUNNING, waitUntil: null },
    });
  }

  /**
   * Dá a vez às execuções em fila: as de topo (também repetições, "correr de novo" e as
   * chamadas por outro workflow) até ao máximo em paralelo do workflow; as voltas de um
   * "Para cada" até ao máximo do passo, contadas por execução-mãe. Com "Uma de cada vez,
   * mesmo à espera" (`settings.serial`), as que estão à espera (um "Esperar", um estudo,
   * as voltas) também ocupam a vez.
   */
  private async promoteQueued() {
    const queued = await this.prisma.workflowRun.findMany({
      where: { status: WorkflowRunStatus.QUEUED },
      orderBy: { startedAt: 'asc' },
      take: QUEUED_PER_TICK,
      include: {
        workflow: { select: { maxParallel: true, settings: true } },
      },
    });
    const busy = new Map<string, number>();
    for (const run of queued) {
      const loop = run.trigger === FOR_EACH_TRIGGER && run.parentRunId;
      const key = loop ? `loop:${run.parentRunId}` : run.workflowId;
      const serial =
        !loop &&
        ((run.workflow.settings ?? {}) as WorkflowSettings).serial === true;
      if (!busy.has(key)) {
        busy.set(
          key,
          await this.prisma.workflowRun.count({
            where: loop
              ? {
                  parentRunId: run.parentRunId,
                  trigger: FOR_EACH_TRIGGER,
                  status: WorkflowRunStatus.RUNNING,
                }
              : {
                  workflowId: run.workflowId,
                  NOT: { trigger: FOR_EACH_TRIGGER },
                  status: serial
                    ? {
                        in: [
                          WorkflowRunStatus.RUNNING,
                          WorkflowRunStatus.WAITING,
                        ],
                      }
                    : WorkflowRunStatus.RUNNING,
                },
          }),
        );
      }
      const running = busy.get(key)!;
      const limit = loop
        ? Math.min(10, Math.max(1, Number(triggerDataOf(run).concurrency) || 2))
        : serial
          ? 1
          : run.workflow.maxParallel;
      if (running >= limit) continue;
      await this.prisma.workflowRun.updateMany({
        where: { id: run.id, status: WorkflowRunStatus.QUEUED },
        data: { status: WorkflowRunStatus.RUNNING, startedAt: new Date() },
      });
      busy.set(key, running + 1);
    }
  }

  private async runRunning() {
    const running = await this.prisma.workflowRun.findMany({
      where: { status: WorkflowRunStatus.RUNNING },
      select: { id: true },
    });
    for (const { id } of running) {
      if (this.active.has(id)) continue;
      if (this.active.size >= MAX_ACTIVE_RUNS) break;
      this.active.add(id);
      void this.engine
        .advance(id)
        .then(() => this.transient.delete(id))
        .catch((error: unknown) => this.onAdvanceError(id, error))
        .finally(() => this.active.delete(id));
    }
  }

  /**
   * Um erro fora de um nó. Uma falha passageira da base (sem ligação, transação que passou
   * do tempo) não falha a execução: fica a correr e a volta seguinte retoma-a (um passo que
   * ficou "a correr" trata-se como interrompido). Só à 3.ª seguida falha. Os outros erros (um
   * desenho estragado) não podem repetir de 5 em 5 s: a execução falha, avisa e corre o
   * workflow de erro, como uma falha num passo.
   */
  private async onAdvanceError(id: string, error: unknown) {
    if (isTransientDbError(error)) {
      const count = (this.transient.get(id) ?? 0) + 1;
      this.transient.set(id, count);
      if (count < MAX_TRANSIENT_FAILURES) {
        this.logger.warn(
          `Execução ${id}: a base falhou (${count}.ª vez), tenta de novo: ${errorText(error)}`,
        );
        return;
      }
    }
    this.transient.delete(id);
    this.logger.warn(`Execução ${id}: ${errorText(error)}`);
    await this.engine
      .failOutside(id, errorText(error))
      .catch((failure: unknown) =>
        this.logger.warn(`Execução ${id}: ${errorText(failure)}`),
      );
  }

  /** As execuções acabadas há mais tempo do que o workflow guarda (por omissão 30 dias). */
  private async cleanup() {
    if (Date.now() - this.lastCleanup < CLEANUP_EVERY_MS) return;
    this.lastCleanup = Date.now();
    const workflows = await this.prisma.workflow.findMany({
      select: { id: true, settings: true },
    });
    for (const workflow of workflows) {
      const raw = Number(
        (workflow.settings as WorkflowSettings | null)?.retentionDays,
      );
      const days =
        Number.isFinite(raw) && raw >= 1
          ? Math.min(365, raw)
          : DEFAULT_RETENTION_DAYS;
      await this.prisma.workflowRun.deleteMany({
        where: {
          workflowId: workflow.id,
          status: {
            in: [
              WorkflowRunStatus.DONE,
              WorkflowRunStatus.FAILED,
              WorkflowRunStatus.CANCELLED,
            ],
          },
          finishedAt: { lt: new Date(Date.now() - days * 24 * 60 * 60_000) },
        },
      });
    }
  }
}
