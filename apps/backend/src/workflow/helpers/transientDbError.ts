/**
 * Os códigos do Prisma de uma falha passageira da base: sem ligação, ligação fechada,
 * sem ligações livres no pool, transação que passou do tempo ou em conflito.
 */
const TRANSIENT_CODES = new Set([
  'P1001',
  'P1002',
  'P1008',
  'P1017',
  'P2024',
  'P2028',
  'P2034',
]);

const TRANSIENT_TEXT =
  /Transaction API error|Transaction already closed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|Connection terminated|Can't reach database|server closed the connection|too many clients/i;

/** Uma falha da base que passa sozinha (vale a pena tentar outra vez daqui a pouco). */
export function isTransientDbError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  if (typeof code === 'string' && TRANSIENT_CODES.has(code)) return true;
  const message = error instanceof Error ? error.message : '';
  return TRANSIENT_TEXT.test(message);
}

const DELAYS_MS = [500, 2000];

/**
 * Corre `work` e, numa falha passageira da base, tenta outra vez (até 3 vezes, à espera
 * de 0,5 s e depois 2 s). `work` tem de criar os pedidos de cada vez: um pedido do Prisma
 * não se reaproveita noutra transação.
 */
export async function withDbRetry<T>(
  work: () => Promise<T>,
  delays: number[] = DELAYS_MS,
): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= delays.length || !isTransientDbError(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
  }
}

/** O tempo máximo das transações do motor (o de origem, 5 s, chegava a não dar). */
export const ENGINE_TX = { maxWait: 10_000, timeout: 15_000 };
