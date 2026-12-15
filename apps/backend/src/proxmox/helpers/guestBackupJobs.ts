import { ProxmoxBackupJob, ProxmoxClient } from '../proxmox.client';

export interface GuestBackupJobs {
  /** As tarefas de backup ligadas que apanham este CT/VM. */
  jobs: ProxmoxBackupJob[];
  /** O backup mais recente nos storages dessas tarefas (visto pelo Proxmox). */
  latest: { at: Date; storage: string } | null;
  /** "vm" ou "ct", pelo nome dos backups (vazio se não há nenhum). */
  type: string | null;
  errors: string[];
}

const ids = (text?: string) =>
  (text ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** A tarefa apanha a máquina: por VMID, por "todas" sem a excluir, ou por pool. */
export function jobCovers(
  job: ProxmoxBackupJob,
  vmid: number,
  notBackedUp: Set<number> | null,
) {
  if (job.enabled === 0) return false;
  const id = String(vmid);
  if (ids(job.vmid).includes(id)) return true;
  if (job.all) return !ids(job.exclude).includes(id);
  if (job.pool) return notBackedUp ? !notBackedUp.has(vmid) : false;
  return false;
}

/**
 * O backup automático de um CT/VM pelo lado do Proxmox: as tarefas agendadas (Datacenter →
 * Backup) que o apanham e o backup mais recente nos storages delas. Só lê.
 */
export async function guestBackupJobs(
  client: ProxmoxClient,
  vmid: number,
): Promise<GuestBackupJobs> {
  const errors: string[] = [];
  const all: ProxmoxBackupJob[] = await client
    .backupJobs()
    .catch((error: unknown) => {
      errors.push(`tarefas de backup: ${errorText(error)}`);
      return [];
    });
  const needsPools = all.some((job) => job.pool && job.enabled !== 0);
  const notBackedUp = needsPools
    ? await client
        .notBackedUp()
        .then((list) => new Set(list.map((item) => Number(item.vmid))))
        .catch(() => null)
    : null;
  const jobs = all.filter((job) => jobCovers(job, vmid, notBackedUp));
  const storages = [
    ...new Set(jobs.map((job) => job.storage).filter(Boolean)),
  ] as string[];
  let latest: GuestBackupJobs['latest'] = null;
  let type: string | null = null;
  if (storages.length) {
    const nodes = await client.listNodes().catch((error: unknown) => {
      errors.push(`nós: ${errorText(error)}`);
      return [];
    });
    for (const storage of storages) {
      for (const { node } of nodes) {
        const backups = await client
          .storageBackups(node, storage, vmid)
          .catch((error: unknown) => {
            errors.push(`${storage} em ${node}: ${errorText(error)}`);
            return [];
          });
        for (const backup of backups) {
          type ??= /backup\/(vm|ct)\//.exec(backup.volid)?.[1] ?? null;
          const at = new Date(backup.ctime * 1000);
          if (!latest || at > latest.at) latest = { at, storage };
        }
        // Um storage partilhado (como um PBS) vê-se igual em todos os nós.
        if (backups.length) break;
      }
    }
  }
  return { jobs, latest, type, errors };
}
