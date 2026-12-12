import { BACKUP_MAX_AGE_MS, backupProblems } from './backupProblems';
import { BackupStatus } from './readBackupStatus';

const now = new Date('2026-12-11T12:00:00Z');
const status = (over: Partial<BackupStatus> = {}): BackupStatus => ({
  state: 'success',
  message: 'ok',
  file: '/var/backups/myhomelab/myhomelab-20261211-0330.sql.gz',
  offsite: '/mnt/backups',
  verified: null,
  finishedAt: '2026-12-11T03:31:00Z',
  ...over,
});

describe('backupProblems', () => {
  it('não avisa nada sem estado (ainda não correu nenhum dump)', () => {
    expect(backupProblems(null, now)).toEqual({
      failed: null,
      noOffsite: null,
    });
  });

  it('um backup recente com cópia offsite está bem', () => {
    expect(backupProblems(status(), now)).toEqual({
      failed: null,
      noOffsite: null,
    });
  });

  it('avisa quando o último falhou, com a mensagem do script', () => {
    const problems = backupProblems(
      status({ state: 'failed', message: 'disk full' }),
      now,
    );
    expect(problems.failed).toContain('disk full');
    expect(problems.noOffsite).toBeNull();
  });

  it('avisa quando o último tem mais de 36 horas', () => {
    const old = new Date(now.getTime() - BACKUP_MAX_AGE_MS - 60_000);
    expect(
      backupProblems(status({ finishedAt: old.toISOString() }), now).failed,
    ).toContain('não está a correr');
  });

  it('uma data ilegível conta como velha', () => {
    expect(
      backupProblems(status({ finishedAt: 'nope' }), now).failed,
    ).not.toBeNull();
  });

  it('avisa quando a cópia ficou só no container', () => {
    expect(backupProblems(status({ offsite: null }), now).noOffsite).toContain(
      'BACKUP_OFFSITE_DIR',
    );
  });
});
