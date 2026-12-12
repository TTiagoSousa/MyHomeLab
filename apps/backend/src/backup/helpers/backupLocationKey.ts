import { joinPath } from './nextcloudFiles';

/**
 * Onde um backup grava, numa chave: o mesmo Nextcloud (conta ligada, ou endereço e
 * utilizador) ou o disco do servidor, e a pasta final. Dois backups com a mesma chave
 * partilhavam a pasta e a retenção de um apagava as cópias do outro.
 */
export function backupLocationKey(
  destination: {
    kind: string;
    accountId: string | null;
    url: string | null;
    username: string | null;
    folder: string;
  },
  jobFolder: string,
): string {
  const where =
    destination.kind === 'LOCAL'
      ? 'local'
      : (destination.accountId ??
        `${(destination.url ?? '').trim().replace(/\/+$/, '').toLowerCase()}|${(destination.username ?? '').trim().toLowerCase()}`);
  return `${destination.kind}|${where}|${joinPath(destination.folder, jobFolder).toLowerCase()}`;
}
