import { backupFileName } from './helpers/backupFileName';
import { backupsToDelete } from './helpers/backupsToDelete';
import { joinPath } from './helpers/nextcloudFiles';
import { BackupRetention } from 'src/generated/prisma/client/client';

describe('nomes dos backups', () => {
  it('em UTC, e a retenção fica com o mais novo na mudança de hora', () => {
    // 25 de outubro de 2026: às 02:00 de Lisboa volta para a 01:00.
    const before = backupFileName(
      'myhomelab',
      new Date('2026-10-25T00:30:00Z'),
      'zip',
    );
    const after = backupFileName(
      'myhomelab',
      new Date('2026-10-25T01:15:00Z'),
      'zip',
    );
    expect(before).toBe('myhomelab-2026-10-25_003000.zip');
    expect(
      backupsToDelete([after, before], 'myhomelab', BackupRetention.REPLACE, 1),
    ).toEqual([before]);
  });
});

describe('joinPath', () => {
  it('não deixa subir de pasta', () => {
    expect(joinPath('backups', ' .. ', 'x')).toBe('backups/x');
  });
});
