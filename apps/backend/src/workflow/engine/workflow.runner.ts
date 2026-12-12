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
import {
  FOR_EACH_TRIGGER,
  WorkflowNode,
  WorkflowSettings,
} from '../workflow.types';
import { WorkflowEngine } from './workflow.engine';
import { GmailTriggerState, pollGmailTrigger } from './pollGmailTrigger';

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** De quanto em quanto tempo se apagam as execuções antigas. */
const CLEANUP_EVERY_MS = 60 * 60_000;
const DEFAULT_RETENTION_DAYS = 30;
const QUEUED_PER_TICK = 200;
/** No máximo tantas execuções a avançar ao mesmo tempo (as outras esperam pela volta seguinte). */
const MAX_ACTIVE_RUNS = 20;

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
      // "De X em X": conta a partir da hora marcada (não do relógio), para não escorregar
      // (nem um segundo por volta). As horas marcadas são sempre depois de `base`.
      const base =
        mode === 'interval' && workflow.nextRunAt ? workflow.nextRunAt : now;
      let next = workflowNextRun(nodes, true, base);
      if (next && next <= now) next = workflowNextRun(nodes, true, now);
      // A próxima vez primeiro: um erro a criar a execução não a faz disparar em ciclo.
      await this.prisma.workflow.update({
        where: { id: workflow.id },
        data: { nextRunAt: next },
      });
      const settings = (workflow.settings ?? {}) as WorkflowSettings;
      if (
        (mode === 'interval' || mode === 'gmail') &&
        inQuietHours(settings, now)
      )
        continue;
      if (mode === 'gmail' && trigger) {
        // O Gmail pode demorar: corre à parte, para não atrasar os outros workflows.
        if (!this.polling.has(workflow.id)) {
          this.polling.add(workflow.id);
          void this.launchGmail(workflow, trigger).finally(() =>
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
          {
            scheduledFor: workflow.nextRunAt,
          },
        )
        .catch((error: unknown) =>
          this.logger.warn(`Workflow "${workflow.name}": ${errorText(error)}`),
        );
    }
  }

  /**
   * "Email novo": uma execução por cada email que ainda não tinha visto (ou uma só com
   * todos, em lote). Cada execução e o estado (os ids já vistos até esse email) gravam-se
   * na mesma transação, por isso um reinício a meio nunca repete um email. Se o gatilho
   * recomeçou entretanto (ligar de novo, mudar a pesquisa), esta volta não grava nada. Uma
   * falha do Gmail (token revogado, conta desligada) avisa nas Notificações.
   */
  private async launchGmail(workflow: Workflow, trigger: WorkflowNode) {
    const subject = `workflow-trigger:${workflow.id}`;
    const version = workflow.triggerVersion;
    try {
      const { emails, state } = await pollGmailTrigger(
        this.accounts,
        workflow.userId,
        trigger,
        (workflow.triggerState ?? {}) as GmailTriggerState,
      );
      if (trigger.config.batch === true || !emails.length) {
        const saved = emails.length
          ? await this.workflows.startGmailRun(
              workflow,
              { emails },
              state,
              version,
            )
          : await this.workflows.saveTriggerState(workflow.id, state, version);
        if (!saved) return;
      } else {
        for (const [index, email] of emails.entries()) {
          // O estado até este email: os que ainda faltam não contam como vistos.
          const later = new Set(emails.slice(index + 1).map((item) => item.id));
          const partial = Object.fromEntries(
            Object.entries(state).map(([account, ids]) => [
              account,
              ids.filter((id) => !later.has(id)),
            ]),
          );
          const started = await this.workflows.startGmailRun(
            workflow,
            { email },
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
      this.logger.warn(`Email novo de "${workflow.name}": ${errorText(error)}`);
      await this.notifications
        .openUserSubject({
          userId: workflow.userId,
          subject,
          kind: NotificationKind.AGENT_NOTICE,
          title: `Workflow «${workflow.name}»: o "Email novo" não conseguiu ver o Gmail`,
          message:
            `${errorText(error)}. Vê se a conta Gmail continua ligada (Apps ligadas → Gmail).`.slice(
              0,
              4000,
            ),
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
   * "Para cada" até ao máximo do passo, contadas por execução-mãe.
   */
  private async promoteQueued() {
    const queued = await this.prisma.workflowRun.findMany({
      where: { status: WorkflowRunStatus.QUEUED },
      orderBy: { startedAt: 'asc' },
      take: QUEUED_PER_TICK,
      include: { workflow: { select: { maxParallel: true } } },
    });
    const busy = new Map<string, number>();
    for (const run of queued) {
      const loop = run.trigger === FOR_EACH_TRIGGER && run.parentRunId;
      const key = loop ? `loop:${run.parentRunId}` : run.workflowId;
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
                  status: WorkflowRunStatus.RUNNING,
                },
          }),
        );
      }
      const running = busy.get(key)!;
      const limit = loop
        ? Math.min(10, Math.max(1, Number(triggerDataOf(run).concurrency) || 2))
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
        .catch(async (error: unknown) => {
          // Um erro fora de um nó (a base, um desenho estragado) não pode repetir de 5 em 5 s:
          // a execução falha, avisa e corre o workflow de erro, como uma falha num passo.
          this.logger.warn(`Execução ${id}: ${errorText(error)}`);
          await this.engine
            .failOutside(id, errorText(error))
            .catch((failure: unknown) =>
              this.logger.warn(`Execução ${id}: ${errorText(failure)}`),
            );
        })
        .finally(() => this.active.delete(id));
    }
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
