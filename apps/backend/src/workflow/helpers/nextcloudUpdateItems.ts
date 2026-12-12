import { NextcloudAppUpdate } from 'src/nextcloud/nextcloud.client';
import { cleanVersion, compareVersions } from 'src/integrations/releases';

/** Uma atualização do Nextcloud vista pelo nó: o servidor ou uma das apps, cada uma à parte. */
export interface NextcloudUpdateItem {
  group: 'server' | 'apps';
  /** null no servidor; o id da app nas apps. */
  id: string | null;
  title: string;
  installed: string;
  latest: string;
}

/**
 * A lista das atualizações por instalar: o Nextcloud (se a versão mais recente for mais
 * nova do que a instalada) e cada app com versão nova na App Store, numa entrada própria.
 */
export function nextcloudUpdateItems(
  server: { installed: string; latest: string | null } | null,
  apps: NextcloudAppUpdate[],
): NextcloudUpdateItem[] {
  const items: NextcloudUpdateItem[] = [];
  if (server?.latest && compareVersions(server.latest, server.installed) > 0) {
    items.push({
      group: 'server',
      id: null,
      title: 'Nextcloud',
      installed: cleanVersion(server.installed),
      latest: cleanVersion(server.latest),
    });
  }
  for (const app of apps) {
    items.push({
      group: 'apps',
      id: app.id,
      title: app.name,
      installed: app.installed,
      latest: app.latest,
    });
  }
  return items;
}
