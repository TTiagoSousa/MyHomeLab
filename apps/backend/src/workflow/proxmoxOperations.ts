/**
 * As operações do nó "Proxmox": uma por rota da API do Proxmox que o MyHomeLab conhece
 * (os nós, os CTs e VMs, os snapshots, o storage, os discos e as atualizações do host).
 * As "write" mudam alguma coisa no Proxmox e não correm a sério num "Testar passo"
 * simulado.
 */
export const PROXMOX_OPERATIONS = {
  'nodes.list': { label: 'Ver os nós', write: false },
  'version.get': { label: 'Versão do Proxmox', write: false },
  'guests.list': { label: 'Ver os CTs e VMs', write: false },
  'guest.status': { label: 'Estado de um CT ou VM', write: false },
  'guest.config': { label: 'Configuração de um CT ou VM', write: false },
  'guest.manualStop': { label: 'Desligado manualmente?', write: false },
  'guest.start': { label: 'Ligar um CT ou VM', write: true },
  'guest.shutdown': { label: 'Desligar um CT ou VM', write: true },
  'guest.stop': { label: 'Forçar a paragem de um CT ou VM', write: true },
  'guest.reboot': { label: 'Reiniciar um CT ou VM', write: true },
  'snapshots.list': { label: 'Ver os snapshots', write: false },
  'snapshot.create': { label: 'Fazer um snapshot', write: true },
  'snapshot.delete': { label: 'Apagar um snapshot', write: true },
  'guest.backup': { label: 'Fazer um backup (vzdump)', write: true },
  'storage.list': { label: 'Ver o storage', write: false },
  'tasks.list': { label: 'Tarefas a correr', write: false },
  'disks.list': { label: 'Ler discos', write: false },
  'disk.grow': { label: 'Aumentar disco', write: true },
  'physicalDisks.list': { label: 'Discos físicos', write: false },
  'disks.check': { label: 'Saúde dos discos', write: false },
  'zfs.list': { label: 'Pools ZFS', write: false },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;

export type ProxmoxOperation = keyof typeof PROXMOX_OPERATIONS;

export const proxmoxOperation = (operation: unknown) =>
  PROXMOX_OPERATIONS[operation as ProxmoxOperation] as
    (typeof PROXMOX_OPERATIONS)[ProxmoxOperation] | undefined;
