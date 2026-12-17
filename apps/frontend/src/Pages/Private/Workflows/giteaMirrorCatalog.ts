export type Gitea_Mirror_Group = 'server' | 'updates';

interface Gitea_Mirror_Operation {
  op: string;
  group: Gitea_Mirror_Group;
  write: boolean;
  outputs: string[];
}

export const GITEA_MIRROR_GROUPS: Gitea_Mirror_Group[] = ['server', 'updates'];

export const GITEA_MIRROR_OPERATIONS: Gitea_Mirror_Operation[] = [
  { op: 'status.get', group: 'server', write: false, outputs: ['version', 'status', 'database', 'repositories', 'failed'] },
  { op: 'updates.list', group: 'updates', write: false, outputs: ['count', 'pending', 'installed', 'latest', 'updates', 'text'] },
  { op: 'updates.open', group: 'updates', write: true, outputs: ['opened', 'tasks', 'updates'] },
];

export const giteaMirrorOperation = (op: unknown) => GITEA_MIRROR_OPERATIONS.find((item) => item.op === op) ?? GITEA_MIRROR_OPERATIONS[0];
