import { NODE_LABELS, NodeResult, WorkflowNode } from '../workflow.types';
import { RunOutputs, renderTemplate } from './renderTemplate';

/**
 * "Testar passo" em simulação: um passo que muda alguma coisa (envia, apaga, cria a
 * tarefa…) não corre; devolve o que faria — a config com as fichas trocadas.
 */
export function dryRunResult(
  node: WorkflowNode,
  outputs: RunOutputs,
): NodeResult {
  const rendered: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node.config)) {
    rendered[key] =
      typeof value === 'string' ? renderTemplate(value, outputs) : value;
  }
  return {
    output: { dryRun: true, ...rendered },
    port: 'out',
    summary: `simulação: ${NODE_LABELS[node.type]} «${node.name}» não correu a sério`,
  };
}
