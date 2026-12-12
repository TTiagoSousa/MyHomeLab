/**
 * As operações do nó "Nextcloud": o estado e a versão, as apps ligadas (com a versão
 * instalada e a da App Store) e as atualizações, do próprio Nextcloud e de cada app, à
 * parte. As "write" mudam alguma coisa (abrir uma atualização) e não correm a sério num
 * "Testar passo" simulado. Instalar é do fluxo das atualizações (occ na máquina, com
 * snapshot), não deste nó.
 */
export const NEXTCLOUD_OPERATIONS = {
  'status.get': { label: 'Estado e versão', write: false },
  'apps.list': { label: 'Ver as apps', write: false },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;

export type NextcloudOperation = keyof typeof NEXTCLOUD_OPERATIONS;

export const nextcloudOperation = (operation: unknown) =>
  NEXTCLOUD_OPERATIONS[operation as NextcloudOperation] as
    (typeof NEXTCLOUD_OPERATIONS)[NextcloudOperation] | undefined;

/** As partes das atualizações do Nextcloud: o próprio servidor e as apps dele. */
export const NEXTCLOUD_UPDATE_GROUPS = ['server', 'apps'] as const;

export type NextcloudUpdateGroup = (typeof NEXTCLOUD_UPDATE_GROUPS)[number];
