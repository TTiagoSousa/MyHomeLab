import {
  decideStandby,
  deferUntilActive,
  instanceActive,
  setInstanceStandby,
} from './instanceMode';

describe('instância em espera', () => {
  afterEach(() => setInstanceStandby(false));

  it('vale a escolha guardada em Admin; sem linha, ativa', () => {
    const at = new Date('2026-12-17T18:00:00Z');
    expect(decideStandby(null)).toBe(false);
    expect(decideStandby({ standby: true, changedAt: at })).toBe(true);
    expect(decideStandby({ standby: false, changedAt: at })).toBe(false);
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
