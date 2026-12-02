import { clickhouseLine } from './clickhouse.client';

describe('clickhouseLine', () => {
  it('lê a linha dos dois primeiros números', () => {
    expect(clickhouseLine('26.3.9.8')).toBe('26.3');
    expect(clickhouseLine('v26.11.8.18')).toBe('26.11');
  });

  it('sem versão, sem linha', () => {
    expect(clickhouseLine('?')).toBeNull();
  });
});
