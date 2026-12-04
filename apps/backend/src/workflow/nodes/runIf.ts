import {
  CONDITION_OPS,
  ConditionOp,
  evaluateCondition,
} from '../helpers/evaluateCondition';
import { renderTemplate } from '../helpers/renderTemplate';
import { NodeRunner, configText } from './nodeContext';

/** "Se": compara um valor dos nós de trás e segue por "sim" ou "não". Sem IA. */
export const runIf: NodeRunner = (context) => {
  const op = (CONDITION_OPS as readonly string[]).includes(
    configText(context, 'op'),
  )
    ? (configText(context, 'op') as ConditionOp)
    : 'equals';
  const value = renderTemplate(configText(context, 'value'), context.outputs);
  const compare = renderTemplate(
    configText(context, 'compare'),
    context.outputs,
  );
  const result = evaluateCondition(value, op, compare);
  return Promise.resolve({
    output: { result, value },
    port: result ? 'sim' : 'nao',
    summary: `"${value.slice(0, 60)}" → ${result ? 'sim' : 'não'}`,
  });
};
