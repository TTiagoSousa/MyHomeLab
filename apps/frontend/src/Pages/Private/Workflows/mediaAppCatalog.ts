import { MEDIA_APPS, MEDIA_APP_KINDS, type Media_App_Kind } from '../Apps/mediaApps';

interface Media_App_Operation {
  op: string;
  write: boolean;
  outputs: string[];
}

export const MEDIA_APP_OPERATIONS: Media_App_Operation[] = [
  { op: 'status.get', write: false, outputs: ['app', 'version', 'loggedIn', 'items', 'missing', 'queue', 'issues', 'errors', 'details', 'transfer'] },
  { op: 'health.list', write: false, outputs: ['count', 'errors', 'warnings', 'issues', 'text'] },
  { op: 'queue.list', write: false, outputs: ['count', 'failed', 'items', 'text'] },
  { op: 'updates.list', write: false, outputs: ['count', 'pending', 'installed', 'latest', 'updates', 'text'] },
  { op: 'updates.open', write: true, outputs: ['opened', 'tasks', 'updates'] },
];

export const mediaAppOperation = (op: unknown) => MEDIA_APP_OPERATIONS.find((item) => item.op === op) ?? MEDIA_APP_OPERATIONS[0];

export const mediaAppKind = (value: unknown): Media_App_Kind => (MEDIA_APP_KINDS.includes(value as Media_App_Kind) ? (value as Media_App_Kind) : 'RADARR');

export const mediaAppName = (value: unknown) => MEDIA_APPS[mediaAppKind(value)].name;
