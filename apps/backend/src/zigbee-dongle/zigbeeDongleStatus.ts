import { ZigbeeDongleRaw } from './zigbee-dongle.client';

/**
 * O que se lê do dongle, arrumado. Os nomes dos campos do protocolo não estão documentados:
 * cada valor procura-se em vários sítios prováveis e, se não aparecer, fica null (o cru vai
 * à parte, em `raw`, para se acertar os nomes com o aparelho à frente).
 */
export interface ZigbeeDongleStatus {
  name: string | null;
  model: string;
  hostname: string | null;
  esp32Version: string | null;
  esp32Latest: string | null;
  mg24Mode: string | null;
  mg24Firmware: string | null;
  mg24Latest: string | null;
  mg24Sdk: string | null;
  baudrate: number | null;
  ieee: string | null;
  serialConnected: boolean | null;
  /** O Home Assistant / Zigbee2MQTT está ligado à porta Zigbee (o tcpSocket do MG24). */
  haConnected: boolean | null;
  /** Há quantos segundos está ligado. */
  connectedFor: number | null;
  /** Há quantos segundos o dongle arrancou. */
  uptime: number | null;
  ip: string | null;
  mac: string | null;
  network: string | null;
  notifications: { text: string; at: string | null }[];
}

type Bag = Record<string, unknown>;

const bag = (value: unknown): Bag =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Bag)
    : {};

/** O valor no caminho "a.b.c", ou undefined. */
const at = (source: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (value, key) =>
        value && typeof value === 'object' ? (value as Bag)[key] : undefined,
      source,
    );

const text = (source: unknown, ...paths: string[]): string | null => {
  for (const path of paths) {
    const value = at(source, path);
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value))
      return String(value);
  }
  return null;
};

const number = (source: unknown, ...paths: string[]): number | null => {
  for (const path of paths) {
    const value = at(source, path);
    const parsed =
      typeof value === 'number'
        ? value
        : typeof value === 'string' && value.trim()
          ? Number(value)
          : NaN;
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
};

const flag = (source: unknown, ...paths: string[]): boolean | null => {
  for (const path of paths) {
    const value = at(source, path);
    if (typeof value === 'boolean') return value;
    if (value === 1 || value === 0) return value === 1;
  }
  return null;
};

/** Um instante (segundos ou milissegundos desde 1970) em segundos. */
const seconds = (value: number | null) =>
  value === null ? null : value > 1e11 ? value / 1000 : value;

const isoOf = (value: unknown): string | null => {
  if (typeof value === 'string' && value.trim()) {
    const date = new Date(/^\d+$/.test(value) ? Number(value) : value);
    return Number.isNaN(date.getTime()) ? value : date.toISOString();
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return new Date((seconds(value) ?? 0) * 1000).toISOString();
  }
  return null;
};

/** O histórico das notificações: uma lista, ou uma lista dentro do objeto. */
function notificationsOf(value: unknown): ZigbeeDongleStatus['notifications'] {
  const list = Array.isArray(value)
    ? value
    : ((['list', 'items', 'history', 'notifications']
        .map((key) => bag(value)[key])
        .find(Array.isArray) as unknown[] | undefined) ?? []);
  return list
    .map((item) => {
      if (typeof item === 'string') return { text: item, at: null };
      const line = text(
        item,
        'message',
        'msg',
        'text',
        'title',
        'content',
        'event',
      );
      return line
        ? {
            text: line,
            at: isoOf(
              at(item, 'timestamp') ??
                at(item, 'time') ??
                at(item, 'date') ??
                at(item, 'ts'),
            ),
          }
        : null;
    })
    .filter((item): item is { text: string; at: string | null } => !!item)
    .slice(-10)
    .reverse();
}

export function zigbeeDongleStatus(raw: ZigbeeDongleRaw): ZigbeeDongleStatus {
  const info = raw.notifications['Device.InfoNotify'];
  const mg24 = {
    ...bag(raw.notifications['Device.Mg24InfoNotify']),
    ...bag(raw.replies['Device.GetMg24Info']),
  };
  const network = raw.notifications['Network.InfoNotify'];
  const firmware = raw.notifications['Device.FirmwareInfoNotify'];

  const boot = seconds(number(info, 'bootTimestamp', 'esp32.bootTimestamp'));
  const now = seconds(number(info, 'currentTime', 'esp32.currentTime'));
  const uptime =
    number(info, 'uptime', 'esp32.uptime') ??
    (boot !== null && now !== null && now >= boot
      ? Math.round(now - boot)
      : null);

  const networkMode = text(network, 'networkMode', 'mode', 'type');
  const wifiFirst = /wi-?fi|wlan|sta/i.test(networkMode ?? '');
  const ethernet = (field: string) => [
    `ethernet.${field}`,
    `eth.${field}`,
    `ethernet.ipv4.${field}`,
  ];
  const wifi = (field: string) => [
    `wifi.${field}`,
    `wlan.${field}`,
    `wifi.ipv4.${field}`,
  ];
  const ipPaths = ['ip', 'ipAddress', 'address'];
  const ordered = (field: string[]) =>
    wifiFirst
      ? [...field.flatMap(wifi), ...field.flatMap(ethernet)]
      : [...field.flatMap(ethernet), ...field.flatMap(wifi)];

  return {
    name: text(info, 'deviceName', 'name', 'esp32.deviceName'),
    model: 'Dongle-M',
    hostname:
      text(info, 'hostname', 'hostName', 'mdns') ??
      text(network, 'hostname', 'hostName'),
    esp32Version: text(
      info,
      'esp32.currentVersion',
      'esp32.version',
      'firmwareVersion',
      'version',
    ),
    esp32Latest: text(
      firmware,
      'esp32.latestVersion',
      'esp32.version',
      'esp32.newVersion',
      'esp32Version',
      'esp32',
    ),
    mg24Mode: text(mg24, 'mode', 'firmwareType', 'type', 'role'),
    mg24Firmware: text(
      mg24,
      'currentVersion',
      'firmwareVersion',
      'version',
      'firmware.version',
    ),
    mg24Latest: text(
      firmware,
      'mg24.latestVersion',
      'mg24.version',
      'mg24.newVersion',
      'mg24Version',
      'mg24',
    ),
    mg24Sdk: text(mg24, 'sdkVersion', 'sdk', 'stackVersion'),
    baudrate: number(mg24, 'baudrate', 'baudRate', 'serial.baudrate'),
    ieee: text(mg24, 'ieeeAddress', 'ieee', 'eui64', 'ieeeAddr'),
    serialConnected: flag(mg24, 'serial.connected', 'serialConnected'),
    haConnected: flag(mg24, 'tcpSocket.connected', 'tcpConnected'),
    connectedFor: number(
      mg24,
      'tcpSocket.connectionDuration',
      'tcpSocket.duration',
    ),
    uptime,
    ip: text(network, ...ordered(ipPaths), 'ip', 'ipAddress'),
    mac: text(network, ...ordered(['mac', 'macAddress']), 'mac'),
    network: networkMode,
    notifications: notificationsOf(
      raw.replies['Device.GetNotificationHistory'],
    ),
  };
}
