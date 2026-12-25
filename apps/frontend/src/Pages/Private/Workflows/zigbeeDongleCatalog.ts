export type Zigbee_Dongle_Group = 'device' | 'updates';

interface Zigbee_Dongle_Operation {
  op: string;
  group: Zigbee_Dongle_Group;
  write: boolean;
  outputs: string[];
}

export const ZIGBEE_DONGLE_GROUPS: Zigbee_Dongle_Group[] = ['device', 'updates'];

export const ZIGBEE_DONGLE_OPERATIONS: Zigbee_Dongle_Operation[] = [
  {
    op: 'status.get',
    group: 'device',
    write: false,
    outputs: ['name', 'online', 'loggedIn', 'error', 'haConnected', 'haDown', 'connectedFor', 'mode', 'esp32Version', 'esp32Latest', 'mg24Firmware', 'mg24Latest', 'esp32UpdateAvailable', 'mg24UpdateAvailable', 'updateAvailable', 'ieee', 'ip', 'mac', 'uptime', 'lastNotifications', 'lastNotification'],
  },
  { op: 'updates.list', group: 'updates', write: false, outputs: ['count', 'pending', 'updates', 'text'] },
];

export const zigbeeDongleOperation = (op: unknown) => ZIGBEE_DONGLE_OPERATIONS.find((item) => item.op === op) ?? ZIGBEE_DONGLE_OPERATIONS[0];
