import {
  capReport,
  childSignal,
  limitParallel,
  takeDelegation,
  timeoutForDepth,
} from './delegationBudget';

describe('delegationBudget', () => {
  it('gasta as delegações até acabarem', () => {
    const budget = { left: 2 };
    expect(takeDelegation(budget)).toBe(true);
    expect(takeDelegation(budget)).toBe(true);
    expect(takeDelegation(budget)).toBe(false);
  });

  it('corre no máximo N ao mesmo tempo', async () => {
    const run = limitParallel(2);
    let running = 0;
    let peak = 0;
    const job = () =>
      run(async () => {
        running += 1;
        peak = Math.max(peak, running);
        await new Promise((resolve) => setImmediate(resolve));
        running -= 1;
      });
    await Promise.all([job(), job(), job(), job(), job()]);
    expect(peak).toBe(2);
  });

  it('corta o relatório pelo princípio e pelo fim', () => {
    const report = capReport(`INICIO${'x'.repeat(500)}FIM`, 100);
    expect(report.startsWith('INICIO')).toBe(true);
    expect(report.endsWith('FIM')).toBe(true);
    expect(report).toContain('relatório cortado');
    expect(capReport('curto', 100)).toBe('curto');
  });

  it('os mais fundos têm menos tempo', () => {
    expect(timeoutForDepth(0)).toBeGreaterThan(timeoutForDepth(1));
    expect(timeoutForDepth(9)).toBe(timeoutForDepth(3));
  });

  it('o sinal do filho para com o pai e com o fim da corrida', () => {
    const parent = new AbortController();
    const child = childSignal(parent.signal);
    parent.abort();
    expect(child.signal.aborted).toBe(true);
    const other = childSignal(new AbortController().signal);
    other.stop();
    expect(other.signal.aborted).toBe(true);
  });
});
