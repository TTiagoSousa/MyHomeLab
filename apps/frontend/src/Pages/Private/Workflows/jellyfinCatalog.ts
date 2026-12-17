export type Jellyfin_Group = 'server' | 'updates';

interface Jellyfin_Operation {
  op: string;
  group: Jellyfin_Group;
  write: boolean;
  outputs: string[];
}

export const JELLYFIN_GROUPS: Jellyfin_Group[] = ['server', 'updates'];

export const JELLYFIN_OPERATIONS: Jellyfin_Operation[] = [
  { op: 'status.get', group: 'server', write: false, outputs: ['version', 'server', 'playing', 'pendingRestart'] },
  { op: 'updates.list', group: 'updates', write: false, outputs: ['count', 'pending', 'installed', 'latest', 'updates', 'text'] },
  { op: 'updates.open', group: 'updates', write: true, outputs: ['opened', 'tasks', 'updates'] },
];

export const jellyfinOperation = (op: unknown) => JELLYFIN_OPERATIONS.find((item) => item.op === op) ?? JELLYFIN_OPERATIONS[0];
