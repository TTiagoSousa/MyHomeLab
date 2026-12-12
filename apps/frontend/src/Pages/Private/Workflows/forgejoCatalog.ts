export type Forgejo_Group = 'server' | 'updates';

interface Forgejo_Operation {
  op: string;
  group: Forgejo_Group;
  write: boolean;
  outputs: string[];
}

export const FORGEJO_GROUPS: Forgejo_Group[] = ['server', 'updates'];

export const FORGEJO_OPERATIONS: Forgejo_Operation[] = [
  { op: 'status.get', group: 'server', write: false, outputs: ['version', 'user', 'admin'] },
  { op: 'updates.list', group: 'updates', write: false, outputs: ['count', 'pending', 'installed', 'latest', 'updates', 'text'] },
  { op: 'updates.open', group: 'updates', write: true, outputs: ['opened', 'tasks', 'updates'] },
];

export const forgejoOperation = (op: unknown) => FORGEJO_OPERATIONS.find((item) => item.op === op) ?? FORGEJO_OPERATIONS[0];
