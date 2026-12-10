/**
 * As operações do nó "AdGuard": o estado e a versão, as listas (de bloqueio e de
 * permissão) e as atualizações. As "write" mudam alguma coisa (descarregar as listas,
 * abrir uma atualização) e não correm a sério num "Testar passo" simulado.
 */
export const ADGUARD_OPERATIONS = {
  'status.get': { label: 'Estado e versão', write: false },
  'filters.list': { label: 'Ver as listas', write: false },
  'blocklists.refresh': {
    label: 'Atualizar as listas de bloqueio',
    write: true,
  },
  'allowlists.refresh': {
    label: 'Atualizar as listas de permissão',
    write: true,
  },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;

export type AdguardOperation = keyof typeof ADGUARD_OPERATIONS;

export const adguardOperation = (operation: unknown) =>
  ADGUARD_OPERATIONS[operation as AdguardOperation] as
    (typeof ADGUARD_OPERATIONS)[AdguardOperation] | undefined;
