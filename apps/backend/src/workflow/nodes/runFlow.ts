import {
  CONDITION_OPS,
  ConditionOp,
  evaluateCondition,
} from '../helpers/evaluateCondition';
import { renderTemplate } from '../helpers/renderTemplate';
import { renderValue } from '../helpers/renderValue';
import {
  EMPTY_PORT,
  MAX_FOR_EACH_ITEMS,
  OTHER_PORT,
  CHILD_TRIGGERS,
  asText,
  entriesOf,
  forEachConcurrency,
  restartLimit,
} from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

const opOf = (value: string): ConditionOp =>
  (CONDITION_OPS as readonly string[]).includes(value)
    ? (value as ConditionOp)
    : 'equals';

/** A lista que uma ficha deu ("{{ler.emails}}"): o JSON da lista, ou vazia. */
function listFrom(context: NodeContext, key: string): unknown[] {
  const direct = renderValue(configText(context, key), context.outputs);
  if (Array.isArray(direct)) return direct;
  const rendered = renderTemplate(
    configText(context, key),
    context.outputs,
  ).trim();
  if (!rendered) return [];
  try {
    const value: unknown = JSON.parse(rendered);
    if (Array.isArray(value)) return value;
    return value === null || value === undefined ? [] : [value];
  } catch {
    return rendered
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  }
}

/** O campo de um item ("from", "subject", ou com pontos para dentro). */
function fieldOf(item: unknown, path: string): string {
  if (!path)
    return typeof item === 'object' ? JSON.stringify(item) : asText(item);
  let value: unknown = item;
  for (const key of path.split('.')) {
    value =
      value && typeof value === 'object'
        ? (value as Record<string, unknown>)[key]
        : undefined;
  }
  return typeof value === 'object' && value !== null
    ? JSON.stringify(value)
    : asText(value);
}

/**
 * "Para cada": corre os passos da saída "item" uma vez por item, cada volta numa
 * execução-filha (no máximo `concurrency` ao mesmo tempo). A saída "segue" só continua
 * quando todas as voltas acabarem, com o que cada uma deu (`results`).
 */
export const runForEach: NodeRunner = (context) => {
  const max = Math.min(
    MAX_FOR_EACH_ITEMS,
    Math.max(1, Number(context.node.config.max) || 50),
  );
  const all = listFrom(context, 'items');
  const items = all.slice(0, max);
  return Promise.resolve({
    output: { count: items.length, total: all.length, items },
    children: {
      items,
      concurrency: forEachConcurrency(context.node.config),
    },
    summary: `${items.length} voltas${all.length > items.length ? ` (de ${all.length}; o máximo é ${max})` : ''}`,
  });
};

/** "Filtrar": fica com os itens em que o campo cumpre a regra. Sem IA. */
export const runFilter: NodeRunner = (context) => {
  const op = opOf(configText(context, 'op'));
  const compare = renderTemplate(
    configText(context, 'compare'),
    context.outputs,
  );
  const field = configText(context, 'field').trim();
  const all = listFrom(context, 'items');
  const items = all.filter((item) =>
    evaluateCondition(fieldOf(item, field), op, compare),
  );
  return Promise.resolve({
    output: {
      items,
      count: items.length,
      text: items
        .map((item) =>
          typeof item === 'object' ? JSON.stringify(item) : asText(item),
        )
        .join('\n'),
    },
    port: items.length ? 'out' : EMPTY_PORT,
    summary: `${items.length} de ${all.length} ficaram`,
  });
};

/** "Escolher caminho": o primeiro caso que cumpre a regra; nenhum = "outro". Sem IA. */
export const runSwitch: NodeRunner = (context) => {
  const value = renderTemplate(configText(context, 'value'), context.outputs);
  const match = entriesOf(context.node.config, 'cases').find((entry) =>
    evaluateCondition(
      value,
      opOf(entry.op ?? ''),
      renderTemplate(entry.compare ?? '', context.outputs),
    ),
  );
  return Promise.resolve({
    output: { case: match?.name ?? OTHER_PORT, value },
    port: match?.port ?? OTHER_PORT,
    summary: `"${value.slice(0, 60)}"`,
  });
};

/**
 * "Parar": acaba a execução aqui, bem ou mal, com a mensagem escrita. Em "Recomeçar o
 * workflow" acaba bem e começa logo outra execução igual, do início — até ao limite de
 * vezes seguidas do passo (aí só pára e diz porquê).
 */
export const runStop: NodeRunner = (context) => {
  if (configText(context, 'status') === 'restart') return restart(context);
  const failed = configText(context, 'status') === 'failed';
  const message = renderTemplate(
    configText(context, 'message'),
    context.outputs,
  ).trim();
  return Promise.resolve({
    output: { status: failed ? 'failed' : 'done', message },
    stop: { status: failed ? 'failed' : 'done', message },
    summary: `${failed ? 'parou com falha' : 'parou'}${message ? `: ${message.slice(0, 120)}` : ''}`,
  });
};

/** O "Recomeçar o workflow" (nunca dentro de um "Para cada" nem de um workflow chamado). */
function restart(context: NodeContext) {
  const trigger = asText(context.triggerData.trigger);
  if (CHILD_TRIGGERS.includes(trigger)) {
    throw new Error(
      'O "Recomeçar o workflow" não funciona dentro de um «Para cada» nem num workflow chamado por outro.',
    );
  }
  const done = Number(context.triggerData.restarts) || 0;
  const limit = restartLimit(context.node.config);
  if (done >= limit) {
    const message = `Chegou ao limite de ${limit} recomeços seguidos: parou aqui.`;
    return Promise.resolve({
      output: { status: 'done', message, restarts: done },
      stop: { status: 'done' as const, message },
      summary: message,
    });
  }
  return Promise.resolve({
    output: { status: 'restart', restarts: done + 1 },
    stop: { status: 'done' as const, message: '', restart: done + 1 },
    summary: `recomeça (${done + 1}.ª vez seguida, no máximo ${limit})`,
  });
}
