import { GOOGLE_TIMEOUT_MS } from './google-oauth.client';

const MAX_RETRIES = 4;
const BASE_RETRY_DELAY_MS = 500;
/** Acima disto não se espera: falha agora e a próxima volta tenta outra vez. */
const MAX_RETRY_DELAY_MS = 30_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function isRateLimited(response: Response): Promise<boolean> {
  const body = await response
    .clone()
    .text()
    .catch(() => '');
  return /rateLimitExceeded|userRateLimitExceeded|quotaExceeded/i.test(body);
}

/**
 * Um pedido às APIs Google (Tasks, Drive, Folhas) que espera e repete quando a Google
 * pede calma: 429, ou 403 com rateLimitExceeded. Respeita o Retry-After até 30 s; senão,
 * espera a dobrar (0,5 s, 1 s, 2 s…). Um 5xx só se repete nas leituras: uma escrita que
 * deu 5xx pode ter ficado feita, e repeti-la duplicava (uma linha, uma tarefa).
 */
export async function googleFetch(
  url: string,
  init: RequestInit = {},
  timeoutMs = GOOGLE_TIMEOUT_MS,
): Promise<Response> {
  const read = !init.method || init.method.toUpperCase() === 'GET';
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const retryable =
      response.status === 429 ||
      (read && response.status >= 500) ||
      (response.status === 403 && (await isRateLimited(response)));
    if (!retryable || attempt >= MAX_RETRIES) return response;
    const retryAfter = Number(response.headers.get('retry-after'));
    const delay =
      Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : BASE_RETRY_DELAY_MS * 2 ** attempt;
    if (delay > MAX_RETRY_DELAY_MS) return response;
    await sleep(delay);
  }
}
