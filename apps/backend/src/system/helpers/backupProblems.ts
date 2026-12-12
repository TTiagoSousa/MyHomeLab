import { BackupStatus } from './readBackupStatus';

/** O dump é diário (03:30): passado isto sem um novo, o cron deixou de correr. */
export const BACKUP_MAX_AGE_MS = 36 * 60 * 60_000;

export interface BackupProblems {
  /** O backup falhou ou está velho (aviso laranja até o próximo correr bem). */
  failed: string | null;
  /** Correu bem mas a cópia ficou só no container. */
  noOffsite: string | null;
}

/**
 * O que há a avisar sobre os dumps diários da base de dados. Sem estado (ainda não
 * correu nenhum dump desde que o backup.sh o escreve) não se avisa nada.
 */
export function backupProblems(
  status: BackupStatus | null,
  now = new Date(),
): BackupProblems {
  if (!status) return { failed: null, noOffsite: null };
  const parsed = status.finishedAt ? new Date(status.finishedAt) : null;
  const finished = parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
  const age = finished ? now.getTime() - finished.getTime() : Infinity;

  let failed: string | null = null;
  if (status.state === 'failed') {
    failed = `O backup diário da base de dados falhou: ${status.message || 'sem detalhes'}`;
  } else if (age > BACKUP_MAX_AGE_MS) {
    const when = finished
      ? finished.toISOString().slice(0, 16)
      : 'desconhecido';
    failed = `O último backup da base de dados é de ${when}: o backup diário não está a correr (cron do container).`;
  }

  const noOffsite =
    status.state === 'success' && !status.offsite
      ? 'As cópias da base de dados ficam só dentro do container do MyHomeLab: se ele se perder, perdem-se com ele. Põe uma pasta de outra máquina em BACKUP_OFFSITE_DIR (myhomelab-config).'
      : null;

  return { failed, noOffsite };
}
