/**
 * As operações do nó "Coolify": o estado e a versão, os recursos e as atualizações. As "write" mudam
 * alguma coisa (abrir uma atualização) e não correm a sério num "Testar passo" simulado.
 * Instalar é do fluxo das atualizações (na máquina do Coolify, com snapshot), não
 * deste nó.
 */
export const COOLIFY_OPERATIONS = {
  'status.get': { label: 'Estado e versão', write: false },
  'resources.list': { label: 'Estado dos recursos', write: false },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;

export type CoolifyOperation = keyof typeof COOLIFY_OPERATIONS;

export const coolifyOperation = (operation: unknown) =>
  COOLIFY_OPERATIONS[operation as CoolifyOperation] as
    (typeof COOLIFY_OPERATIONS)[CoolifyOperation] | undefined;
