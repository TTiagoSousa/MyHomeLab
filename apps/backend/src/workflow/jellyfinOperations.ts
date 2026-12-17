/**
 * As operações do nó "Jellyfin": o estado e a versão e as atualizações. As "write" mudam
 * alguma coisa (abrir uma atualização) e não correm a sério num "Testar passo" simulado.
 * Instalar é do fluxo das atualizações (na máquina do Jellyfin, com snapshot), não
 * deste nó.
 */
export const JELLYFIN_OPERATIONS = {
  'status.get': { label: 'Estado e versão', write: false },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;

export type JellyfinOperation = keyof typeof JELLYFIN_OPERATIONS;

export const jellyfinOperation = (operation: unknown) =>
  JELLYFIN_OPERATIONS[operation as JellyfinOperation] as
    (typeof JELLYFIN_OPERATIONS)[JellyfinOperation] | undefined;
