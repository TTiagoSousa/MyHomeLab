export type Immich_Group = 'server' | 'updates';

interface Immich_Operation {
  op: string;
  group: Immich_Group;
  write: boolean;
  outputs: string[];
}

export const IMMICH_GROUPS: Immich_Group[] = ['server', 'updates'];

export const IMMICH_OPERATIONS: Immich_Operation[] = [
  { op: 'status.get', group: 'server', write: false, outputs: ['version', 'user', 'admin', 'photos', 'videos'] },
  { op: 'updates.list', group: 'updates', write: false, outputs: ['count', 'pending', 'installed', 'latest', 'updates', 'text'] },
  { op: 'updates.open', group: 'updates', write: true, outputs: ['opened', 'tasks', 'updates'] },
];

export const immichOperation = (op: unknown) => IMMICH_OPERATIONS.find((item) => item.op === op) ?? IMMICH_OPERATIONS[0];
