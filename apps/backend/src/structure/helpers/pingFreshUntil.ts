import { workflowNextRun } from 'src/workflow/helpers/workflowNextRun';
import { WorkflowNode } from 'src/workflow/workflow.types';

/** Workflows só à mão: o resultado vale uma hora. */
const MANUAL_MS = 60 * 60_000;
/** Folga para a volta que está a correr (tentativas, pausas). */
const GRACE_MS = 2 * 60_000;

/**
 * Até quando um resultado de ping conta: ≈ 2 voltas do gatilho do workflow depois do teste
 * (de 5 em 5 minutos → 10 minutos), mais uma folga. Depois disso o diagrama mostra-o a cinzento.
 */
export function pingFreshUntil(nodes: WorkflowNode[], checkedAt: Date): Date {
  const next = workflowNextRun(nodes, true, checkedAt);
  const period = next
    ? Math.max(next.getTime() - checkedAt.getTime(), 60_000)
    : MANUAL_MS;
  return new Date(checkedAt.getTime() + 2 * period + GRACE_MS);
}
