export type Netbird_Group = 'vpn';

interface Netbird_Operation {
  op: string;
  group: Netbird_Group;
  write: boolean;
  outputs: string[];
}

export const NETBIRD_GROUPS: Netbird_Group[] = ['vpn'];

export const NETBIRD_OPERATIONS: Netbird_Operation[] = [
  { op: 'status.get', group: 'vpn', write: false, outputs: ['name', 'peers', 'online', 'offline', 'offlinePeers', 'groups', 'policies', 'policiesEnabled', 'routes', 'networks', 'loginExpired', 'approvalRequired'] },
  { op: 'peers.list', group: 'vpn', write: false, outputs: ['count', 'peers', 'names', 'text'] },
  { op: 'peers.check', group: 'vpn', write: false, outputs: ['total', 'downCount', 'down', 'text'] },
];

export const netbirdOperation = (op: unknown) => NETBIRD_OPERATIONS.find((item) => item.op === op) ?? NETBIRD_OPERATIONS[0];
