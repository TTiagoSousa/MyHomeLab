import type { Request, Response } from 'express';
import { requestRateLimit, type RateLimitOptions } from './requestRateLimit';

const options: RateLimitOptions = {
  windowMs: 60_000,
  general: 3,
  strict: { prefixes: ['/auth/login'], max: 1 },
  skip: ['/internal/'],
  maxKeys: 100,
};

function call(
  limit: ReturnType<typeof requestRateLimit>,
  path: string,
  ip = '198.51.100.7',
) {
  const headers: Record<string, string> = {};
  const res = {
    statusCode: 200,
    headers,
    setHeader: (name: string, value: string) => {
      headers[name] = value;
    },
    status: (code: number) => {
      res.statusCode = code;
      return res;
    },
    json: jest.fn(),
  };
  const next = jest.fn();
  limit({ path, ip } as Request, res as unknown as Response, next);
  return { passed: next.mock.calls.length === 1, res };
}

describe('requestRateLimit', () => {
  it('deixa passar até ao limite e depois dá 429 com Retry-After', () => {
    let now = 0;
    const limit = requestRateLimit(options, () => now);
    expect(call(limit, '/services').passed).toBe(true);
    expect(call(limit, '/services').passed).toBe(true);
    expect(call(limit, '/services').passed).toBe(true);
    const blocked = call(limit, '/services');
    expect(blocked.passed).toBe(false);
    expect(blocked.res.statusCode).toBe(429);
    expect(blocked.res.headers['Retry-After']).toBe('60');
    now = 60_000;
    expect(call(limit, '/services').passed).toBe(true);
  });

  it('o login tem um limite à parte e mais apertado', () => {
    const limit = requestRateLimit(options, () => 0);
    expect(call(limit, '/auth/login').passed).toBe(true);
    expect(call(limit, '/auth/login').passed).toBe(false);
    expect(call(limit, '/services').passed).toBe(true);
  });

  it('cada endereço conta à parte e o /internal não conta', () => {
    const limit = requestRateLimit(options, () => 0);
    for (let i = 0; i < 3; i += 1) call(limit, '/x', '198.51.100.1');
    expect(call(limit, '/x', '198.51.100.1').passed).toBe(false);
    expect(call(limit, '/x', '198.51.100.2').passed).toBe(true);
    for (let i = 0; i < 10; i += 1) {
      expect(call(limit, '/internal/mcp', '127.0.0.1').passed).toBe(true);
    }
  });
});
