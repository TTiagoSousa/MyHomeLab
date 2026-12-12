import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { BackupFormatError, importBackup } from './instanceImport';
import { MANIFEST_FILE } from './instanceBackup';

describe('importBackup', () => {
  it('recusa um manifesto com ficheiros fora da pasta, antes de ligar à base de dados', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'mhl-import-'));
    try {
      await writeFile(
        join(folder, MANIFEST_FILE),
        JSON.stringify({
          tables: [{ table: 'User', file: '../../etc/passwd', columns: [] }],
        }),
      );
      await expect(
        importBackup(folder, () => undefined, 'postgres://invalido'),
      ).rejects.toBeInstanceOf(BackupFormatError);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
