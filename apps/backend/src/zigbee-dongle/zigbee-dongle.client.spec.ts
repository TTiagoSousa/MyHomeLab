import {
  normalizeZigbeeDongleUrl,
  parseZigbeeDongleFrame,
  readZigbeeDongle,
  zigbeeDongleDigest,
  ZigbeeDongleError,
  ZigbeeDongleSocket,
  zigbeeDongleSocketUrl,
} from './zigbee-dongle.client';
import { zigbeeDongleStatus } from './zigbeeDongleStatus';

type Listener = (value?: any) => void;

/** Um WebSocket falso: guarda o que se manda e deixa o teste empurrar mensagens. */
class FakeSocket implements ZigbeeDongleSocket {
  sent: { method: string; seq: number; data: Record<string, unknown> }[] = [];
  closed = false;
  private listeners: Record<string, Listener[]> = {};
  /** O que o "dongle" responde a cada pedido. */
  constructor(
    private reply: (
      message: FakeSocket['sent'][number],
      socket: FakeSocket,
    ) => void = () => undefined,
  ) {}
  on(event: string, listener: Listener) {
    (this.listeners[event] ??= []).push(listener);
    return this;
  }
  send(text: string) {
    const message = JSON.parse(text) as FakeSocket['sent'][number];
    this.sent.push(message);
    this.reply(message, this);
  }
  close() {
    this.closed = true;
  }
  push(message: unknown, asBytes = false) {
    const text = JSON.stringify(message);
    for (const listener of this.listeners.message ?? [])
      listener(asBytes ? Buffer.from(text, 'utf8') : text);
  }
}

const INFO = {
  deviceName: 'Dongle-M',
  esp32: { currentVersion: '1.2.0' },
  bootTimestamp: 1_000,
  currentTime: 1_000 + 3 * 86_400 + 3600,
};
const MG24 = {
  mode: 'Zigbee NCP',
  baudrate: 460800,
  firmwareVersion: '8.0.2',
  sdkVersion: '2025.6.2',
  ieeeAddress: '00:11:22:FF:FE:33:44:55',
  serial: { connected: true },
  tcpSocket: { connected: true, connectionDuration: 7200 },
};
const NETWORK = {
  networkMode: 'ethernet',
  ethernet: { ip: '192.0.2.10', mac: '00:00:5E:00:53:01' },
};
const FIRMWARE = {
  esp32: { latestVersion: '1.3.0' },
  mg24: { latestVersion: '8.0.2' },
};

/** O dongle inteiro: pede password, aceita "secret" e empurra tudo depois de entrar. */
const dongle = (password = 'secret') =>
  new FakeSocket((message, socket) => {
    if (message.method === 'Sys.SetLoginState') {
      const ok =
        message.data.response ===
        zigbeeDongleDigest({
          username: 'admin',
          realm: 'dongle',
          password,
          nonce: 'abc123',
          cnonce: String(message.data.cnonce),
          qop: 'auth',
        });
      socket.push({
        method: message.method,
        seq: message.seq,
        error: ok ? 0 : 1,
      });
      if (!ok) return;
      socket.push({ method: 'Device.InfoNotify', data: INFO }, true);
      socket.push({ method: 'Network.InfoNotify', data: NETWORK });
      socket.push({ method: 'Device.FirmwareInfoNotify', data: FIRMWARE });
      socket.push({ method: 'Device.Mg24InfoNotify', data: MG24 });
    }
    if (message.method === 'Device.GetMg24Info') {
      socket.push({ seq: message.seq, error: 0, data: MG24 });
    }
    if (message.method === 'Device.GetNotificationHistory') {
      socket.push({
        seq: message.seq,
        error: 0,
        data: [
          { message: 'Zigbee2MQTT ligado', timestamp: 1_700_000_000 },
          { message: 'Zigbee2MQTT desligado', timestamp: 1_699_999_000 },
        ],
      });
    }
  });

const AUTH = {
  method: 'Sys.AuthRequiredNotify',
  data: {
    passwordRequired: true,
    realm: 'dongle',
    nonce: 'abc123',
    qop: 'auth',
    algorithm: 'SHA-256',
  },
};

const timing = { totalMs: 500, collectMs: 200 };

describe('cliente do SONOFF Dongle', () => {
  it('calcula o digest SHA-256 do login como o painel', () => {
    expect(
      zigbeeDongleDigest({
        username: 'admin',
        realm: 'dongle',
        password: 'secret',
        nonce: 'abc123',
        cnonce: 'XyZ12345',
        qop: 'auth',
      }),
    ).toBe('857177f3c75821ce662c7fd4cb6c548a4a3458053ca11b57fc2cdaed72cd7a3d');
  });

  it('arruma o endereço e o do WebSocket', () => {
    expect(normalizeZigbeeDongleUrl(' 192.0.2.10/ ')).toBe('http://192.0.2.10');
    expect(zigbeeDongleSocketUrl('http://192.0.2.10/x')).toBe(
      'ws://192.0.2.10/api/ws',
    );
    expect(zigbeeDongleSocketUrl('https://dongle.example')).toBe(
      'wss://dongle.example/api/ws',
    );
  });

  it('lê frames em texto e em bytes, e ignora lixo', () => {
    expect(parseZigbeeDongleFrame('{"method":"A"}')).toEqual({ method: 'A' });
    expect(parseZigbeeDongleFrame(Buffer.from('{"seq":1}'))).toEqual({
      seq: 1,
    });
    expect(
      parseZigbeeDongleFrame(new TextEncoder().encode('{"seq":2}').buffer),
    ).toEqual({ seq: 2 });
    expect(parseZigbeeDongleFrame('não é json')).toBeNull();
  });

  it('entra com a password, junta as notificações, só lê e fecha', async () => {
    const socket = dongle();
    const read = readZigbeeDongle(
      { baseUrl: 'http://192.0.2.10', password: 'secret' },
      () => socket,
      timing,
    );
    socket.push(AUTH);
    const raw = await read;
    expect(socket.closed).toBe(true);
    expect(socket.sent.map((message) => message.method)).toEqual([
      'Sys.SetLoginState',
      'Device.GetMg24Info',
      'Device.GetNotificationHistory',
    ]);
    expect(socket.sent[0].data).toMatchObject({
      username: 'admin',
      realm: 'dongle',
      nonce: 'abc123',
      qop: 'auth',
      algorithm: 'SHA-256',
    });
    expect(String(socket.sent[0].data.cnonce)).toMatch(/^[A-Za-z0-9]{8}$/);

    const status = zigbeeDongleStatus(raw);
    expect(status).toMatchObject({
      name: 'Dongle-M',
      model: 'Dongle-M',
      esp32Version: '1.2.0',
      esp32Latest: '1.3.0',
      mg24Mode: 'Zigbee NCP',
      mg24Firmware: '8.0.2',
      mg24Latest: '8.0.2',
      mg24Sdk: '2025.6.2',
      baudrate: 460800,
      ieee: '00:11:22:FF:FE:33:44:55',
      serialConnected: true,
      haConnected: true,
      connectedFor: 7200,
      uptime: 3 * 86_400 + 3600,
      ip: '192.0.2.10',
      mac: '00:00:5E:00:53:01',
      network: 'ethernet',
    });
    expect(status.notifications.map((item) => item.text)).toEqual([
      'Zigbee2MQTT desligado',
      'Zigbee2MQTT ligado',
    ]);
    expect(status.notifications[1].at).toBe(
      new Date(1_700_000_000 * 1000).toISOString(),
    );
  });

  it('password errada dá erro e fecha', async () => {
    const socket = dongle('outra');
    const read = readZigbeeDongle(
      { baseUrl: 'http://192.0.2.10', password: 'secret' },
      () => socket,
      timing,
    );
    socket.push(AUTH);
    await expect(read).rejects.toThrow('Password do dongle errada');
    expect(socket.closed).toBe(true);
  });

  it('sem password, quando o dongle a pede, diz que a pede', async () => {
    const socket = dongle();
    const read = readZigbeeDongle(
      { baseUrl: 'http://192.0.2.10' },
      () => socket,
      timing,
    );
    socket.push(AUTH);
    const error = (await read.catch(
      (failure: unknown) => failure,
    )) as ZigbeeDongleError;
    expect(error).toBeInstanceOf(ZigbeeDongleError);
    expect(error.passwordRequired).toBe(true);
    expect(socket.sent).toEqual([]);
  });

  it('sem password pedida, lê logo', async () => {
    const socket = dongle();
    const read = readZigbeeDongle(
      { baseUrl: 'http://192.0.2.10' },
      () => socket,
      timing,
    );
    socket.push({
      method: 'Sys.AuthRequiredNotify',
      data: { passwordRequired: false },
    });
    socket.push({
      method: 'Device.Mg24InfoNotify',
      data: { tcpSocket: { connected: false } },
    });
    const raw = await read;
    expect(socket.sent[0].method).toBe('Device.GetMg24Info');
    expect(zigbeeDongleStatus(raw).haConnected).toBe(true);
  });

  it('o máximo de ligações e a password por definir são erros claros', async () => {
    for (const [data, text] of [
      [{ connectionLimitReached: true }, 'máximo de ligações'],
      [{ passwordInitRequired: true }, 'ainda não tem password'],
    ] as const) {
      const socket = new FakeSocket();
      const read = readZigbeeDongle(
        { baseUrl: 'http://192.0.2.10', password: 'x' },
        () => socket,
        timing,
      );
      socket.push({ method: 'Sys.AuthRequiredNotify', data });
      await expect(read).rejects.toThrow(text);
      expect(socket.closed).toBe(true);
    }
  });

  it('sem resposta, desiste a tempo e fecha', async () => {
    const socket = new FakeSocket();
    const read = readZigbeeDongle(
      { baseUrl: 'http://192.0.2.10', password: 'x' },
      () => socket,
      { totalMs: 50, collectMs: 20 },
    );
    await expect(read).rejects.toThrow('não respondeu a tempo');
    expect(socket.closed).toBe(true);
  });

  it('campos que faltam ficam a null', () => {
    const status = zigbeeDongleStatus({
      auth: null,
      notifications: {},
      replies: {},
    });
    expect(status).toMatchObject({
      name: null,
      model: 'Dongle-M',
      haConnected: null,
      uptime: null,
      ip: null,
      notifications: [],
    });
  });
});
