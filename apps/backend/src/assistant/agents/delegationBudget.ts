/**
 * Os travões das delegações de uma volta. Um chefe que delega em cadeia (ou em leque)
 * lança um processo `claude` por subagente: sem limites, uma volta podia abrir dezenas
 * deles, gastar a subscrição e a memória da máquina e nunca acabar.
 */

/** Quantas delegações (ask_*) pode haver numa volta, somando a cadeia toda. */
export const MAX_DELEGATIONS = 12;

/** Quantos subagentes do mesmo chefe correm ao mesmo tempo; os outros esperam. */
export const MAX_PARALLEL = 3;

/** O relatório de um subagente que volta ao chefe, no máximo. */
export const MAX_REPORT_CHARS = 12_000;

/** Quanto pode durar a corrida de um agente, pela profundidade (0 = o de topo). */
const DEPTH_TIMEOUT_MIN = [20, 15, 10, 6];

export const timeoutForDepth = (depth: number) =>
  DEPTH_TIMEOUT_MIN[Math.min(depth, DEPTH_TIMEOUT_MIN.length - 1)] * 60_000;

/** Gasta uma delegação; false quando a volta já não tem mais. */
export function takeDelegation(budget: { left: number }): boolean {
  if (budget.left <= 0) return false;
  budget.left -= 1;
  return true;
}

/** Corta um relatório comprido (o princípio e o fim, que é onde costuma estar a conclusão). */
export function capReport(text: string, max = MAX_REPORT_CHARS): string {
  if (text.length <= max) return text;
  const tail = Math.floor(max / 4);
  const head = max - tail;
  return `${text.slice(0, head)}\n\n[… relatório cortado: tinha ${text.length} caracteres; ficam o princípio e o fim. Se precisares do meio, pede-lho mais curto ou por partes …]\n\n${text.slice(-tail)}`;
}

/**
 * Um limite de trabalhos ao mesmo tempo (os subagentes de um chefe). Cada chefe tem o
 * seu: um limite partilhado pela cadeia prendia-se (o chefe à espera do subagente que
 * espera por uma vaga que o chefe tem).
 */
export function limitParallel(max: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (running >= max) await new Promise<void>((go) => waiting.push(go));
    else running += 1;
    try {
      return await work();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}

/**
 * Um sinal que para quando o de cima para (o "Parar", o chefe que falhou ou acabou) e
 * quando se chama `stop` — o fim desta corrida, para não ficarem subagentes órfãos.
 */
export function childSignal(parent?: AbortSignal) {
  const controller = new AbortController();
  const stop = () => controller.abort();
  parent?.addEventListener('abort', stop, { once: true });
  if (parent?.aborted) controller.abort();
  return {
    signal: controller.signal,
    stop: () => {
      parent?.removeEventListener('abort', stop);
      controller.abort();
    },
  };
}
