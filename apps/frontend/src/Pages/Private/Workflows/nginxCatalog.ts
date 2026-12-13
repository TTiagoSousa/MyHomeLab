export type Nginx_Group = 'server' | 'updates';

interface Nginx_Operation {
  op: string;
  group: Nginx_Group;
  write: boolean;
  outputs: string[];
}

export const NGINX_GROUPS: Nginx_Group[] = ['server', 'updates'];

export const NGINX_OPERATIONS: Nginx_Operation[] = [
  { op: 'status.get', group: 'server', write: false, outputs: ['version', 'user', 'admin', 'proxyHosts', 'certificates', 'expiringCertificates', 'expiring'] },
  { op: 'updates.list', group: 'updates', write: false, outputs: ['count', 'pending', 'installed', 'latest', 'updates', 'text'] },
  { op: 'updates.open', group: 'updates', write: true, outputs: ['opened', 'tasks', 'updates'] },
];

export const nginxOperation = (op: unknown) => NGINX_OPERATIONS.find((item) => item.op === op) ?? NGINX_OPERATIONS[0];
