import { STALE_RESTORE_MS, staleRestore } from './staleRestore';

describe('staleRestore', () => {
  const now = Date.parse('2026-12-11T12:00:00Z');

  it('a correr há pouco não está presa', () => {
    expect(staleRestore('running', '2026-12-11T11:30:00Z', now)).toBe(false);
  });

  it('a correr há mais do que o limite está presa', () => {
    const old = new Date(now - STALE_RESTORE_MS - 1).toISOString();
    expect(staleRestore('running', old, now)).toBe(true);
  });

  it('sem hora de início conta como presa; outros estados nunca', () => {
    expect(staleRestore('running', null, now)).toBe(true);
    expect(staleRestore('done', null, now)).toBe(false);
  });
});
