/**
 * O que volta de uma ferramenta, no máximo (o resto corta-se com um aviso). Cada
 * resultado fica no contexto do agente até ao fim da corrida e paga-se em cada passo
 * seguinte: 20 000 caracteres (uns 5 000 tokens) chegam para quase tudo, e o que é
 * maior pede-se aos bocados.
 */
export const MAX_RESULT_CHARS = 20_000;

/** As ferramentas que leem aos bocados: o argumento com que se pede o resto. */
const PAGING_ARGS = ['offset', 'fromRow', 'cursor', 'page', 'pageToken'];

/** Como pedir o resto a esta ferramenta (pelos argumentos que ela aceita), se der. */
export function pagingHint(
  toolName: string,
  inputSchema: { properties?: unknown } | undefined,
): string | null {
  const properties = (inputSchema?.properties ?? {}) as Record<string, unknown>;
  const args = PAGING_ARGS.filter((arg) => properties[arg]);
  return args.length
    ? `pede o resto com ${toolName} e ${args.join(' ou ')} a partir de onde isto parou`
    : null;
}

/** Corta o resultado de uma ferramenta da ponte MCP. */
export const clip = (text: string, hint?: string | null) =>
  text.length > MAX_RESULT_CHARS
    ? `${text.slice(0, MAX_RESULT_CHARS)}\n\n[… cortado — a resposta tinha ${text.length} caracteres e só vão os primeiros ${MAX_RESULT_CHARS}; ${hint ?? 'pede menos de cada vez (um filtro, um intervalo, um limite mais pequeno)'}]`
    : text;
