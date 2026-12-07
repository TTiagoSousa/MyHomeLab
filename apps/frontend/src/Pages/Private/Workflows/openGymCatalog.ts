export type OpenGym_Field = 'days' | 'search' | 'bodyPart' | 'max' | 'name' | 'emoji' | 'exercises' | 'weekDays' | 'routine' | 'optionalRoutine';

export type OpenGym_Group = 'server' | 'routines' | 'workouts' | 'updates';

interface OpenGym_Operation {
  op: string;
  group: OpenGym_Group;
  write: boolean;
  fields: OpenGym_Field[];
  outputs: string[];
}

export const OPENGYM_GROUPS: OpenGym_Group[] = ['server', 'routines', 'workouts', 'updates'];

export const OPENGYM_OPERATIONS: OpenGym_Operation[] = [
  { op: 'health.get', group: 'server', write: false, fields: [], outputs: ['ok', 'users', 'writable'] },
  { op: 'profile.get', group: 'server', write: false, fields: [], outputs: ['name', 'isAdmin', 'unit', 'routines', 'workouts', 'lastWorkout', 'version'] },
  { op: 'routines.list', group: 'routines', write: false, fields: [], outputs: ['count', 'routines', 'text'] },
  { op: 'week.get', group: 'routines', write: false, fields: [], outputs: ['days', 'today', 'text'] },
  { op: 'exercises.search', group: 'routines', write: false, fields: ['search', 'bodyPart', 'max'], outputs: ['count', 'exercises', 'text'] },
  { op: 'routine.create', group: 'routines', write: true, fields: ['name', 'emoji', 'exercises', 'weekDays'], outputs: ['message'] },
  { op: 'routine.delete', group: 'routines', write: true, fields: ['routine'], outputs: ['message'] },
  { op: 'week.schedule', group: 'routines', write: true, fields: ['weekDays', 'optionalRoutine'], outputs: ['message'] },
  { op: 'workouts.list', group: 'workouts', write: false, fields: ['days'], outputs: ['count', 'last', 'workouts', 'text'] },
  { op: 'updates.list', group: 'updates', write: false, fields: [], outputs: ['count', 'pending', 'installed', 'latest', 'updates', 'text'] },
  { op: 'updates.open', group: 'updates', write: true, fields: [], outputs: ['opened', 'tasks', 'updates'] },
];

export const openGymOperation = (op: unknown) => OPENGYM_OPERATIONS.find((item) => item.op === op) ?? OPENGYM_OPERATIONS[1];

export const OPENGYM_REQUIRED: Partial<Record<OpenGym_Field, string>> = {
  name: 'name',
  exercises: 'exercises',
  routine: 'routine',
};
