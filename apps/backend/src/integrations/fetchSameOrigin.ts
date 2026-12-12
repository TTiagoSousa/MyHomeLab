const MAX_REDIRECTS = 5;

/**
 * Um fetch que só segue redirects dentro da mesma origem (esquema, host e porta).
 * O fetch global segue redirects para outro host levando os cabeçalhos todos (o
 * X-API-Key incluído); aqui um desvio para outra origem não é seguido e volta a
 * resposta 3xx, que o cliente trata como erro.
 */
export async function fetchSameOrigin(
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  let current = new URL(url);
  let request: RequestInit = { ...init, redirect: 'manual' };
  for (let hop = 0; ; hop++) {
    const response = await fetch(current.href, request);
    const location = response.headers.get('location');
    if (response.status < 300 || response.status >= 400 || !location) {
      return response;
    }
    const next = new URL(location, current);
    if (next.origin !== current.origin || hop >= MAX_REDIRECTS) {
      return response;
    }
    await response.body?.cancel();
    const method = (request.method ?? 'GET').toUpperCase();
    const becomesGet =
      response.status === 303 ||
      ((response.status === 301 || response.status === 302) &&
        method === 'POST');
    if (becomesGet) {
      request = { ...request, method: 'GET', body: undefined };
    }
    current = next;
  }
}
