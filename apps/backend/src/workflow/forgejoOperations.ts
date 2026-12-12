/**
 * As operações do nó "Forgejo": o estado e a versão e as atualizações. As "write" mudam
 * alguma coisa (abrir uma atualização) e não correm a sério num "Testar passo" simulado.
 * Instalar é do fluxo das atualizações (na máquina do Forgejo, com snapshot), não deste nó.
 */
export const FORGEJO_OPERATIONS = {
  'status.get': { label: 'Estado e versão', write: false },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;

export type ForgejoOperation = keyof typeof FORGEJO_OPERATIONS;

export const forgejoOperation = (operation: unknown) =>
  FORGEJO_OPERATIONS[operation as ForgejoOperation] as
    (typeof FORGEJO_OPERATIONS)[ForgejoOperation] | undefined;
