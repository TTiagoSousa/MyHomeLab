import {
  isPbsTokenId,
  normalizePbsFingerprint,
  normalizePbsUrl,
} from './pbs.client';

describe('pbs.client', () => {
  it('normaliza o endereço: https e porta 8007 sem protocolo, sem caminho', () => {
    expect(normalizePbsUrl('192.168.1.20')).toBe('https://192.168.1.20:8007');
    expect(normalizePbsUrl(' https://pbs.example.com/#pbsDashboard ')).toBe(
      'https://pbs.example.com',
    );
    expect(normalizePbsUrl('https://192.168.1.20:8007/api2/json/')).toBe(
      'https://192.168.1.20:8007',
    );
  });

  it('normaliza a impressão digital e recusa o que não é SHA-256', () => {
    const hex = 'ab'.repeat(32);
    expect(normalizePbsFingerprint(hex)).toBe(Array(32).fill('AB').join(':'));
    expect(normalizePbsFingerprint(Array(32).fill('ab').join(':'))).toBe(
      Array(32).fill('AB').join(':'),
    );
    expect(normalizePbsFingerprint('ab:cd')).toBeNull();
  });

  it('reconhece o id de um token', () => {
    expect(isPbsTokenId('root@pam!myhomelab')).toBe(true);
    expect(isPbsTokenId('backup@pbs!leitura-1')).toBe(true);
    expect(isPbsTokenId('root@pam')).toBe(false);
    expect(isPbsTokenId('root!token')).toBe(false);
  });
});

describe('versões do PBS', () => {
  it('junta a versão e a release do /version', () => {
    const { pbsFullVersion } =
      jest.requireActual<typeof import('./pbs.client')>('./pbs.client');
    expect(pbsFullVersion({ version: '3.2', release: '7' })).toBe('3.2.7');
    expect(pbsFullVersion({ version: '4.0', release: '4.0.14' })).toBe(
      '4.0.14',
    );
  });

  it('lê a mais recente do proxmox-backup-server num Packages', () => {
    const { latestPbsPackageVersion } =
      jest.requireActual<typeof import('./pbs.client')>('./pbs.client');
    const packages = [
      'Package: proxmox-backup-server\nVersion: 4.2.10-1\n',
      'Package: proxmox-backup-client\nVersion: 4.9.0-1\n',
      'Package: proxmox-backup-server\nVersion: 4.2.9-1\n',
    ].join('\n');
    expect(latestPbsPackageVersion(packages)).toBe('4.2.10');
  });
});
