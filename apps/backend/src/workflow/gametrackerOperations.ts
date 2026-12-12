/**
 * As operações do nó "GamesTracker": o estado e a versão e as atualizações. As "write" mudam
 * alguma coisa (abrir uma atualização) e não correm a sério num "Testar passo" simulado.
 * Instalar é do fluxo das atualizações (na máquina do GamesTracker, com snapshot), não
 * deste nó.
 */
export const GAMETRACKER_OPERATIONS = {
  'status.get': { label: 'Estado e versão', write: false },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;

export type GameTrackerOperation = keyof typeof GAMETRACKER_OPERATIONS;

export const gameTrackerOperation = (operation: unknown) =>
  GAMETRACKER_OPERATIONS[operation as GameTrackerOperation] as
    (typeof GAMETRACKER_OPERATIONS)[GameTrackerOperation] | undefined;
