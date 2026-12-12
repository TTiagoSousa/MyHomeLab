export type Dispatcharr_Group = 'server' | 'updates';

interface Dispatcharr_Operation {
  op: string;
  group: Dispatcharr_Group;
  write: boolean;
  outputs: string[];
}

export const DISPATCHARR_GROUPS: Dispatcharr_Group[] = ['server', 'updates'];

export const DISPATCHARR_OPERATIONS: Dispatcharr_Operation[] = [
  { op: 'status.get', group: 'server', write: false, outputs: ['version', 'user', 'admin', 'channels'] },
  { op: 'updates.list', group: 'updates', write: false, outputs: ['count', 'pending', 'installed', 'latest', 'updates', 'text'] },
  { op: 'updates.open', group: 'updates', write: true, outputs: ['opened', 'tasks', 'updates'] },
];

export const dispatcharrOperation = (op: unknown) => DISPATCHARR_OPERATIONS.find((item) => item.op === op) ?? DISPATCHARR_OPERATIONS[0];
