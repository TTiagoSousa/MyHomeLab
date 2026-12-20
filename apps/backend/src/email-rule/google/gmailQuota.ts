import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * A quota do Gmail gerida antes de gastar, em vez de só reagir ao erro. O Google dá a cada
 * conta 15 000 unidades por minuto e cada pedido custa umas tantas (ler uma mensagem 5, uma
 * conversa 10, enviar 100…). O Gmail não diz quanto resta e a quota é partilhada com
 * tudo o que usa a mesma conta (outra instância do MyHomeLab, por exemplo), por isso esta
 * instância só conta com uma parte (GMAIL_QUOTA_PER_MINUTE, 7500 por omissão).
 *
 * Cada conta tem um balde que enche continuamente ao ritmo do teto (sem rajadas: no
 * máximo 10 segundos de pedidos de uma vez). Cada pedido tira o seu custo antes de sair
 * e, se não houver, espera. Há três prioridades:
 * - interactive — o que ele está a fazer no Email (abrir, ler, arquivar, enviar): pode
 *   esvaziar o balde e nunca espera mais do que uns segundos;
 * - normal — as regras, o histórico de minuto a minuto, o assistente: deixa um quarto do
 *   balde para o que é interativo;
 * - background — a primeira cópia do email: só gasta com metade do balde cheio e nunca
 *   mais do que 60% do teto, o resto fica para os outros.
 * Quando o Gmail recusa por quota mesmo assim (a outra instância gastou de mais), o balde
 * esvazia e o normal pára um minuto e o background três; o interativo continua.
 */

export type GmailPriority = 'interactive' | 'normal' | 'background';

const priorityContext = new AsyncLocalStorage<GmailPriority>();

/** Corre a função com esta prioridade nos pedidos ao Gmail que ela fizer (e nos que esses fizerem). */
export function withGmailPriority<T>(
  priority: GmailPriority,
  work: () => Promise<T>,
): Promise<T> {
  return priorityContext.run(priority, work);
}

export const currentGmailPriority = (): GmailPriority =>
  priorityContext.getStore() ?? 'normal';

/** Os tokens de acesso de cada conta (o balde é da conta; o token muda de hora a hora). */
const tokenAccounts = new Map<string, string>();
const MAX_TOKENS = 500;

export function rememberGmailToken(accessToken: string, accountId: string) {
  if (tokenAccounts.size >= MAX_TOKENS) {
    const [oldest] = tokenAccounts.keys();
    if (oldest !== undefined) tokenAccounts.delete(oldest);
  }
  tokenAccounts.set(accessToken, accountId);
}

/** A chave do balde: a conta do token (ou o próprio token, se não se souber de quem é). */
export function gmailQuotaKey(headers: RequestInit['headers']): string {
  let authorization = '';
  if (headers instanceof Headers) {
    authorization = headers.get('authorization') ?? '';
  } else if (Array.isArray(headers)) {
    authorization =
      headers.find(([name]) => name.toLowerCase() === 'authorization')?.[1] ??
      '';
  } else if (headers) {
    const entry = Object.entries(headers).find(
      ([name]) => name.toLowerCase() === 'authorization',
    );
    authorization = entry?.[1] ?? '';
  }
  const token = authorization.replace(/^Bearer\s+/i, '');
  return tokenAccounts.get(token) ?? token;
}

/** O custo em unidades de um pedido à API do Gmail (a tabela do Google). */
function requestCost(method: string, path: string): number {
  const upper = method.toUpperCase();
  const route = path.replace(/^.*\/users\/me/, '').replace(/\?.*$/, '');
  if (/\/messages\/send$|\/drafts\/send$/.test(route)) return 100;
  if (/\/watch$/.test(route)) return 100;
  if (/\/messages\/batch(Modify|Delete)$/.test(route)) return 50;
  if (/\/messages\/(import|insert)$/.test(route)) return 25;
  if (route.startsWith('/threads')) return upper === 'DELETE' ? 20 : 10;
  if (route.startsWith('/drafts')) return 10;
  if (route.startsWith('/messages')) return upper === 'DELETE' ? 10 : 5;
  if (route.startsWith('/labels')) return upper === 'GET' ? 1 : 5;
  if (route.startsWith('/history')) return 2;
  if (route.startsWith('/profile')) return 1;
  return 5;
}

/** O custo de um pedido; num lote, a soma dos pedidos de dentro. */
export function gmailRequestCost(
  url: string,
  method = 'GET',
  body?: unknown,
): number {
  if (url.includes('/upload/gmail/')) return 100;
  if (url.includes('/batch/gmail/') && typeof body === 'string') {
    const parts = [
      ...body.matchAll(/^(GET|POST|PUT|PATCH|DELETE)\s+(\S+)/gm),
    ].map(([, partMethod, path]) => requestCost(partMethod, path));
    return parts.reduce((sum, cost) => sum + cost, 0) || 5;
  }
  return requestCost(method, new URL(url).pathname);
}

interface Clock {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

interface Bucket {
  level: number;
  backgroundLevel: number;
  at: number;
  pausedUntil: Record<'normal' | 'background', number>;
}

/** O máximo que um pedido interativo espera; depois sai mesmo sem quota (o Gmail logo diz). */
const MAX_INTERACTIVE_WAIT_MS = 5_000;
const BACKGROUND_SHARE = 0.6;
const PAUSE_MS = { normal: 60_000, background: 180_000 };
/** Quanto do balde cada prioridade tem de deixar para as de cima. */
const RESERVE = { interactive: 0, normal: 0.25, background: 0.5 };

export class GmailQuotaBuckets {
  private readonly buckets = new Map<string, Bucket>();
  private readonly ratePerMs: number;
  private readonly burst: number;

  constructor(
    perMinute: number,
    private readonly clock: Clock = {
      now: () => Date.now(),
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    },
  ) {
    this.ratePerMs = perMinute / 60_000;
    this.burst = perMinute / 6;
  }

  private bucket(key: string): Bucket {
    const now = this.clock.now();
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = {
        level: this.burst,
        backgroundLevel: this.burst * BACKGROUND_SHARE,
        at: now,
        pausedUntil: { normal: 0, background: 0 },
      };
      this.buckets.set(key, bucket);
    }
    const elapsed = now - bucket.at;
    bucket.level = Math.min(
      this.burst,
      bucket.level + elapsed * this.ratePerMs,
    );
    bucket.backgroundLevel = Math.min(
      this.burst * BACKGROUND_SHARE,
      bucket.backgroundLevel + elapsed * this.ratePerMs * BACKGROUND_SHARE,
    );
    bucket.at = now;
    return bucket;
  }

  /** Tira o custo do balde da conta, esperando o que for preciso para a prioridade. */
  async take(
    key: string,
    cost: number,
    priority: GmailPriority = currentGmailPriority(),
  ): Promise<void> {
    const started = this.clock.now();
    const needed = Math.min(cost, this.burst);
    for (;;) {
      const bucket = this.bucket(key);
      const now = this.clock.now();
      if (priority !== 'interactive' && bucket.pausedUntil[priority] > now) {
        await this.clock.sleep(
          Math.min(bucket.pausedUntil[priority] - now, 5_000),
        );
        continue;
      }
      const reserve = this.burst * RESERVE[priority];
      const backgroundShort =
        priority === 'background'
          ? Math.min(needed, this.burst * BACKGROUND_SHARE) -
            bucket.backgroundLevel
          : 0;
      const short = Math.max(needed + reserve - bucket.level, 0);
      const overdue =
        priority === 'interactive' && now - started >= MAX_INTERACTIVE_WAIT_MS;
      if ((short <= 0 && backgroundShort <= 0) || overdue) {
        bucket.level -= cost;
        if (priority === 'background') {
          bucket.backgroundLevel -= cost;
        }
        return;
      }
      const wait = Math.max(
        short / this.ratePerMs,
        backgroundShort / (this.ratePerMs * BACKGROUND_SHARE),
      );
      await this.clock.sleep(Math.min(Math.ceil(wait), 5_000));
    }
  }

  /** O Gmail recusou por quota: esvazia o balde e pára o normal e o background uns tempos. */
  exceeded(key: string) {
    const bucket = this.bucket(key);
    const now = this.clock.now();
    bucket.level = Math.min(bucket.level, 0);
    bucket.backgroundLevel = Math.min(bucket.backgroundLevel, 0);
    bucket.pausedUntil = {
      normal: now + PAUSE_MS.normal,
      background: now + PAUSE_MS.background,
    };
  }
}

/** O teto desta instância por conta e por minuto (o Google dá 15 000 a cada conta). */
const PER_MINUTE = Number(process.env.GMAIL_QUOTA_PER_MINUTE) || 7_500;

export const gmailQuota = new GmailQuotaBuckets(PER_MINUTE);
