import { compareVersions } from './releases';

describe('compareVersions', () => {
  it('compara número a número', () => {
    expect(compareVersions('4.10.0', '4.9.2')).toBeGreaterThan(0);
    expect(compareVersions('v1.2.3', '1.2.3')).toBe(0);
    expect(compareVersions('13.0.1+gitea-1.22.0', '13.0.1')).toBe(0);
  });

  it('a pré-versão vem antes da final', () => {
    expect(compareVersions('1.2.0-rc.1', '1.2.0')).toBeLessThan(0);
    expect(compareVersions('1.2.0', '1.2.0-rc.1')).toBeGreaterThan(0);
    expect(compareVersions('2025.1.0b3', '2025.1.0')).toBeLessThan(0);
    expect(compareVersions('1.2.0-rc.2', '1.2.0-rc.1')).toBeGreaterThan(0);
    expect(compareVersions('1.2.0-beta', '1.2.0-alpha')).toBeGreaterThan(0);
    expect(compareVersions('1.2.0-rc.1', '1.1.9')).toBeGreaterThan(0);
  });

  it('um sufixo só com números continua a ser mais um número', () => {
    expect(compareVersions('6.8.12-4', '6.8.12-3')).toBeGreaterThan(0);
    expect(compareVersions('6.8.12-4', '6.8.12')).toBeGreaterThan(0);
  });
});
