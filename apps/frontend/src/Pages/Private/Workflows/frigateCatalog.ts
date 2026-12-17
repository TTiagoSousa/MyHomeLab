export type Frigate_Group = 'server' | 'updates';

interface Frigate_Operation {
  op: string;
  group: Frigate_Group;
  write: boolean;
  outputs: string[];
}

export const FRIGATE_GROUPS: Frigate_Group[] = ['server', 'updates'];

export const FRIGATE_OPERATIONS: Frigate_Operation[] = [
  { op: 'status.get', group: 'server', write: false, outputs: ['version', 'cameras', 'stopped', 'detectors', 'uptimeSeconds'] },
  { op: 'updates.list', group: 'updates', write: false, outputs: ['count', 'pending', 'installed', 'latest', 'updates', 'text'] },
  { op: 'updates.open', group: 'updates', write: true, outputs: ['opened', 'tasks', 'updates'] },
];

export const frigateOperation = (op: unknown) => FRIGATE_OPERATIONS.find((item) => item.op === op) ?? FRIGATE_OPERATIONS[0];
