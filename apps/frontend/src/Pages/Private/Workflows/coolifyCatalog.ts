export type Coolify_Group = 'server' | 'updates';

interface Coolify_Operation {
  op: string;
  group: Coolify_Group;
  write: boolean;
  outputs: string[];
}

export const COOLIFY_GROUPS: Coolify_Group[] = ['server', 'updates'];

export const COOLIFY_OPERATIONS: Coolify_Operation[] = [
  { op: 'status.get', group: 'server', write: false, outputs: ['version', 'servers', 'resources', 'running', 'downCount', 'down'] },
  { op: 'resources.list', group: 'server', write: false, outputs: ['total', 'downCount', 'down', 'ok', 'items', 'text'] },
  { op: 'updates.list', group: 'updates', write: false, outputs: ['count', 'pending', 'installed', 'latest', 'updates', 'text'] },
  { op: 'updates.open', group: 'updates', write: true, outputs: ['opened', 'tasks', 'updates'] },
];

export const coolifyOperation = (op: unknown) => COOLIFY_OPERATIONS.find((item) => item.op === op) ?? COOLIFY_OPERATIONS[0];
