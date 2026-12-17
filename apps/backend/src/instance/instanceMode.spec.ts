import {
  decideStandby,
  deferUntilActive,
  instanceActive,
  setInstanceStandby,
  standbySinceFromEnv,
} from './instanceMode';

describe('instância em espera', () => {
  afterEach(() => setInstanceStandby(false));

  it('lê o INSTANCE_STANDBY_SINCE do .env (com ou sem aspas)', () => {
    expect(standbySinceFromEnv('2026-12-17T18:00:00Z')?.toISOString()).toBe(
      '2026-12-17T18:00:00.000Z',
    );
    expect(standbySinceFromEnv('"2026-12-17T18:00:00Z"')).not.toBeNull();
    expect(standbySinceFromEnv('')).toBeNull();
    expect(standbySinceFromEnv(undefined)).toBeNull();
    expect(standbySinceFromEnv('ontem')).toBeNull();
  });

  it('uma reposição ganha à escolha que veio no backup; depois vale a de Admin', () => {
    const since = new Date('2026-12-17T18:00:00Z');
    const before = new Date('2026-12-01T00:00:00Z');
    const after = new Date('2026-12-17T19:00:00Z');
    expect(decideStandby(null, null)).toBe(false);
    expect(decideStandby(null, { standby: true, changedAt: before })).toBe(
      true,
    );
    expect(decideStandby(since, null)).toBe(true);
    expect(decideStandby(since, { standby: false, changedAt: before })).toBe(
      true,
    );
    expect(decideStandby(since, { standby: false, changedAt: after })).toBe(
      false,
    );
    expect(decideStandby(since, { standby: true, changedAt: after })).toBe(
      true,
    );
  });

  it('em espera guarda o arranque e corre-o só ao ativar', async () => {
    setInstanceStandby(true);
    expect(instanceActive()).toBe(false);
    const start = jest.fn();
    expect(deferUntilActive(start)).toBe(true);
    setInstanceStandby(true);
    await Promise.resolve();
    expect(start).not.toHaveBeenCalled();

    setInstanceStandby(false);
    await new Promise((resolve) => setImmediate(resolve));
    expect(instanceActive()).toBe(true);
    expect(start).toHaveBeenCalledTimes(1);
    expect(deferUntilActive(start)).toBe(false);
  });

  it('um arranque que falha não impede os outros', async () => {
    setInstanceStandby(true);
    const second = jest.fn();
    deferUntilActive(() => {
      throw new Error('falhou');
    });
    deferUntilActive(second);
    setInstanceStandby(false);
    await new Promise((resolve) => setImmediate(resolve));
    expect(second).toHaveBeenCalledTimes(1);
  });
});
