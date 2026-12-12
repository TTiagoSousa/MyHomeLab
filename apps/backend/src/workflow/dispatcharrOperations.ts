/**
 * As operações do nó "Dispatcharr": o estado e a versão e as atualizações. As "write" mudam
 * alguma coisa (abrir uma atualização) e não correm a sério num "Testar passo" simulado.
 * Instalar é do fluxo das atualizações (docker compose na máquina do Dispatcharr, com
 * snapshot), não deste nó.
 */
export const DISPATCHARR_OPERATIONS = {
  'status.get': { label: 'Estado e versão', write: false },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;

export type DispatcharrOperation = keyof typeof DISPATCHARR_OPERATIONS;

export const dispatcharrOperation = (operation: unknown) =>
  DISPATCHARR_OPERATIONS[operation as DispatcharrOperation] as
    (typeof DISPATCHARR_OPERATIONS)[DispatcharrOperation] | undefined;
