/**
 * As operações do nó "Stirling-PDF": o estado e a versão e as atualizações. As "write"
 * mudam alguma coisa (abrir uma atualização) e não correm a sério num "Testar passo"
 * simulado. Instalar é do fluxo das atualizações, não deste nó; os PDF são do Jarvis.
 */
export const STIRLING_OPERATIONS = {
  'status.get': { label: 'Estado e versão', write: false },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;

export type StirlingOperation = keyof typeof STIRLING_OPERATIONS;

export const stirlingOperation = (operation: unknown) =>
  STIRLING_OPERATIONS[operation as StirlingOperation] as
    (typeof STIRLING_OPERATIONS)[StirlingOperation] | undefined;
