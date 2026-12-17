/**
 * As operações do nó "Frigate": o estado e a versão e as atualizações. As "write" mudam
 * alguma coisa (abrir uma atualização) e não correm a sério num "Testar passo" simulado.
 * Instalar é do fluxo das atualizações (a imagem do contentor na máquina do Frigate, com
 * snapshot), não deste nó.
 */
export const FRIGATE_OPERATIONS = {
  'status.get': { label: 'Estado e versão', write: false },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;

export type FrigateOperation = keyof typeof FRIGATE_OPERATIONS;

export const frigateOperation = (operation: unknown) =>
  FRIGATE_OPERATIONS[operation as FrigateOperation] as
    (typeof FRIGATE_OPERATIONS)[FrigateOperation] | undefined;
