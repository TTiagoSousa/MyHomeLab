import { createPbsClient } from '../pbs.client';

export interface PbsLatestBackup {
  /** "ct", "vm" ou "host". */
  type: string;
  /** O VMID (ou o nome do host). */
  id: string;
  /** O datastore, com o namespace depois de "/" quando não é a raiz. */
  store: string;
  at: Date;
  ageHours: number;
  sizeGb: number | null;
  verified: string | null;
  backups: number;
}

const GIB = 1024 ** 3;

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * O backup mais recente de cada CT/VM em todos os datastores do PBS e em todos os
 * namespaces (o Proxmox VE costuma guardar os backups num namespace, não na raiz). Um
 * datastore que dê erro conta como sem backups (fica no "errors"), não pára os outros.
 */
export async function latestPbsBackups(
  client: ReturnType<typeof createPbsClient>,
  now = new Date(),
): Promise<{ items: PbsLatestBackup[]; errors: string[]; stores: number }> {
  const stores = (await client.datastoreUsage()).map((item) => item.store);
  const latest = new Map<string, PbsLatestBackup>();
  const errors: string[] = [];
  for (const store of stores) {
    const namespaces = await client
      .namespaces(store)
      .then((list) => list.map((item) => item.ns ?? ''))
      .catch(() => ['']);
    for (const ns of namespaces.length ? namespaces : ['']) {
      const where = ns ? `${store}/${ns}` : store;
      const snapshots = await client
        .snapshots(store, ns)
        .catch((error: unknown) => {
          errors.push(`${where}: ${errorText(error)}`);
          return [];
        });
      for (const snapshot of snapshots) {
        const key = `${snapshot['backup-type']}/${snapshot['backup-id']}`;
        const at = new Date(snapshot['backup-time'] * 1000);
        const known = latest.get(key);
        if (known && known.at >= at) {
          known.backups += 1;
          continue;
        }
        latest.set(key, {
          type: snapshot['backup-type'],
          id: snapshot['backup-id'],
          store: where,
          at,
          ageHours:
            Math.round(((now.getTime() - at.getTime()) / 3_600_000) * 10) / 10,
          sizeGb:
            snapshot.size != null
              ? Math.round((snapshot.size / GIB) * 10) / 10
              : null,
          verified: snapshot.verification?.state ?? null,
          backups: (known?.backups ?? 0) + 1,
        });
      }
    }
  }
  return {
    items: [...latest.values()].sort((left, right) =>
      left.id.localeCompare(right.id, undefined, { numeric: true }),
    ),
    errors,
    stores: stores.length,
  };
}
