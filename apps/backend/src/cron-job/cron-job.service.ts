import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import { findConnectedAccount } from 'src/connected-account/helpers/findConnectedAccount';
import { toHttpError } from 'src/integrations/app-integration.error';
import {
  CronJob,
  CronJobRun,
  NotificationKind,
  Prisma,
  ProjectKind,
} from 'src/generated/prisma/client/client';
import {
  partOfJob,
  updateCronOptions,
} from 'src/app-update/helpers/updateCronOptions';
import { DiskAlertService } from 'src/disk-alert/disk-alert.service';
import { ConnectedAccountService } from 'src/connected-account/connected-account.service';
import { EmailCronService } from 'src/email-rule-proposal/email-cron.service';
import { NotificationService } from 'src/notification/notification.service';
import { assertAutomaticBudget } from 'src/ai-credential/helpers/assertAutomaticBudget';
import { lisbonLabel } from 'src/agent-schedule/helpers/nextRunAt';
import {
  CronJobContext,
  CronJobDefinition,
  CronJobTarget,
  cronJob,
  cronJobsFor,
  intervalsOf,
} from './cron-job.registry';
import { CronJobOutcome, runCronJob } from './helpers/runCronJob';
import { cronTime, nextRunAt } from './helpers/nextRunAt';
import { anchoredNextRun } from './helpers/anchoredNextRun';
import { AUTO_PAUSE_AFTER } from './helpers/cronBackoff';
import { findDuplicateWorkflow } from './helpers/findDuplicateWorkflow';

/** Uma tarefa sem IA que não acaba em 10 minutos conta como falhada; com IA, 30. */
const TIMEOUT_MS = 10 * 60_000;
const AI_TIMEOUT_MS = 30 * 60_000;
/** As tarefas com IA correm na sua fila, uma de cada vez: não atrasam as outras. */
const AI_LANE = 1;

export type CronStopReason = 'account' | 'failures';

export interface CronJobView {
  key: string;
  intervalMinutes: number;
  /** Todos os dias: a hora de Lisboa ("HH:mm"), ou null. */
  time: string | null;
  intervals: readonly number[];
  options: unknown;
  /** false = pausada (guarda o intervalo). */
  enabled: boolean;
  /** Parou sozinha: a conta está desligada, ou pausou pelas falhas seguidas. */
  stopped: CronStopReason | null;
  failCount: number;
  nextRunAt: Date | null;
  lastRunAt: Date | null;
  lastOk: boolean | null;
  lastCount: number | null;
  lastDetail: unknown;
  lastError: string | null;
  running: boolean;
  /** As últimas vezes (as 10 mais recentes primeiro). */
  runs: Pick<
    CronJobRun,
    'startedAt' | 'finishedAt' | 'ok' | 'count' | 'error' | 'trigger'
  >[];
  /** Ao ligar: um workflow ligado já faz o mesmo (correm a dobrar). */
  warning?: string;
}

/** Um cron job ligado na Agenda: o nome, a app ou o servidor e a próxima vez. */
export interface UpcomingCronJob {
  id: string;
  label: string;
  account: string;
  nextRunAt: Date;
}

/** De quem é a tarefa: uma app ligada ou um servidor. */
export type CronScope =
  { kind: 'account'; id: string } | { kind: 'server'; id: string };

type CronJobWithRuns = CronJob & { runs?: CronJobRun[] };

const where = (scope: CronScope) =>
  scope.kind === 'account'
    ? { accountId: scope.id }
    : { serverConnectionId: scope.id };

const uniqueOf = (scope: CronScope, key: string) =>
  scope.kind === 'account'
    ? { accountId_key: { accountId: scope.id, key } }
    : { serverConnectionId_key: { serverConnectionId: scope.id, key } };

const idOf = (row: CronJob) =>
  `${row.accountId ?? row.serverConnectionId}:${row.key}`;

const subjectOf = (row: CronJob) => `cron:${row.id}`;
const accountSubject = (accountId: string) => `cron-account:${accountId}`;

const withRuns = {
  runs: { orderBy: { startedAt: 'desc' as const }, take: 10 },
};

/** A tarefa corre sozinha: ligada, não pausada e com um intervalo. */
const active = { enabled: true, intervalMinutes: { gt: 0 } };

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * Os cron jobs das apps e dos servidores: as tarefas fixas do registo (cron-job.registry.ts)
 * de cada conta ou servidor, com o intervalo e as opções escolhidas. O scheduler marca a
 * próxima vez e corre cada uma em segundo plano (uma de cada vez por tarefa; as com IA
 * na sua fila), com tempo limite, backoff nas falhas e avisos.
 */
@Injectable()
export class CronJobService {
  private readonly logger = new Logger(CronJobService.name);
  /** As que estão a correr (conta ou servidor : chave). */
  private readonly running = new Set<string>();
  private aiRunning = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: PrismaConnectedAccountRepository,
    private readonly diskAlerts: DiskAlertService,
    private readonly connected: ConnectedAccountService,
    private readonly email: EmailCronService,
    private readonly notifications: NotificationService,
  ) {}

  private view(
    definition: CronJobDefinition,
    row?: CronJobWithRuns,
    accountStopped = false,
  ): CronJobView {
    const on = Boolean(row?.intervalMinutes);
    return {
      key: definition.key,
      intervalMinutes: row?.intervalMinutes ?? 0,
      time: row?.time ?? null,
      intervals: intervalsOf(definition),
      options: definition.options
        ? definition.options(row?.options, false)
        : null,
      enabled: row?.enabled ?? true,
      stopped:
        on && row?.enabled && (accountStopped || row.pausedReason === 'account')
          ? 'account'
          : on && row && !row.enabled && row.pausedReason === 'failures'
            ? 'failures'
            : null,
      failCount: row?.failCount ?? 0,
      nextRunAt: row?.nextRunAt ?? null,
      lastRunAt: row?.lastRunAt ?? null,
      lastOk: row?.lastOk ?? null,
      lastCount: row?.lastCount ?? null,
      lastDetail: row?.lastDetail ?? null,
      lastError: row?.lastError ?? null,
      running: row ? this.running.has(idOf(row)) : false,
      runs: (row?.runs ?? []).map((run) => ({
        startedAt: run.startedAt,
        finishedAt: run.finishedAt,
        ok: run.ok,
        count: run.count,
        error: run.error,
        trigger: run.trigger,
      })),
    };
  }

  /** O alvo do registo para este âmbito, depois de confirmar que é do utilizador. */
  private async targetOf(
    userId: string,
    scope: CronScope,
  ): Promise<CronJobTarget> {
    if (scope.kind === 'account') {
      const account = await findConnectedAccount(
        scope.id,
        userId,
        this.accounts,
      );
      return { kind: 'account', provider: account.provider };
    }
    const server = await this.prisma.serverConnection.findFirst({
      where: { id: scope.id, userId },
      select: { id: true },
    });
    if (!server) throw new NotFoundException('Esse servidor já não existe.');
    return { kind: 'server' };
  }

  /** A conta está desligada (as tarefas dela param até voltar a ligar). */
  private async accountStopped(scope: CronScope) {
    if (scope.kind !== 'account') return false;
    const account = await this.prisma.connectedAccount.findUnique({
      where: { id: scope.id },
      select: { isActive: true, disconnectedAt: true },
    });
    return !account?.isActive || Boolean(account.disconnectedAt);
  }

  async list(userId: string, scope: CronScope): Promise<CronJobView[]> {
    const target = await this.targetOf(userId, scope);
    const [rows, stopped] = await Promise.all([
      this.prisma.cronJob.findMany({
        where: where(scope),
        include: withRuns,
      }),
      this.accountStopped(scope),
    ]);
    return cronJobsFor(target).map((job) =>
      this.view(
        job,
        rows.find((row) => row.key === job.key),
        stopped,
      ),
    );
  }

  private async rowFor(userId: string, scope: CronScope, key: string) {
    const target = await this.targetOf(userId, scope);
    const definition = cronJob(key);
    if (!definition || !cronJobsFor(target).includes(definition)) {
      throw new BadRequestException('Aqui não há essa tarefa.');
    }
    const row = await this.prisma.cronJob.upsert({
      where: uniqueOf(scope, key),
      create: { userId, key, ...where(scope) },
      update: {},
    });
    return { definition, row };
  }

  private context(row: CronJob): Omit<CronJobContext, 'options'> {
    return {
      userId: row.userId,
      accountId: row.accountId,
      serverConnectionId: row.serverConnectionId,
      accounts: this.accounts,
      diskAlerts: this.diskAlerts,
      connected: this.connected,
      email: this.email,
    };
  }

  /** O que a página mostra depois de mudar: com o histórico e o estado da conta. */
  private async fresh(
    definition: CronJobDefinition,
    id: string,
    scope: CronScope,
  ) {
    const [row, stopped] = await Promise.all([
      this.prisma.cronJob.findUniqueOrThrow({
        where: { id },
        include: withRuns,
      }),
      this.accountStopped(scope),
    ]);
    return this.view(definition, row, stopped);
  }

  /** O aviso de que um workflow ligado já faz o mesmo, ou nada. */
  private async duplicateWarning(row: CronJob) {
    const name = await findDuplicateWorkflow(
      this.prisma,
      row.userId,
      row.key,
      row.accountId,
    ).catch(() => null);
    return name
      ? `O workflow "${name}" já faz o mesmo nesta conta: com os dois ligados, corre a dobrar. Desliga um deles.`
      : undefined;
  }

  /**
   * Muda o intervalo, a hora e as opções. Ao ligar, a primeira vez é já no próximo
   * minuto; todos os dias com hora, é a próxima vez a essa hora. Uma tarefa pausada
   * continua pausada (só o "Retomar" a volta a pôr a correr).
   */
  async save(
    userId: string,
    scope: CronScope,
    key: string,
    input: {
      intervalMinutes: number;
      time?: string | null;
      options?: Record<string, unknown>;
    },
  ): Promise<CronJobView> {
    const { definition, row } = await this.rowFor(userId, scope, key);
    if (!intervalsOf(definition).includes(input.intervalMinutes)) {
      throw new BadRequestException('Esse intervalo não existe nesta tarefa.');
    }
    const enabling = input.intervalMinutes > 0;
    const turningOn = enabling && !row.intervalMinutes;
    const enabled = turningOn ? true : row.enabled;
    const time = cronTime(
      input.intervalMinutes,
      input.time === undefined ? row.time : input.time,
    );
    const options = definition.options
      ? definition.options(input.options ?? row.options, enabling)
      : null;
    if (turningOn && definition.onEnable) {
      await definition
        .onEnable({ ...this.context(row), options })
        .catch((error: unknown) => {
          throw toHttpError(error);
        });
    }
    const saved = await this.prisma.cronJob.update({
      where: { id: row.id },
      data: {
        intervalMinutes: input.intervalMinutes,
        time,
        enabled,
        ...(turningOn ? { failCount: 0, pausedReason: null } : {}),
        options:
          options === null ? Prisma.DbNull : (options as Prisma.InputJsonValue),
        nextRunAt:
          !enabling || !enabled
            ? null
            : time
              ? nextRunAt(input.intervalMinutes, new Date(), time)
              : new Date(),
      },
    });
    if (!enabling) await this.resolveFailure(saved);
    const view = await this.fresh(definition, saved.id, scope);
    if (turningOn) view.warning = await this.duplicateWarning(saved);
    return view;
  }

  /**
   * Pausar ou retomar sem perder o intervalo. Retomar recomeça as falhas do zero e corre
   * no próximo minuto (ou à hora marcada).
   */
  async setEnabled(
    userId: string,
    scope: CronScope,
    key: string,
    enabled: boolean,
  ): Promise<CronJobView> {
    const { definition, row } = await this.rowFor(userId, scope, key);
    if (!row.intervalMinutes) {
      throw new BadRequestException(
        'Escolhe primeiro de quanto em quanto corre.',
      );
    }
    if (enabled && definition.options) definition.options(row.options, true);
    const saved = await this.prisma.cronJob.update({
      where: { id: row.id },
      data: {
        enabled,
        pausedReason: null,
        ...(enabled ? { failCount: 0 } : {}),
        nextRunAt: !enabled
          ? null
          : row.time
            ? nextRunAt(row.intervalMinutes, new Date(), row.time)
            : new Date(),
      },
    });
    await this.resolveFailure(saved);
    const view = await this.fresh(definition, saved.id, scope);
    if (enabled) view.warning = await this.duplicateWarning(saved);
    return view;
  }

  /**
   * Os cron jobs das atualizações de todas as apps dele e os projetos de atualizações
   * que se podem escolher (o assistente liga-os quando ele pede).
   */
  async updateJobs(userId: string) {
    const [accounts, projects, rows] = await Promise.all([
      this.prisma.connectedAccount.findMany({
        where: { userId, disconnectedAt: null },
        select: { id: true, provider: true, displayName: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.project.findMany({
        where: { userId, kind: ProjectKind.UPDATES },
        select: { id: true, name: true },
        orderBy: { position: 'asc' },
      }),
      this.prisma.cronJob.findMany({
        where: { userId, key: { startsWith: 'updates.' } },
      }),
    ]);
    const jobs = accounts.flatMap((account) =>
      cronJobsFor({ kind: 'account', provider: account.provider })
        .filter((job) => partOfJob(job.key))
        .map((job) => {
          const row = rows.find(
            (item) => item.accountId === account.id && item.key === job.key,
          );
          return {
            accountId: account.id,
            app: account.displayName || account.provider,
            key: job.key,
            part: partOfJob(job.key)!,
            intervalMinutes: row?.intervalMinutes ?? 0,
            time: row?.time ?? null,
            intervals: intervalsOf(job),
            options: updateCronOptions(row?.options, false),
          };
        }),
    );
    return { jobs, projects };
  }

  /**
   * Os próximos cron jobs ligados do utilizador (para a Agenda), por ordem: o nome, a app
   * ou o servidor e a próxima vez. As das contas desligadas ficam de fora (não correm).
   */
  async upcoming(userId: string, limit = 50): Promise<UpcomingCronJob[]> {
    const rows = await this.prisma.cronJob.findMany({
      where: {
        userId,
        ...active,
        nextRunAt: { not: null },
        OR: [
          { account: { disconnectedAt: null, isActive: true } },
          { serverConnectionId: { not: null } },
        ],
      },
      include: {
        account: {
          select: { displayName: true, emailAddress: true, provider: true },
        },
        serverConnection: { select: { name: true } },
      },
      orderBy: { nextRunAt: 'asc' },
      take: limit,
    });
    return rows.map((row) => ({
      id: row.id,
      label: cronJob(row.key)?.label ?? row.key,
      account: row.account
        ? row.account.displayName ||
          row.account.emailAddress ||
          row.account.provider
        : (row.serverConnection?.name ?? ''),
      nextRunAt: row.nextRunAt!,
    }));
  }

  /**
   * Corre já (fora do intervalo), em segundo plano: devolve logo, com "a correr", e a
   * página vai perguntando. A próxima vez passa a contar a partir de agora.
   */
  async runNow(
    userId: string,
    scope: CronScope,
    key: string,
  ): Promise<CronJobView> {
    const { definition, row } = await this.rowFor(userId, scope, key);
    if (definition.options) definition.options(row.options, true);
    if (this.running.has(idOf(row))) {
      throw new BadRequestException('Esta tarefa já está a correr.');
    }
    const next =
      row.enabled && row.intervalMinutes
        ? nextRunAt(row.intervalMinutes, new Date(), row.time)
        : null;
    void this.runGuarded(row, next, 'manual');
    return this.fresh(definition, row.id, scope);
  }

  /**
   * Corre uma tarefa (sem esperar por ela quem a chamou): no máximo uma de cada vez por
   * tarefa. Uma que passa o tempo limite fica falhada, mas só sai da lista de "a correr"
   * quando acaba mesmo (não se empilham).
   */
  private async runGuarded(
    row: CronJob,
    next: Date | null,
    trigger: 'schedule' | 'manual',
  ): Promise<void> {
    const id = idOf(row);
    if (this.running.has(id)) return;
    const ai = Boolean(cronJob(row.key)?.ai);
    this.running.add(id);
    if (ai) this.aiRunning++;
    const holder: { work?: Promise<unknown> } = {};
    try {
      const outcome = await runCronJob(row, this.context(row), this.prisma, {
        next,
        trigger,
        timeoutMs: ai ? AI_TIMEOUT_MS : TIMEOUT_MS,
        gate: () =>
          assertAutomaticBudget(this.prisma, this.notifications, row.userId),
        onWork: (work) => {
          holder.work = work;
        },
      });
      await this.afterRun(row, outcome);
    } catch (error) {
      this.logger.warn(`Cron job ${row.key} (${id}): ${errorText(error)}`);
    } finally {
      const release = () => {
        this.running.delete(id);
        if (ai) this.aiRunning--;
      };
      if (holder.work) void holder.work.then(release, release);
      else release();
    }
  }

  /** O nome da tarefa e da app (ou do servidor), para os avisos. */
  private async titleOf(row: CronJob) {
    const label = cronJob(row.key)?.label ?? row.key;
    const owner = row.accountId
      ? await this.prisma.connectedAccount.findUnique({
          where: { id: row.accountId },
          select: { displayName: true, emailAddress: true, provider: true },
        })
      : null;
    const server = row.serverConnectionId
      ? await this.prisma.serverConnection.findUnique({
          where: { id: row.serverConnectionId },
          select: { name: true },
        })
      : null;
    const place =
      owner?.displayName ||
      owner?.emailAddress ||
      owner?.provider ||
      server?.name;
    return place ? `${label} · ${place}` : label;
  }

  private async resolveFailure(row: CronJob) {
    await this.notifications
      .resolveUserSubject(
        row.userId,
        subjectOf(row),
        NotificationKind.AGENT_NOTICE,
      )
      .catch(() => undefined);
  }

  /**
   * Depois de correr: a primeira falha avisa (um aviso por tarefa, que se atualiza) e a
   * pausa pelas falhas também; correr bem fecha o aviso. O limite da IA já avisa sozinho.
   */
  private async afterRun(before: CronJob, outcome: CronJobOutcome) {
    const row = outcome.row;
    if (row.lastOk) {
      if (before.failCount > 0 || before.lastOk === false) {
        await this.resolveFailure(row);
      }
      if (before.pausedReason === 'account' && row.accountId) {
        await this.notifications
          .resolveUserSubject(
            row.userId,
            accountSubject(row.accountId),
            NotificationKind.AGENT_NOTICE,
          )
          .catch(() => undefined);
      }
      return;
    }
    this.logger.warn(`Cron job ${row.key} (${idOf(row)}): ${row.lastError}`);
    if (outcome.budget) return;
    if (row.failCount !== 1 && !outcome.autoPaused) return;
    const message = outcome.autoPaused
      ? `Falhou ${AUTO_PAUSE_AFTER} vezes seguidas e ficou pausada: ${row.lastError}. Quando estiver resolvido, retoma-a na página Cron jobs da app.`
      : `Falhou: ${row.lastError}.${row.nextRunAt ? ` Volta a tentar ${lisbonLabel(row.nextRunAt)}.` : ''}`;
    await this.notifications
      .openUserSubject({
        userId: row.userId,
        subject: subjectOf(row),
        ...(row.accountId ? { connectedAccountId: row.accountId } : {}),
        ...(row.serverConnectionId
          ? { serverConnectionId: row.serverConnectionId }
          : {}),
        kind: NotificationKind.AGENT_NOTICE,
        title: await this.titleOf(row),
        message: message.slice(0, 2000),
      })
      .catch((error: unknown) =>
        this.logger.warn(`Aviso do cron job: ${errorText(error)}`),
      );
  }

  /**
   * As tarefas ligadas de uma conta desligada (ou que deixou de estar ativa) não correm:
   * marca-as e avisa uma vez por conta. Voltam sozinhas quando a conta volta.
   */
  async noticeStoppedAccounts(): Promise<void> {
    const stopped = await this.prisma.cronJob.findMany({
      where: {
        ...active,
        pausedReason: null,
        accountId: { not: null },
        account: {
          OR: [{ disconnectedAt: { not: null } }, { isActive: false }],
        },
      },
      include: {
        account: {
          select: { displayName: true, emailAddress: true, provider: true },
        },
      },
    });
    const byAccount = new Map<string, typeof stopped>();
    for (const row of stopped) {
      byAccount.set(row.accountId!, [
        ...(byAccount.get(row.accountId!) ?? []),
        row,
      ]);
    }
    for (const [accountId, rows] of byAccount) {
      await this.prisma.cronJob.updateMany({
        where: { id: { in: rows.map((row) => row.id) } },
        data: { pausedReason: 'account' },
      });
      const account = rows[0].account;
      const name =
        account?.displayName || account?.emailAddress || account?.provider;
      const labels = rows.map((row) => cronJob(row.key)?.label ?? row.key);
      await this.notifications
        .openUserSubject({
          userId: rows[0].userId,
          subject: accountSubject(accountId),
          connectedAccountId: accountId,
          kind: NotificationKind.AGENT_NOTICE,
          title: `Cron jobs parados: ${name ?? 'conta desligada'}`,
          message: `A conta está desligada: ${labels.join(', ')} não ${rows.length === 1 ? 'corre' : 'correm'} até a voltares a ligar (Apps ligadas).`,
        })
        .catch((error: unknown) =>
          this.logger.warn(`Aviso da conta desligada: ${errorText(error)}`),
        );
    }
  }

  /**
   * As que chegaram à hora (contas ligadas e ativas, ou servidores): marca a próxima vez
   * antes de correr (só quem a marcar corre; um reinício a meio não a repete) e corre
   * cada uma em segundo plano. As com IA ficam à espera da sua vez na fila delas.
   */
  async runDue(): Promise<void> {
    await this.noticeStoppedAccounts().catch((error: unknown) =>
      this.logger.warn(`Contas desligadas: ${errorText(error)}`),
    );
    const now = new Date();
    const due = await this.prisma.cronJob.findMany({
      where: {
        ...active,
        nextRunAt: { lte: now },
        OR: [
          { account: { disconnectedAt: null, isActive: true } },
          { serverConnectionId: { not: null } },
        ],
      },
      orderBy: { nextRunAt: 'asc' },
    });
    let aiSlots = AI_LANE - this.aiRunning;
    for (const row of due) {
      if (this.running.has(idOf(row))) continue;
      const ai = Boolean(cronJob(row.key)?.ai);
      if (ai && aiSlots <= 0) continue;
      const next = anchoredNextRun(
        row.intervalMinutes,
        row.nextRunAt,
        now,
        row.time,
      );
      const claimed = await this.prisma.cronJob.updateMany({
        where: { id: row.id, nextRunAt: row.nextRunAt },
        data: { nextRunAt: next },
      });
      if (!claimed.count) continue;
      if (ai) aiSlots--;
      void this.runGuarded(row, next, 'schedule');
    }
  }

  /** Ao arrancar: uma tarefa ligada sem próxima vez (ex.: veio de um backup) corre já. */
  async fixMissingNextRun(): Promise<void> {
    await this.prisma.cronJob.updateMany({
      where: { ...active, nextRunAt: null },
      data: { nextRunAt: new Date() },
    });
  }
}
