import { isWriteNode } from '../workflow.types';
import { NodeContext } from './nodeContext';
import { runZigbeeDongle } from './runZigbeeDongle';

const refresh = jest.fn();
jest.mock('src/connected-account/helpers/refreshZigbeeDongleAccount', () => ({
  refreshZigbeeDongleAccount: (...args: unknown[]) =>
    refresh(...args) as unknown,
}));

const DONGLE = {
  id: 'zb',
  provider: 'ZIGBEE_DONGLE',
  isActive: true,
  baseUrl: 'http://192.0.2.10',
  displayName: 'Dongle sala',
};

const context = (config: Record<string, unknown>, accounts = [DONGLE]) =>
  ({
    userId: 'u1',
    node: { id: 'estado', type: 'zigbeedongle', config },
    outputs: {},
    deps: { accounts: { findAllByUser: () => Promise.resolve(accounts) } },
  }) as unknown as NodeContext;

const details = {
  name: 'Dongle-M',
  esp32Version: '1.2.0',
  esp32Latest: '1.3.0',
  mg24Mode: 'Zigbee NCP',
  mg24Firmware: '8.0.2',
  mg24Latest: '8.0.2',
  haConnected: false,
  connectedFor: null,
  ieee: '00:11:22:FF:FE:33:44:55',
  ip: '192.0.2.10',
  mac: '00:00:5E:00:53:01',
  uptime: 3600,
  notifications: [{ text: 'Zigbee2MQTT desligado', at: null }],
};

describe('nó SONOFF Dongle', () => {
  beforeEach(() => refresh.mockReset());

  it('só lê: nenhuma operação é de escrita', () => {
    for (const operation of ['status.get', 'updates.list'])
      expect(isWriteNode({ type: 'zigbeedongle', config: { operation } })).toBe(
        false,
      );
  });

  it('status.get dá as fichas, com haDown quando responde sem Home Assistant', async () => {
    refresh.mockResolvedValue({
      online: true,
      loggedIn: true,
      error: null,
      dongle: details,
    });
    const result = await runZigbeeDongle(context({ operation: 'status.get' }));
    expect(result.output).toMatchObject({
      name: 'Dongle sala',
      online: true,
      haConnected: false,
      haDown: true,
      mode: 'Zigbee NCP',
      esp32UpdateAvailable: true,
      mg24UpdateAvailable: false,
      updateAvailable: true,
      lastNotification: 'Zigbee2MQTT desligado',
    });
  });

  it('desligado não falha: online false e haDown false', async () => {
    refresh.mockResolvedValue({
      online: false,
      loggedIn: false,
      error: 'O dongle não respondeu a tempo.',
      dongle: null,
    });
    const result = await runZigbeeDongle(context({}));
    expect(result.output).toMatchObject({
      online: false,
      haDown: false,
      haConnected: null,
    });
    expect(result.summary).toContain('não responde');
  });

  it('updates.list lista as versões novas do firmware', async () => {
    refresh.mockResolvedValue({
      online: true,
      loggedIn: true,
      dongle: details,
    });
    const result = await runZigbeeDongle(
      context({ operation: 'updates.list' }),
    );
    expect(result.output).toMatchObject({
      pending: 1,
      updates: [{ title: 'ESP32', installed: '1.2.0', latest: '1.3.0' }],
    });
  });

  it('com dois dongles e nenhum escolhido, pede para escolher', async () => {
    await expect(
      runZigbeeDongle(context({}, [DONGLE, { ...DONGLE, id: 'zb2' }])),
    ).rejects.toThrow('escolhe um no passo');
  });
});
