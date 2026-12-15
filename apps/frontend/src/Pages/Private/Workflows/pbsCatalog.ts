export type Pbs_Group = 'server' | 'backups' | 'updates';

interface Pbs_Operation {
  op: string;
  group: Pbs_Group;
  write: boolean;
  outputs: string[];
}

export const PBS_GROUPS: Pbs_Group[] = ['server', 'backups', 'updates'];

export const PBS_OPERATIONS: Pbs_Operation[] = [
  { op: 'status.get', group: 'server', write: false, outputs: ['version', 'uptime', 'datastores', 'fullCount', 'full'] },
  { op: 'datastores.list', group: 'server', write: false, outputs: ['total', 'fullCount', 'full', 'ok', 'items', 'text'] },
  { op: 'backups.check', group: 'backups', write: false, outputs: ['ok', 'vmid', 'at', 'ageHours', 'source', 'automatic', 'jobs', 'pbsDatastores', 'label', 'text'] },
  { op: 'updates.list', group: 'updates', write: false, outputs: ['count', 'pending', 'installed', 'latest', 'updates', 'text'] },
  { op: 'updates.open', group: 'updates', write: true, outputs: ['opened', 'tasks', 'updates'] },
];

export const pbsOperation = (op: unknown) => PBS_OPERATIONS.find((item) => item.op === op) ?? PBS_OPERATIONS[0];
