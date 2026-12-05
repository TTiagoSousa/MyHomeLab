import { renderValue } from '../helpers/renderValue';
import { asText } from '../workflow.types';
import { NodeRunner } from './nodeContext';

/** Só letras, números, "_" e "-": é o que as fichas "{{passo.campo}}" aceitam. */
const fieldName = (value: unknown) =>
  asText(value)
    .trim()
    .normalize('NFD')
    .replace(/[^\w-]/g, '')
    .slice(0, 40);

/**
 * "Definir valores": dá os campos escritos, com as fichas e os filtros trocados (ex.:
 * total = "{{ler.emails | count}}"). Um campo que é só uma ficha fica com o valor tal e
 * qual (uma lista continua lista). Sem IA.
 */
export const runSet: NodeRunner = (context) => {
  const raw = Array.isArray(context.node.config.fields)
    ? (context.node.config.fields as unknown[])
    : [];
  const output: Record<string, unknown> = {};
  for (const entry of raw) {
    const item = (
      typeof entry === 'object' && entry !== null ? entry : {}
    ) as Record<string, unknown>;
    const name = fieldName(item.name);
    if (!name) continue;
    output[name] = renderValue(item.value ?? '', context.outputs);
  }
  const names = Object.keys(output);
  return Promise.resolve({
    output,
    summary: names.length
      ? `${names.length} valores: ${names.join(', ').slice(0, 120)}`
      : 'sem valores',
  });
};
