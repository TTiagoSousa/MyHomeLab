import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { AppUpdateService } from 'src/app-update/app-update.service';
import { NotificationService } from 'src/notification/notification.service';
import { BoardService, TaskEntry } from 'src/board/board.service';
import { taskKey } from 'src/board/helpers/projectIdentifier';
import { assertAutomaticBudget } from 'src/ai-credential/helpers/assertAutomaticBudget';
import {
  AgentSchedule,
  AgentScheduleRepeat,
  AgentScheduleRunStatus,
  DocLinkType,
  Prisma,
} from 'src/generated/prisma/client/client';
import {
  describeWhen,
  lisbonLabel,
  nextRunAt,
  parseTime,
} from './helpers/nextRunAt';
import { BOOT_TIME } from 'src/utils/bootTime';
import { ownedDocLinks } from 'src/docs/helpers/ownedDocLinks';

/** Ficam as últimas execuções de cada agendamento. */
const RUNS_KEPT = 20;
/** Uma execução que não acaba numa hora já não está a correr (o backend reiniciou). */
const RUN_LIMIT_MS = 60 * 60 * 1000;
const TITLE_MAX = 120;
const INSTRUCTION_MAX = 4000;
const TAGS_MAX = 8;
const TAG_MAX = 30;
/** A etiqueta dos disparos dos avisos de disco (não voltam à fila depois de um reinício). */
const DISK_TAG = 'disco';
/** Um disparo de uma vez que corre com mais de 6 horas de atraso diz que correu atrasado. */
export const LATE_MS = 6 * 60 * 60 * 1000;
/** Com o limite da IA atingido, um disparo de uma vez fica para daqui a uma hora. */
const BUDGET_RETRY_MS = 60 * 60 * 1000;
/** Dias que um disparo de uma vez só fica na lista depois de correr. */
const ONCE_KEEP_DAYS = 30;

/** O que se diz de um disparo que correu atrasado (no pedido e no resultado). */
export const lateNote = (plannedAt: Date) =>
  `Correu atrasado: estava marcado para ${lisbonLabel(plannedAt)} (o MyHomeLab esteve parado ou ocupado).`;

/** Um disparo interrompido por um reinício: o agendamento e se voltou à fila. */
export interface InterruptedSchedule {
  schedule: AgentSchedule;
  requeued: boolean;
}

/** Minúsculas, sem repetidas, no máximo 8. */
export const cleanScheduleTags = (tags: string[]) =>
  [
    ...new Set(
      tags
        .map((tag) =>
          tag.trim().replace(/^#/, '').toLowerCase().slice(0, TAG_MAX),
        )
        .filter(Boolean),
    ),
  ].slice(0, TAGS_MAX);

export interface ScheduleInput {
  agentKey?: string;
  title?: string;
  instruction?: string;
  repeat?: AgentScheduleRepeat;
  runAt?: Date | null;
  time?: string | null;
  weekday?: number | null;
  monthDay?: number | null;
  enabled?: boolean;
  notify?: boolean;
  toChat?: boolean;
  installs?: boolean;
  tags?: string[];
  linkType?: DocLinkType | null;
  targetId?: string | null;
  targetLabel?: string | null;
  /** TASK_ENTERS: a coluna pelo id… */
  triggerStateId?: string | null;
  /** …ou pelos nomes (os agentes): o projeto e a coluna. */
  triggerColumn?: { project: string; column: string };
}

const triggerState = {
  select: {
    id: true,
    name: true,
    project: { select: { id: true, name: true } },
  },
} as const;

export type ScheduleWithRuns = Prisma.AgentScheduleGetPayload<{
  include: { runs: true; triggerState: typeof triggerState };
}>;

const withRuns = {
  runs: { orderBy: { startedAt: 'desc' as const }, take: 5 },
  triggerState,
};

const withAllRuns = {
  runs: { orderBy: { startedAt: 'desc' as const }, take: RUNS_KEPT },
  triggerState,
};

/** "Serviços em baixo (Homelab)": a coluna de um TASK_ENTERS, para os agentes. */
export const triggerColumnLabel = (
  state: { name: string; project: { name: string } } | null,
) => (state ? `${state.name} (${state.project.name})` : null);

@Injectable()
export class AgentScheduleService implements OnModuleInit {
  private readonly logger = new Logger(AgentScheduleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly updates: AppUpdateService,
    private readonly notifications: NotificationService,
    private readonly board: BoardService,
  ) {}

  onModuleInit() {
    this.board.onTaskEntered((entry) => this.taskEntered(entry));
  }

  /**
   * Uma tarefa entrou numa coluna (criada lá ou movida para lá): cada disparo "quando
   * entra uma tarefa" ligado e dessa coluna cria um disparo de uma vez, para agora e
   * ligado à tarefa — é esse que corre (com o registo, o limite da IA e os avisos de
   * todos). Se já há um desse disparo para a mesma tarefa por correr ou a correr, não se
   * cria outro: a tarefa que sai e volta a entrar enquanto o agente trabalha não o chama
   * duas vezes.
   */
  async taskEntered(entry: TaskEntry): Promise<void> {
    const triggers = await this.prisma.agentSchedule.findMany({
      where: {
        userId: entry.userId,
        enabled: true,
        repeat: AgentScheduleRepeat.TASK_ENTERS,
        triggerStateId: entry.stateId,
      },
      include: { triggerState: triggerState },
    });
    if (!triggers.length) return;
    const task = await this.prisma.boardTask.findFirst({
      where: { id: entry.taskId, userId: entry.userId },
      select: {
        id: true,
        number: true,
        title: true,
        project: { select: { identifier: true } },
      },
    });
    if (!task) return;
    const key = taskKey(task.project.identifier, task.number);
    for (const trigger of triggers) {
      const pending = await this.prisma.agentSchedule.count({
        where: {
          sourceId: trigger.id,
          linkType: DocLinkType.TASK,
          targetId: task.id,
          OR: [
            { enabled: true, nextRunAt: { not: null } },
            {
              runs: {
                some: {
                  status: AgentScheduleRunStatus.RUNNING,
                  startedAt: { gt: new Date(Date.now() - RUN_LIMIT_MS) },
                },
              },
            },
          ],
        },
      });
      if (pending) continue;
      const now = new Date();
      await this.prisma.agentSchedule.create({
        data: {
          userId: entry.userId,
          agentKey: trigger.agentKey,
          title: `${trigger.title} · ${key}`.slice(0, TITLE_MAX),
          instruction: [
            trigger.instruction,
            '',
            `A tarefa: ${key} "${task.title}", que entrou na coluna ${triggerColumnLabel(trigger.triggerState) ?? ''}. Lê-a com board_get antes de fazer alguma coisa.`,
          ].join('\n'),
          repeat: AgentScheduleRepeat.ONCE,
          runAt: now,
          nextRunAt: now,
          notify: trigger.notify,
          toChat: trigger.toChat,
          installs: trigger.installs,
          tags: trigger.tags,
          createdBy: trigger.createdBy,
          sourceId: trigger.id,
          linkType: DocLinkType.TASK,
          targetId: task.id,
          targetLabel: `${key} ${task.title}`.slice(0, 200),
        },
      });
      this.logger.log(`"${trigger.title}": ${key} entrou na coluna.`);
    }
  }

  list(
    userId: string,
    filter: { linkType?: DocLinkType; targetId?: string } = {},
  ): Promise<ScheduleWithRuns[]> {
    return this.prisma.agentSchedule.findMany({
      where: {
        userId,
        ...(filter.linkType ? { linkType: filter.linkType } : {}),
        ...(filter.targetId ? { targetId: filter.targetId } : {}),
      },
      include: withRuns,
      orderBy: [
        { enabled: 'desc' },
        { nextRunAt: 'asc' },
        { createdAt: 'desc' },
      ],
    });
  }

  async get(userId: string, id: string): Promise<ScheduleWithRuns> {
    const schedule = await this.prisma.agentSchedule.findFirst({
      where: { id, userId },
      include: withAllRuns,
    });
    if (!schedule)
      throw new NotFoundException('Este agendamento já não existe.');
    return schedule;
  }

  /** Para os agentes: o id, ou o título (se só houver um). */
  async findForAgent(
    userId: string,
    ref: string,
  ): Promise<ScheduleWithRuns | string> {
    const byId = await this.prisma.agentSchedule.findFirst({
      where: { id: ref, userId },
      include: withRuns,
    });
    if (byId) return byId;
    const matches = await this.prisma.agentSchedule.findMany({
      where: { userId, title: { contains: ref.trim(), mode: 'insensitive' } },
      include: withRuns,
      take: 5,
    });
    if (matches.length === 1) return matches[0];
    if (!matches.length)
      return `Não há nenhum agendamento "${ref}". Vê-os com schedule_list.`;
    return `"${ref}" pode ser: ${matches.map((item) => `"${item.title}" (${item.id})`).join(', ')}. Usa o id.`;
  }

  async create(
    userId: string,
    input: ScheduleInput,
    createdBy = 'user',
  ): Promise<ScheduleWithRuns> {
    const data = await this.validate(userId, input, null);
    return this.prisma.agentSchedule.create({
      data: {
        userId,
        agentKey: data.agentKey,
        title: data.title,
        instruction: data.instruction,
        repeat: data.repeat,
        runAt: data.runAt,
        time: data.time,
        weekday: data.weekday,
        monthDay: data.monthDay,
        enabled: data.enabled,
        notify: data.notify,
        toChat: data.toChat,
        installs: data.installs,
        tags: data.tags,
        nextRunAt: data.enabled ? nextRunAt(data, new Date()) : null,
        createdBy,
        triggerStateId: data.triggerStateId,
        linkType: data.linkType,
        targetId: data.targetId,
        targetLabel: data.targetLabel,
      },
      include: withRuns,
    });
  }

  /** `changedBy`: o agente que o muda (fica como autor: o pedido passa a dizer quem foi). */
  async update(
    userId: string,
    id: string,
    input: ScheduleInput,
    changedBy?: string,
  ): Promise<ScheduleWithRuns> {
    const current = await this.get(userId, id);
    if (current.updateId) {
      // O "rever mais tarde" de uma atualização: a data, o ligado/desligado, o texto e
      // as etiquetas (o resto vem da atualização).
      const runAt = input.runAt === undefined ? current.runAt : input.runAt;
      const enabled = input.enabled ?? current.enabled;
      if (!runAt)
        throw new BadRequestException('Falta a data para voltar a ver.');
      await this.updates.setRecheckDate(
        userId,
        current.updateId,
        enabled ? runAt : null,
      );
      const instruction = input.instruction?.trim();
      if (
        instruction !== undefined &&
        (!instruction || instruction.length > INSTRUCTION_MAX)
      ) {
        throw new BadRequestException(
          `Diz o que o agente tem de fazer (até ${INSTRUCTION_MAX} caracteres).`,
        );
      }
      return this.prisma.agentSchedule.update({
        where: { id },
        data: {
          runAt,
          enabled,
          notify: input.notify ?? current.notify,
          instruction: instruction ?? current.instruction,
          tags: input.tags ? cleanScheduleTags(input.tags) : current.tags,
          nextRunAt: enabled ? runAt : null,
          ...(changedBy ? { createdBy: changedBy } : {}),
        },
        include: withAllRuns,
      });
    }
    const data = await this.validate(userId, input, current);
    return this.prisma.agentSchedule.update({
      where: { id },
      data: {
        agentKey: data.agentKey,
        title: data.title,
        instruction: data.instruction,
        repeat: data.repeat,
        runAt: data.runAt,
        time: data.time,
        weekday: data.weekday,
        monthDay: data.monthDay,
        enabled: data.enabled,
        notify: data.notify,
        toChat: data.toChat,
        installs: data.installs,
        tags: data.tags,
        nextRunAt: data.enabled ? nextRunAt(data, new Date()) : null,
        triggerStateId: data.triggerStateId,
        linkType: data.linkType,
        targetId: data.targetId,
        targetLabel: data.targetLabel,
        ...(changedBy ? { createdBy: changedBy } : {}),
      },
      include: withAllRuns,
    });
  }

  /** As etiquetas já usadas, para os agentes reaproveitarem. */
  async tags(userId: string): Promise<string[]> {
    const rows = await this.prisma.agentSchedule.findMany({
      where: { userId },
      select: { tags: true },
    });
    return [...new Set(rows.flatMap((row) => row.tags))].sort();
  }

  async remove(userId: string, id: string): Promise<void> {
    const current = await this.get(userId, id);
    if (current.updateId && current.enabled) {
      await this.updates.setRecheckDate(userId, current.updateId, null);
    }
    // As ligações dos documentos a este disparo não ficam a apontar para nada.
    await this.prisma.$transaction([
      this.prisma.docLink.deleteMany({
        where: { type: DocLinkType.SCHEDULE, targetId: id },
      }),
      this.prisma.agentSchedule.delete({ where: { id } }),
    ]);
  }

  // ── Quem corre ──────────────────────────────────────────────────────────

  /** Os que já deviam ter corrido e não estão a correr. */
  async due(limit = 10) {
    const now = new Date();
    return this.prisma.agentSchedule.findMany({
      where: {
        enabled: true,
        nextRunAt: { lte: now },
        runs: {
          none: {
            status: AgentScheduleRunStatus.RUNNING,
            startedAt: { gt: new Date(now.getTime() - RUN_LIMIT_MS) },
          },
        },
      },
      orderBy: { nextRunAt: 'asc' },
      take: limit,
    });
  }

  /**
   * Marca a próxima vez antes de correr, para não correr duas vezes: só se ninguém a
   * marcou entretanto (a próxima vez ainda é a que se leu); senão devolve null. Se o
   * backend esteve desligado, corre uma só vez e segue para a próxima a partir de agora.
   */
  async claim(schedule: AgentSchedule) {
    const once = schedule.repeat === AgentScheduleRepeat.ONCE;
    const claimed = await this.prisma.agentSchedule.updateMany({
      where: { id: schedule.id, nextRunAt: schedule.nextRunAt },
      data: once
        ? { enabled: false, nextRunAt: null }
        : { nextRunAt: nextRunAt(schedule, new Date()) },
    });
    if (!claimed.count) return null;
    return this.prisma.agentScheduleRun.create({
      data: { scheduleId: schedule.id },
    });
  }

  /**
   * O trabalho automático está parado pelo limite da IA: não corre agora. Um de uma vez
   * fica para daqui a uma hora; um que se repete passa à próxima vez. Fica uma execução
   * falhada com o porquê (uma só, enquanto se repetir o mesmo).
   */
  async postpone(schedule: AgentSchedule, reason: string) {
    const now = new Date();
    const once = schedule.repeat === AgentScheduleRepeat.ONCE;
    const claimed = await this.prisma.agentSchedule.updateMany({
      where: { id: schedule.id, nextRunAt: schedule.nextRunAt },
      data: {
        nextRunAt: once
          ? new Date(now.getTime() + BUDGET_RETRY_MS)
          : nextRunAt(schedule, now),
      },
    });
    if (!claimed.count) return;
    const last = await this.prisma.agentScheduleRun.findFirst({
      where: { scheduleId: schedule.id },
      orderBy: { startedAt: 'desc' },
      select: { summary: true },
    });
    if (last?.summary === reason) return;
    const run = await this.startRun(schedule.id);
    await this.finishRun(run.id, { ok: false, summary: reason, notice: null });
  }

  /** O travão do limite da IA para um disparo (lança AutomaticBudgetError). */
  assertBudget(userId: string) {
    return assertAutomaticBudget(this.prisma, this.notifications, userId);
  }

  /** "Correr agora": uma execução sem mexer na próxima vez marcada. */
  startRun(scheduleId: string) {
    return this.prisma.agentScheduleRun.create({ data: { scheduleId } });
  }

  async finishRun(
    runId: string,
    result: {
      ok: boolean;
      summary: string;
      notice: string | null;
      tokensIn?: number;
      tokensOut?: number;
      docsUsed?: { id: string; title: string }[];
    },
  ) {
    const run = await this.prisma.agentScheduleRun.update({
      where: { id: runId },
      data: {
        status: result.ok
          ? AgentScheduleRunStatus.DONE
          : AgentScheduleRunStatus.FAILED,
        summary: result.summary.slice(0, 20_000),
        notice: result.notice?.slice(0, 2000) ?? null,
        tokensIn: result.tokensIn ?? 0,
        tokensOut: result.tokensOut ?? 0,
        docsUsed: result.docsUsed,
        finishedAt: new Date(),
      },
    });
    const old = await this.prisma.agentScheduleRun.findMany({
      where: { scheduleId: run.scheduleId },
      orderBy: { startedAt: 'desc' },
      skip: RUNS_KEPT,
      select: { id: true },
    });
    if (old.length) {
      await this.prisma.agentScheduleRun.deleteMany({
        where: { id: { in: old.map((item) => item.id) } },
      });
    }
    return run;
  }

  /**
   * Um reinício corta o que estava a correr: fica como falhado, com o porquê. Os de uma
   * vez só (ex.: um comentário dele numa tarefa) voltam à fila, uma única vez — menos os
   * estudos das atualizações (têm o seu próprio caminho) e os avisos de disco (a medição
   * volta a chamar o agente). Devolve-os, para quem chama avisar.
   */
  async failInterrupted(): Promise<InterruptedSchedule[]> {
    const runs = await this.prisma.agentScheduleRun.findMany({
      // Só os do processo anterior: o agendador pode já ter começado outro (que
      // ficava dado como falhado e, se fosse de uma vez só, corria duas vezes).
      where: {
        status: AgentScheduleRunStatus.RUNNING,
        startedAt: { lt: BOOT_TIME },
      },
      include: { schedule: true },
    });
    if (!runs.length) return [];
    await this.prisma.agentScheduleRun.updateMany({
      where: { id: { in: runs.map((run) => run.id) } },
      data: {
        status: AgentScheduleRunStatus.FAILED,
        summary: 'Interrompido: o MyHomeLab reiniciou enquanto corria.',
        finishedAt: new Date(),
      },
    });
    const schedules = [
      ...new Map(runs.map((run) => [run.schedule.id, run.schedule])).values(),
    ];
    const result: InterruptedSchedule[] = [];
    for (const schedule of schedules) {
      const requeued =
        schedule.repeat === AgentScheduleRepeat.ONCE &&
        !schedule.updateId &&
        !schedule.tags.includes(DISK_TAG) &&
        schedule.interruptRequeues < 1;
      if (requeued) {
        await this.prisma.agentSchedule.update({
          where: { id: schedule.id },
          data: {
            enabled: true,
            nextRunAt: new Date(),
            interruptRequeues: { increment: 1 },
          },
        });
      }
      result.push({ schedule, requeued });
    }
    return result;
  }

  /**
   * Os disparos de uma vez só (comentários no quadro, avisos de disco, serviços em
   * baixo…) que já correram e não mexem há mais de ONCE_KEEP_DAYS dias saem: sem isto a
   * lista crescia para sempre. Os desligados à mão sem nunca terem corrido ficam.
   */
  async pruneFinishedOnce(): Promise<number> {
    const limit = new Date(Date.now() - ONCE_KEEP_DAYS * 24 * 60 * 60_000);
    const { count } = await this.prisma.agentSchedule.deleteMany({
      where: {
        repeat: AgentScheduleRepeat.ONCE,
        enabled: false,
        nextRunAt: null,
        updatedAt: { lt: limit },
        runs: {
          some: {},
          none: { status: AgentScheduleRunStatus.RUNNING },
        },
      },
    });
    return count;
  }

  /**
   * As atualizações já não têm disparos: o estudo, o "rever mais tarde" e a instalação
   * são passos dos workflows. Os "Estudar …" e "Rever …" que ainda estejam por correr
   * saem (os que já correram ficam como histórico).
   */
  async reconcileUpdates(): Promise<void> {
    await this.prisma.agentSchedule.deleteMany({
      where: {
        updateId: { not: null },
        enabled: true,
        runs: { none: { status: AgentScheduleRunStatus.RUNNING } },
      },
    });
  }

  // ── Interno ─────────────────────────────────────────────────────────────

  /** A coluna de um TASK_ENTERS: a pedida (id ou nomes) ou a que já tinha; tem de ser dele. */
  private async triggerStateFor(
    userId: string,
    input: ScheduleInput,
    current: AgentSchedule | null,
  ): Promise<string> {
    if (input.triggerColumn) {
      const { project, column } = input.triggerColumn;
      const states = await this.prisma.boardState.findMany({
        where: {
          name: { equals: column.trim(), mode: 'insensitive' },
          project: {
            userId,
            name: { equals: project.trim(), mode: 'insensitive' },
          },
        },
        select: { id: true },
        take: 2,
      });
      if (states.length !== 1) {
        throw new BadRequestException(
          `Não encontrei a coluna "${column}" no projeto "${project}".`,
        );
      }
      return states[0].id;
    }
    const id =
      input.triggerStateId === undefined
        ? (current?.triggerStateId ?? null)
        : input.triggerStateId;
    if (!id)
      throw new BadRequestException(
        'Diz em que coluna entra a tarefa que o dispara.',
      );
    const state = await this.prisma.boardState.findFirst({
      where: { id, project: { userId } },
      select: { id: true },
    });
    if (!state) throw new BadRequestException('Essa coluna já não existe.');
    return state.id;
  }

  private async validate(
    userId: string,
    input: ScheduleInput,
    current: AgentSchedule | null,
  ) {
    const pick = <K extends keyof ScheduleInput>(
      key: K,
      fallback: ScheduleInput[K],
    ) => (input[key] === undefined ? fallback : input[key]);
    const agentKey = String(pick('agentKey', current?.agentKey) ?? '').trim();
    const title = String(pick('title', current?.title) ?? '').trim();
    const instruction = String(
      pick('instruction', current?.instruction) ?? '',
    ).trim();
    const repeat = pick('repeat', current?.repeat ?? AgentScheduleRepeat.ONCE)!;
    const enabled = pick('enabled', current?.enabled ?? true)!;
    const notify = pick('notify', current?.notify ?? true)!;
    const toChat = pick('toChat', current?.toChat ?? false)!;
    const installs = pick('installs', current?.installs ?? false)!;
    const tags = cleanScheduleTags(pick('tags', current?.tags ?? []) ?? []);

    if (!title || title.length > TITLE_MAX) {
      throw new BadRequestException(
        `O título é obrigatório (até ${TITLE_MAX} caracteres).`,
      );
    }
    if (!instruction || instruction.length > INSTRUCTION_MAX) {
      throw new BadRequestException(
        `Diz o que o agente tem de fazer (até ${INSTRUCTION_MAX} caracteres).`,
      );
    }
    if (!Object.values(AgentScheduleRepeat).includes(repeat)) {
      throw new BadRequestException('Repetição desconhecida.');
    }
    const agent = await this.prisma.agent.findFirst({
      where: { userId, key: agentKey },
      select: { key: true },
    });
    if (!agent)
      throw new BadRequestException(
        `Não há nenhum agente "${agentKey}" na equipa.`,
      );

    const once = repeat === AgentScheduleRepeat.ONCE;
    const onEntry = repeat === AgentScheduleRepeat.TASK_ENTERS;
    const runAt = once ? (pick('runAt', current?.runAt ?? null) ?? null) : null;
    const time =
      once || onEntry ? null : (pick('time', current?.time ?? null) ?? null);
    const triggerStateId = onEntry
      ? await this.triggerStateFor(userId, input, current)
      : null;
    const weekday =
      repeat === AgentScheduleRepeat.WEEKLY
        ? (pick('weekday', current?.weekday ?? null) ?? null)
        : null;
    const monthDay =
      repeat === AgentScheduleRepeat.MONTHLY
        ? (pick('monthDay', current?.monthDay ?? null) ?? null)
        : null;

    if (once) {
      if (!runAt || Number.isNaN(runAt.getTime())) {
        throw new BadRequestException('Diz quando corre (data e hora).');
      }
      const changed = !current || current.runAt?.getTime() !== runAt.getTime();
      if (enabled && changed && runAt.getTime() < Date.now() - 60_000) {
        throw new BadRequestException(
          `Essa hora já passou (${lisbonLabel(runAt)}).`,
        );
      }
    } else if (!onEntry && !parseTime(time)) {
      throw new BadRequestException('A hora tem de ser HH:mm (ex.: 05:00).');
    }
    if (
      repeat === AgentScheduleRepeat.WEEKLY &&
      !(Number.isInteger(weekday) && weekday! >= 1 && weekday! <= 7)
    ) {
      throw new BadRequestException(
        'Diz o dia da semana (1 = segunda … 7 = domingo).',
      );
    }
    if (
      repeat === AgentScheduleRepeat.MONTHLY &&
      !(Number.isInteger(monthDay) && monthDay! >= 1 && monthDay! <= 31)
    ) {
      throw new BadRequestException('Diz o dia do mês (1 a 31).');
    }

    const linkType = pick('linkType', current?.linkType ?? null) ?? null;
    const targetId = linkType
      ? (pick('targetId', current?.targetId ?? null) ?? null)
      : null;
    if (linkType && !Object.values(DocLinkType).includes(linkType)) {
      throw new BadRequestException('Ligação desconhecida.');
    }
    if (linkType && !targetId)
      throw new BadRequestException('Falta a que está ligado.');
    // Só se liga a coisas dele; uma ligação que já tinha e não mudou não se revê
    // (a coisa pode ter sido apagada entretanto e não deve impedir de o editar).
    const linkChanged =
      linkType !== (current?.linkType ?? null) ||
      targetId !== (current?.targetId ?? null);
    if (
      linkType &&
      targetId &&
      linkChanged &&
      !(
        await ownedDocLinks(this.prisma, userId, [{ type: linkType, targetId }])
      ).length
    ) {
      throw new BadRequestException('Não encontrei aquilo a que o ligas.');
    }

    return {
      agentKey: agent.key,
      title,
      instruction,
      repeat,
      runAt,
      time,
      weekday,
      monthDay,
      enabled,
      notify,
      toChat,
      installs,
      tags,
      triggerStateId,
      linkType,
      targetId,
      targetLabel: linkType
        ? (pick('targetLabel', current?.targetLabel ?? null) ?? null)
        : null,
    };
  }
}

/** Uma linha por agendamento, para os agentes. */
export function scheduleLine(schedule: ScheduleWithRuns): string {
  const last = schedule.runs[0];
  return [
    `- "${schedule.title}" (${schedule.id}) — ${schedule.agentKey}, ${describeWhen(schedule, triggerColumnLabel(schedule.triggerState))}`,
    schedule.enabled
      ? schedule.repeat === AgentScheduleRepeat.TASK_ENTERS
        ? null
        : schedule.nextRunAt
          ? `próxima ${lisbonLabel(schedule.nextRunAt)}`
          : 'sem próxima'
      : 'desligado',
    last
      ? `última ${lisbonLabel(last.startedAt)} (${last.status === 'DONE' ? 'ok' : last.status === 'FAILED' ? 'falhou' : 'a correr'})`
      : 'ainda não correu',
    schedule.createdBy === 'user'
      ? 'criado por ele'
      : `criado por ${schedule.createdBy}`,
    schedule.updateId ? 'rever atualização' : null,
    schedule.tags.length ? `#${schedule.tags.join(' #')}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}
