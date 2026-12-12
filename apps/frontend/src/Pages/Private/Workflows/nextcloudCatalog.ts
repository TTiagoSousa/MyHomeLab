export type Nextcloud_Group = 'server' | 'apps' | 'updates';

interface Nextcloud_Operation {
  op: string;
  group: Nextcloud_Group;
  write: boolean;
  groups: boolean;
  outputs: string[];
}

export const NEXTCLOUD_GROUPS: Nextcloud_Group[] = ['server', 'apps', 'updates'];

export const NEXTCLOUD_UPDATE_GROUPS = ['server', 'apps'] as const;

export const NEXTCLOUD_OPERATIONS: Nextcloud_Operation[] = [
  { op: 'status.get', group: 'server', write: false, groups: false, outputs: ['version', 'maintenance', 'needsDbUpgrade', 'user', 'admin'] },
  { op: 'apps.list', group: 'apps', write: false, groups: false, outputs: ['count', 'withUpdates', 'apps', 'text'] },
  { op: 'updates.list', group: 'updates', write: false, groups: true, outputs: ['count', 'pending', 'installed', 'latest', 'updates', 'note', 'text'] },
  { op: 'updates.open', group: 'updates', write: true, groups: true, outputs: ['opened', 'tasks', 'updates'] },
];

export const nextcloudOperation = (op: unknown) => NEXTCLOUD_OPERATIONS.find((item) => item.op === op) ?? NEXTCLOUD_OPERATIONS[0];
