/**
 * As operações do nó "Filmes e séries" (Radarr, Sonarr, Prowlarr, Bazarr e qBittorrent): o
 * estado e o login, os avisos de saúde, a fila e as atualizações. As "write" mudam alguma
 * coisa (abrir uma atualização) e não correm a sério num "Testar passo" simulado. Instalar é
 * do fluxo das atualizações (na máquina da app, com snapshot), não deste nó.
 */
export const MEDIA_APP_OPERATIONS = {
  'status.get': { label: 'Estado, versão e login', write: false },
  'health.list': { label: 'Avisos de saúde', write: false },
  'queue.list': { label: 'Ver a fila', write: false },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;

export type MediaAppOperation = keyof typeof MEDIA_APP_OPERATIONS;

export const mediaAppOperation = (operation: unknown) =>
  MEDIA_APP_OPERATIONS[operation as MediaAppOperation] as
    (typeof MEDIA_APP_OPERATIONS)[MediaAppOperation] | undefined;
