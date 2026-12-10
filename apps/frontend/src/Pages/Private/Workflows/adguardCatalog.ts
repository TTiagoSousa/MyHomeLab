export type Adguard_Group = 'server' | 'lists' | 'updates';

interface Adguard_Operation {
  op: string;
  group: Adguard_Group;
  write: boolean;
  outputs: string[];
}

export const ADGUARD_GROUPS: Adguard_Group[] = ['server', 'lists', 'updates'];

export const ADGUARD_OPERATIONS: Adguard_Operation[] = [
  { op: 'status.get', group: 'server', write: false, outputs: ['version', 'running', 'protection'] },
  { op: 'filters.list', group: 'lists', write: false, outputs: ['filtering', 'blocklists', 'allowlists', 'text'] },
  { op: 'blocklists.refresh', group: 'lists', write: true, outputs: ['updated'] },
  { op: 'allowlists.refresh', group: 'lists', write: true, outputs: ['updated'] },
  { op: 'updates.list', group: 'updates', write: false, outputs: ['count', 'pending', 'installed', 'latest', 'updates', 'text'] },
  { op: 'updates.open', group: 'updates', write: true, outputs: ['opened', 'tasks', 'updates'] },
];

export const adguardOperation = (op: unknown) => ADGUARD_OPERATIONS.find((item) => item.op === op) ?? ADGUARD_OPERATIONS[0];
