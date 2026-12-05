import { renderValue } from '../helpers/renderValue';
import { MAX_CALL_DEPTH } from '../workflow.types';
import { NodeRunner, configText } from './nodeContext';

/** Os workflows por onde esta execução já passou (quem chamou quem). */
export const callChainOf = (triggerData: Record<string, unknown>) =>
  Array.isArray(triggerData.callChain)
    ? triggerData.callChain.filter((id): id is string => typeof id === 'string')
    : [];

/**
 * "Correr workflow": começa outro workflow deste utilizador com os dados escritos
 * (`input`, um objeto ou um texto). Com `wait`, este passo espera pelo fim e dá o que o
 * outro deu; sem ele, segue logo com o id da execução. Nunca chama um workflow que já
 * está na cadeia (nem o próprio) e no máximo 3 níveis.
 */
export const runSubworkflow: NodeRunner = async (context) => {
  const workflowId = configText(context, 'workflowId').trim();
  if (!workflowId) throw new Error('Escolhe o workflow a correr.');
  const chain = [...callChainOf(context.triggerData), context.workflow.id];
  if (chain.includes(workflowId)) {
    throw new Error(
      'Esse workflow já está a correr nesta cadeia (chamava-se a si próprio sem fim).',
    );
  }
  if (chain.length > MAX_CALL_DEPTH) {
    throw new Error(
      `No máximo ${MAX_CALL_DEPTH} workflows chamados uns dentro dos outros.`,
    );
  }
  const target = await context.deps.prisma.workflow.findFirst({
    where: { id: workflowId, userId: context.userId },
    select: { id: true, name: true },
  });
  if (!target) throw new Error('O workflow a correr já não existe.');
  const raw = renderValue(context.node.config.input ?? '', context.outputs);
  let data: Record<string, unknown> = {};
  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    data = raw as Record<string, unknown>;
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed: unknown = JSON.parse(raw);
      data =
        typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : { value: parsed };
    } catch {
      data = { value: raw };
    }
  } else if (raw !== '' && raw !== undefined && raw !== null) {
    data = { value: raw };
  }
  const wait = context.node.config.wait !== false;
  return {
    output: { workflowId: target.id, name: target.name, data },
    subworkflow: { workflowId: target.id, data, wait },
    summary: `«${target.name}»${wait ? ' · à espera do fim' : ''}`,
  };
};
