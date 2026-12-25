import { AgentScheduleRepeat } from 'src/generated/prisma/client/client';
import { nextRunAt } from 'src/agent-schedule/helpers/nextRunAt';
import { WorkflowNode } from '../workflow.types';

// O "quando entra uma tarefa" dos workflows é o modo coluna, não uma hora.
const REPEATS = Object.values(AgentScheduleRepeat).filter(
  (repeat) => repeat !== AgentScheduleRepeat.TASK_ENTERS,
) as string[];

/** O "quando" do nó Quando, na forma dos disparos (as mesmas regras de hora de Lisboa). */
export function triggerWhen(node: WorkflowNode | undefined) {
  const config = node?.config ?? {};
  if (config.mode !== 'schedule') return null;
  const repeat = REPEATS.includes(String(config.repeat))
    ? (config.repeat as AgentScheduleRepeat)
    : AgentScheduleRepeat.DAILY;
  const runAt =
    typeof config.runAt === 'string' ? new Date(config.runAt) : null;
  return {
    repeat,
    runAt: runAt && !Number.isNaN(runAt.getTime()) ? runAt : null,
    time: typeof config.time === 'string' ? config.time : null,
    // Semanal sem dia escolhido: segunda, como o editor mostra (senão nunca corria).
    weekday: Number.isInteger(config.weekday)
      ? (config.weekday as number)
      : repeat === AgentScheduleRepeat.WEEKLY
        ? 1
        : null,
    monthDay: Number.isInteger(config.monthDay)
      ? (config.monthDay as number)
      : null,
  };
}

/** De quantos em quantos minutos o "Email novo" vê o Gmail, ou o GitHub vê as issues (1 a 60; por omissão 5). */
export const gmailPollMinutes = (node: WorkflowNode | undefined) =>
  Math.min(60, Math.max(1, Number(node?.config.pollMinutes) || 5));

/** "De X em X minutos": de 5 minutos a 1 dia (por omissão 30). */
export const intervalMinutes = (node: WorkflowNode | undefined) =>
  Math.min(1440, Math.max(5, Number(node?.config.everyMinutes) || 30));

/**
 * A próxima vez que o gatilho corre, depois de `after`: a hora marcada, a próxima volta
 * de "De X em X minutos", do "Email novo" ou do "Issue nova no GitHub". null = só à mão, ou desligado.
 */
export function workflowNextRun(
  nodes: WorkflowNode[],
  enabled: boolean,
  after: Date,
): Date | null {
  if (!enabled) return null;
  const trigger = nodes.find((node) => node.type === 'trigger');
  if (trigger?.config.mode === 'gmail' || trigger?.config.mode === 'github') {
    return new Date(after.getTime() + gmailPollMinutes(trigger) * 60_000);
  }
  if (trigger?.config.mode === 'interval') {
    return new Date(after.getTime() + intervalMinutes(trigger) * 60_000);
  }
  const when = triggerWhen(trigger);
  return when ? nextRunAt(when, after) : null;
}
