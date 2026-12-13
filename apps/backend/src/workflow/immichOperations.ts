/**
 * As operações do nó "Immich": o estado e a versão e as atualizações. As "write" mudam
 * alguma coisa (abrir uma atualização) e não correm a sério num "Testar passo" simulado.
 * Instalar é do fluxo das atualizações (na máquina do Immich, com snapshot), não
 * deste nó.
 */
export const IMMICH_OPERATIONS = {
  'status.get': { label: 'Estado e versão', write: false },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;

export type ImmichOperation = keyof typeof IMMICH_OPERATIONS;

export const immichOperation = (operation: unknown) =>
  IMMICH_OPERATIONS[operation as ImmichOperation] as
    (typeof IMMICH_OPERATIONS)[ImmichOperation] | undefined;
