import { renderTemplate } from './renderTemplate';
import { RunOutputs, TOKEN_SOURCE, resolveToken } from './templateToken';

const ONLY_TOKEN = new RegExp(String.raw`^\s*${TOKEN_SOURCE}\s*$`, 'u');

/**
 * Como o renderTemplate, mas um campo que é só uma ficha ("{{ler.emails}}") fica com o
 * valor tal e qual (uma lista continua lista, um número continua número). É o que o
 * "Definir valores" guarda.
 */
export function renderValue(template: unknown, outputs: RunOutputs): unknown {
  if (typeof template !== 'string') return template ?? '';
  const only = ONLY_TOKEN.exec(template);
  if (only) return resolveToken(outputs, only[1], only[2], only[3] ?? '') ?? '';
  return renderTemplate(template, outputs);
}
