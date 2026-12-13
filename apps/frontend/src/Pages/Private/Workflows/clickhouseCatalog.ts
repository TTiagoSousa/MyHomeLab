export type Clickhouse_Group = 'server' | 'databases' | 'updates';

interface Clickhouse_Operation {
  op: string;
  group: Clickhouse_Group;
  write: boolean;
  outputs: string[];
}

export const CLICKHOUSE_GROUPS: Clickhouse_Group[] = ['server', 'databases', 'updates'];

export const CLICKHOUSE_OPERATIONS: Clickhouse_Operation[] = [
  { op: 'status.get', group: 'server', write: false, outputs: ['version', 'user', 'databases'] },
  { op: 'databases.list', group: 'databases', write: false, outputs: ['count', 'databases', 'names'] },
  { op: 'databases.ping', group: 'databases', write: false, outputs: ['total', 'downCount', 'down', 'ok', 'items', 'text'] },
  { op: 'updates.list', group: 'updates', write: false, outputs: ['count', 'pending', 'installed', 'latest', 'updates', 'text'] },
  { op: 'updates.open', group: 'updates', write: true, outputs: ['opened', 'tasks', 'updates'] },
];

export const clickhouseOperation = (op: unknown) => CLICKHOUSE_OPERATIONS.find((item) => item.op === op) ?? CLICKHOUSE_OPERATIONS[0];
