import type { NextFunction, Request, Response } from 'express';

/**
 * Um travão global de pedidos por endereço, antes de tudo o resto (até antes de o corpo ser
 * lido): quem martela a API leva 429 em vez de a deitar abaixo. Janelas fixas de um minuto,
 * em memória (um só processo). Os limites são largos para o site e a app, que fazem muitos
 * pedidos por página; o login e o registo têm um limite apertado, por cima do travão do
 * login (que conta palavras-passe erradas por utilizador). O `/internal` (a ponte MCP do
 * Claude Code, só local) não conta.
 */
export interface RateLimitRule {
  /** O caminho começa por um destes (sem o /api, que o nginx tira). */
  prefixes: string[];
  max: number;
}

export interface RateLimitOptions {
  windowMs: number;
  general: number;
  strict: RateLimitRule;
  skip: string[];
  maxKeys: number;
}

export const DEFAULT_RATE_LIMIT: RateLimitOptions = {
  windowMs: 60_000,
  general: 1200,
  strict: { prefixes: ['/auth/login', '/auth/register'], max: 20 },
  skip: ['/internal/'],
  maxKeys: 20_000,
};

interface Window {
  startedAt: number;
  count: number;
}

export function requestRateLimit(
  options: RateLimitOptions = DEFAULT_RATE_LIMIT,
  clock: () => number = Date.now,
) {
  const windows = new Map<string, Window>();

  const purge = (now: number) => {
    for (const [key, window] of windows) {
      if (now - window.startedAt >= options.windowMs) windows.delete(key);
    }
    for (const key of windows.keys()) {
      if (windows.size <= options.maxKeys) break;
      windows.delete(key);
    }
  };

  const hit = (key: string, now: number) => {
    const current = windows.get(key);
    if (!current || now - current.startedAt >= options.windowMs) {
      const fresh = { startedAt: now, count: 1 };
      windows.set(key, fresh);
      return fresh;
    }
    current.count += 1;
    return current;
  };

  return (req: Request, res: Response, next: NextFunction) => {
    const path = req.path || req.url || '/';
    if (options.skip.some((prefix) => path.startsWith(prefix))) return next();
    const now = clock();
    if (windows.size > options.maxKeys) purge(now);
    const ip = req.ip || req.socket?.remoteAddress || '?';
    const strict = options.strict.prefixes.some((prefix) =>
      path.startsWith(prefix),
    );
    const window = strict ? hit(`auth:${ip}`, now) : hit(`all:${ip}`, now);
    const max = strict ? options.strict.max : options.general;
    if (window.count <= max) return next();
    const retryAfter = Math.max(
      1,
      Math.ceil((window.startedAt + options.windowMs - now) / 1000),
    );
    res.setHeader('Retry-After', String(retryAfter));
    res.status(429).json({
      statusCode: 429,
      message: `Demasiados pedidos. Tenta outra vez daqui a ${retryAfter} s.`,
    });
  };
}
