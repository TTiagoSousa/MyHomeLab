import {
  BadRequestException,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AssistantService } from 'src/assistant/assistant.service';
import { NotificationService } from 'src/notification/notification.service';
import {
  AgentSchedule,
  NotificationKind,
} from 'src/generated/prisma/client/client';
import { isAutomaticBudgetError } from 'src/ai-credential/helpers/automaticBudgetError';
import {
  AgentScheduleService,
  LATE_MS,
  lateNote,
} from './agent-schedule.service';
import { scheduleNotice } from './helpers/scheduleNotice';
import { deferUntilActive, instanceActive } from 'src/instance/instanceMode';

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * Quantos disparos correm ao mesmo tempo. Os que passam ficam para o minuto seguinte
 * (continuam em atraso, por isso o due() volta a dá-los): sem teto, muitos à mesma hora
 * punham o servidor e o gasto da IA a disparar de uma vez.
 */
const MAX_PARALLEL = 3;

@Injectable()
export class AgentScheduleRunner implements OnApplicationBootstrap {
  private readonly logger = new Logger(AgentScheduleRunner.name);
  private ticking = false;
  /** Os disparos a correr neste processo: um "Correr agora" não o corre outra vez. */
  private readonly running = new Set<string>();

  constructor(
    private readonly schedules: AgentScheduleService,
    private readonly assistant: AssistantService,
    private readonly notifications: NotificationService,
  ) {}

  // Ao arrancar: o que estava a correr ficou interrompido. Avisa-se sempre (mesmo os que
  // estão sem avisos); os de uma vez só voltam à fila uma vez.
  async onApplicationBootstrap(): Promise<void> {
    if (deferUntilActive(() => this.onApplicationBootstrap())) return;
    const interrupted = await this.schedules
      .failInterrupted()
      .catch((error: unknown) => {
        this.logger.warn(`Execuções interrompidas: ${errorText(error)}`);
        return [];
      });
    for (const { schedule, requeued } of interrupted) {
      await this.notify(
        schedule,
        requeued
          ? 'Interrompido: o MyHomeLab reiniciou enquanto corria. Volta a correr já (só desta vez).'
          : 'Interrompido: o MyHomeLab reiniciou enquanto corria.',
      );
    }
  }

  /** Todas as noites: tira os disparos de uma vez só que já correram há muito. */
  @Cron('0 40 4 * * *', { name: 'Limpar disparos antigos' })
  async pruneOnce(): Promise<void> {
    if (!instanceActive()) return;
    await this.schedules
      .pruneFinishedOnce()
      .catch((error: unknown) =>
        this.logger.warn(`Limpar disparos antigos: ${errorText(error)}`),
      );
  }

  // De minuto a minuto: primeiro os "rever mais tarde" das atualizações, depois o
  // que já devia ter corrido. Cada um corre em segundo plano.
  @Cron('0 * * * * *', { name: 'Disparos' })
  async tick(): Promise<void> {
    if (!instanceActive()) return;
    if (this.ticking) return;
    this.ticking = true;
    try {
      await this.schedules
        .reconcileUpdates()
        .catch((error: unknown) =>
          this.logger.warn(`Rever mais tarde: ${errorText(error)}`),
        );
      const now = Date.now();
      const blocked = new Map<string, string | null>();
      for (const schedule of await this.schedules.due()) {
        // O limite da IA para o trabalho automático; um comentário dele (como no chat) não.
        if (!schedule.userMessage) {
          if (!blocked.has(schedule.userId)) {
            blocked.set(
              schedule.userId,
              await this.schedules
                .assertBudget(schedule.userId)
                .then(() => null)
                .catch((error: unknown) =>
                  isAutomaticBudgetError(error) ? error.message : null,
                ),
            );
          }
          const reason = blocked.get(schedule.userId);
          if (reason) {
            await this.schedules.postpone(schedule, reason);
            continue;
          }
        }
        if (this.running.has(schedule.id)) continue;
        if (this.running.size >= MAX_PARALLEL) break;
        const run = await this.schedules.claim(schedule);
        if (!run) continue;
        const plannedAt = schedule.nextRunAt;
        const late =
          schedule.repeat === 'ONCE' &&
          plannedAt &&
          now - plannedAt.getTime() > LATE_MS
            ? plannedAt
            : null;
        void this.execute(schedule, run.id, late);
      }
    } catch (error) {
      this.logger.warn(`Agendamentos: ${errorText(error)}`);
    } finally {
      this.ticking = false;
    }
  }

  async runNow(userId: string, id: string): Promise<void> {
    const schedule = await this.schedules.get(userId, id);
    if (schedule.repeat === 'TASK_ENTERS') {
      throw new BadRequestException(
        'Este disparo corre quando entra uma tarefa na coluna dele: não se corre à mão.',
      );
    }
    if (
      this.running.has(schedule.id) ||
      schedule.runs.some((run) => run.status === 'RUNNING')
    ) {
      throw new BadRequestException('Este agendamento já está a correr.');
    }
    // Reservado já (antes de esperar pela base de dados): dois cliques seguidos ou o
    // minuto do agendador a seguir não o correm duas vezes.
    this.running.add(schedule.id);
    try {
      const run = await this.schedules.startRun(schedule.id);
      void this.execute(schedule, run.id);
    } catch (error) {
      this.running.delete(schedule.id);
      throw error;
    }
  }

  /** `late`: a hora marcada de um disparo de uma vez que corre com mais de 6 h de atraso. */
  private async execute(
    schedule: AgentSchedule,
    runId: string,
    late: Date | null = null,
  ): Promise<void> {
    this.running.add(schedule.id);
    const note = late ? lateNote(late) : null;
    try {
      const result = await this.assistant.runScheduled(
        note
          ? {
              ...schedule,
              instruction: `(${note})

${schedule.instruction}`,
            }
          : schedule,
      );
      const notice = schedule.updateId ? null : scheduleNotice(result.reply);
      const summary = result.reply || '(sem resposta)';
      await this.schedules.finishRun(runId, {
        ok: true,
        summary: note
          ? `${note}

${summary}`
          : summary,
        notice,
        tokensIn: result.tokensIn,
        tokensOut: result.tokensOut,
        docsUsed: result.docsUsed,
      });
      // Correu bem: o "Não correu" de uma vez anterior deixa de valer.
      if (!notice && !(schedule.toChat && schedule.notify)) {
        await this.notifications
          .resolveUserSubject(
            schedule.userId,
            `schedule:${schedule.id}`,
            NotificationKind.AGENT_NOTICE,
          )
          .catch(() => undefined);
      }
      // O disparo já correu bem e ficou gravado: uma falha a entregar a resposta ou o
      // aviso fica no registo, mas não o passa a falhado.
      try {
        if (schedule.toChat && result.reply.trim()) {
          // A resposta vai para uma conversa nova do Jarvis, e avisa-se que chegou.
          await this.assistant.postScheduledReply(schedule, result.reply);
          if (schedule.notify)
            await this.notify(
              schedule,
              notice ?? result.reply.trim().slice(0, 300),
            );
        } else if (notice && schedule.notify)
          await this.notify(schedule, notice);
      } catch (error) {
        this.logger.warn(
          `Agendamento "${schedule.title}": correu bem, mas a resposta ou o aviso não foi entregue: ${errorText(error)}`,
        );
      }
    } catch (error) {
      const message = errorText(error);
      this.logger.warn(`Agendamento "${schedule.title}": ${message}`);
      await this.schedules
        .finishRun(runId, {
          ok: false,
          summary: note
            ? `${note}

${message}`
            : message,
          notice: null,
        })
        .catch(() => undefined);
      // Um disparo que falha avisa sempre (mesmo os que estão sem avisos).
      await this.notify(schedule, `Não correu: ${message}`);
    } finally {
      this.running.delete(schedule.id);
    }
  }

  private async notify(schedule: AgentSchedule, notice: string): Promise<void> {
    await this.notifications
      .openUserSubject({
        userId: schedule.userId,
        subject: `schedule:${schedule.id}`,
        kind: NotificationKind.AGENT_NOTICE,
        title: schedule.title,
        message: notice,
      })
      .catch((error: unknown) =>
        this.logger.warn(`Aviso do agendamento: ${errorText(error)}`),
      );
  }
}
