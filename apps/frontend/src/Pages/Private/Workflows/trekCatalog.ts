export type Trek_Field = 'tool' | 'arguments';

export type Trek_Group = 'server' | 'trips' | 'backups' | 'updates';

interface Trek_Operation {
  op: string;
  group: Trek_Group;
  write: boolean;
  fields: Trek_Field[];
  outputs: string[];
}

export const TREK_GROUPS: Trek_Group[] = ['server', 'trips', 'backups', 'updates'];

export const TREK_OPERATIONS: Trek_Operation[] = [
  { op: 'health.get', group: 'server', write: false, fields: [], outputs: ['version', 'registrationOpen', 'timezone', 'mcp'] },
  { op: 'trips.list', group: 'trips', write: false, fields: [], outputs: ['text'] },
  { op: 'tool.read', group: 'trips', write: false, fields: ['tool', 'arguments'], outputs: ['tool', 'text'] },
  { op: 'backups.list', group: 'backups', write: false, fields: [], outputs: ['count', 'last', 'backups', 'text'] },
  { op: 'backup.create', group: 'backups', write: true, fields: [], outputs: ['file', 'sizeMb', 'createdAt'] },
  { op: 'updates.list', group: 'updates', write: false, fields: [], outputs: ['count', 'pending', 'installed', 'latest', 'updates', 'text'] },
  { op: 'updates.open', group: 'updates', write: true, fields: [], outputs: ['opened', 'tasks', 'updates'] },
];

export const trekOperation = (op: unknown) => TREK_OPERATIONS.find((item) => item.op === op) ?? TREK_OPERATIONS[0];
