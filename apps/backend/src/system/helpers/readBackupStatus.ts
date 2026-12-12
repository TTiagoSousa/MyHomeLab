import { promises as fs } from 'fs';
import { join } from 'path';
import { stateDir, updatesDir } from './updateFiles';

/** O resultado do último dump diário da base de dados (deploy/proxmox/backup.sh). */
export interface BackupStatus {
  state: 'success' | 'failed';
  message: string;
  file: string | null;
  /** A pasta offsite para onde foi a cópia; null quando ficou só no container. */
  offsite: string | null;
  /** true quando o dump foi reposto numa base à parte e lido de volta (ao domingo). */
  verified: boolean | null;
  finishedAt: string | null;
}

/**
 * Lê o `state/backup-status.json` que o backup.sh (root) escreve no fim de cada dump.
 * Sem SYSTEM_UPDATES_DIR (desenvolvimento) ou antes do primeiro dump: null.
 */
export async function readBackupStatus(): Promise<BackupStatus | null> {
  const dir = updatesDir();
  if (!dir) return null;
  const raw = await fs
    .readFile(join(stateDir(dir), 'backup-status.json'), 'utf8')
    .catch(() => null);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<BackupStatus>;
    return {
      state: parsed.state === 'success' ? 'success' : 'failed',
      message: typeof parsed.message === 'string' ? parsed.message : '',
      file: typeof parsed.file === 'string' && parsed.file ? parsed.file : null,
      offsite:
        typeof parsed.offsite === 'string' && parsed.offsite
          ? parsed.offsite
          : null,
      verified: typeof parsed.verified === 'boolean' ? parsed.verified : null,
      finishedAt:
        typeof parsed.finishedAt === 'string' ? parsed.finishedAt : null,
    };
  } catch {
    return null;
  }
}
