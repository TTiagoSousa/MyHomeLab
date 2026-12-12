export type GameTracker_Group = 'server' | 'updates';

interface GameTracker_Operation {
  op: string;
  group: GameTracker_Group;
  write: boolean;
  outputs: string[];
}

export const GAMETRACKER_GROUPS: GameTracker_Group[] = ['server', 'updates'];

export const GAMETRACKER_OPERATIONS: GameTracker_Operation[] = [
  { op: 'status.get', group: 'server', write: false, outputs: ['version', 'user', 'admin', 'games'] },
  { op: 'updates.list', group: 'updates', write: false, outputs: ['count', 'pending', 'installed', 'latest', 'updates', 'text'] },
  { op: 'updates.open', group: 'updates', write: true, outputs: ['opened', 'tasks', 'updates'] },
];

export const gameTrackerOperation = (op: unknown) => GAMETRACKER_OPERATIONS.find((item) => item.op === op) ?? GAMETRACKER_OPERATIONS[0];
