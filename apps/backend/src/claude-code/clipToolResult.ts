/** O que volta de uma ferramenta, no máximo (o resto corta-se com um aviso). */
const MAX_RESULT_CHARS = 100_000;

/** Corta o resultado de uma ferramenta da ponte MCP. */
export const clip = (text: string) =>
  text.length > MAX_RESULT_CHARS
    ? `${text.slice(0, MAX_RESULT_CHARS)}\n\n[… cortado: a resposta tinha ${text.length} caracteres]`
    : text;
