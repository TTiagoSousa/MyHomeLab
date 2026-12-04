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
import { WorkflowService } from '../workflow.service';
import { workflowNextRun } from '../helpers/workflowNextRun';
import { inQuietHours } from '../helpers/inQuietHours';
import { WorkflowNode, WorkflowSettings } from '../workflow.types';
import { WorkflowEngine } from './workflow.engine';
import { GmailTriggerState, pollGmailTrigger } from './pollGmailTrigger';

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** De quanto em quanto tempo se apagam as execuções antigas. */
const CLEANUP_EVERY_MS = 60 * 60_000;
const DEFAULT_RETENTION_DAYS = 30;
const QUEUED_PER_TICK = 200;

/**
 * De 5 em 5 segundos: lança os gatilhos que chegaram (fora das horas de silêncio), acorda
 * as execuções cujo "Esperar" acabou, dá a vez às que estão em fila (até ao máximo em
 * paralelo de cada workflow — as que estão num "Esperar" não ocupam vez) e põe o motor a
 * correr as que estão a correr e ninguém está a tratar. De hora a hora apaga as execuções
 * mais antigas do que o workflow guarda.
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
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.engine
      .recoverInterrupted()
      .catch((error: unknown) =>
        this.logger.warn(`Execuções interrompidas: ${errorText(error)}`),
      );
  }

  @Interval('Workflows', 5000)
  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      await this.launchDue();
      await this.wakeWaiting();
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
      // "De X em X": conta a partir da hora marcada (não do relógio), para não escorregar.
      const base =
        mode === 'interval' && workflow.nextRunAt ? workflow.nextRunAt : now;
      let next = workflowNextRun(nodes, true, new Date(base.getTime() + 1000));
      if (next && next <= now)
        next = workflowNextRun(nodes, true, new Date(now.getTime() + 1000));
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
   * todos, em lote). O estado só se guarda depois de criar as execuções; uma falha do
   * Gmail (token revogado, conta desligada) avisa nas Notificações.
   */
  private async launchGmail(workflow: Workflow, trigger: WorkflowNode) {
    const subject = `workflow-trigger:${workflow.id}`;
    try {
      const { emails, state } = await pollGmailTrigger(
        this.accounts,
        workflow.userId,
        trigger,
        (workflow.triggerState ?? {}) as GmailTriggerState,
      );
      if (trigger.config.batch === true) {
        if (emails.length)
          await this.workflows.startRun(workflow.userId, workflow.id, 'gmail', {
            emails,
          });
      } else {
        for (const email of emails) {
          await this.workflows.startRun(workflow.userId, workflow.id, 'gmail', {
            email,
          });
        }
      }
      await this.prisma.workflow.update({
        where: { id: workflow.id },
        data: { triggerState: state },
      });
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

  private async promoteQueued() {
    const queued = await this.prisma.workflowRun.findMany({
      where: { status: WorkflowRunStatus.QUEUED },
      orderBy: { startedAt: 'asc' },
      take: QUEUED_PER_TICK,
      include: { workflow: { select: { maxParallel: true } } },
    });
    const busy = new Map<string, number>();
    for (const run of queued) {
      if (!busy.has(run.workflowId)) {
        busy.set(
          run.workflowId,
          await this.prisma.workflowRun.count({
            where: {
              workflowId: run.workflowId,
              parentRunId: null,
              status: WorkflowRunStatus.RUNNING,
            },
          }),
        );
      }
      const running = busy.get(run.workflowId)!;
      if (running >= run.workflow.maxParallel) continue;
      await this.prisma.workflowRun.updateMany({
        where: { id: run.id, status: WorkflowRunStatus.QUEUED },
        data: { status: WorkflowRunStatus.RUNNING, startedAt: new Date() },
      });
      busy.set(run.workflowId, running + 1);
    }
  }

  private async runRunning() {
    const running = await this.prisma.workflowRun.findMany({
      where: { status: WorkflowRunStatus.RUNNING },
      select: { id: true },
    });
    for (const { id } of running) {
      if (this.active.has(id)) continue;
      this.active.add(id);
      void this.engine
        .advance(id)
        .catch(async (error: unknown) => {
          // Um erro fora de um nó (a base, um desenho estragado) não pode repetir de 5 em 5 s.
          this.logger.warn(`Execução ${id}: ${errorText(error)}`);
          await this.prisma.workflowRun
            .updateMany({
              where: { id, status: WorkflowRunStatus.RUNNING },
              data: {
                status: WorkflowRunStatus.FAILED,
                error: errorText(error).slice(0, 4000),
                finishedAt: new Date(),
              },
            })
            .catch(() => undefined);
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
