/**
 * As operações do nó "PBS" (Proxmox Backup Server): o estado e a versão, os datastores e as
 * atualizações. As "write" mudam alguma coisa (abrir uma atualização) e não correm a sério num
 * "Testar passo" simulado. Instalar é do fluxo das atualizações, não deste nó.
 */
export const PBS_OPERATIONS = {
  'status.get': { label: 'Estado e versão', write: false },
  'datastores.list': { label: 'Espaço dos datastores', write: false },
  'backups.check': { label: 'Backup recente?', write: false },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;

export type PbsOperation = keyof typeof PBS_OPERATIONS;

export const pbsOperation = (operation: unknown) =>
  PBS_OPERATIONS[operation as PbsOperation] as
    (typeof PBS_OPERATIONS)[PbsOperation] | undefined;
