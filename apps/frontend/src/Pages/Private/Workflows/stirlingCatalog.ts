export type Stirling_Group = 'server' | 'updates';

interface Stirling_Operation {
  op: string;
  group: Stirling_Group;
  write: boolean;
  outputs: string[];
}

export const STIRLING_GROUPS: Stirling_Group[] = ['server', 'updates'];

export const STIRLING_OPERATIONS: Stirling_Operation[] = [
  { op: 'status.get', group: 'server', write: false, outputs: ['version', 'status'] },
  { op: 'updates.list', group: 'updates', write: false, outputs: ['count', 'pending', 'installed', 'latest', 'updates', 'text'] },
  { op: 'updates.open', group: 'updates', write: true, outputs: ['opened', 'tasks', 'updates'] },
];

export const stirlingOperation = (op: unknown) => STIRLING_OPERATIONS.find((item) => item.op === op) ?? STIRLING_OPERATIONS[0];
