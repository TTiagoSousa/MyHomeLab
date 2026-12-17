import { createHomeAssistantClient } from 'src/home-assistant/home-assistant.client';
import { HA_OPERATIONS } from '../homeAssistantOperations';
import { isWriteNode } from '../workflow.types';
import { NodeContext } from './nodeContext';
import { runHomeAssistant } from './runHomeAssistant';

jest.mock('src/home-assistant/home-assistant.client', () => ({
  createHomeAssistantClient: jest.fn(),
}));

const client = {
  states: jest.fn(() =>
    Promise.resolve([
      {
        entity_id: 'light.sala',
        state: 'on',
        attributes: { friendly_name: 'Luz da sala' },
        last_changed: 't1',
      },
      {
        entity_id: 'light.quarto',
        state: 'off',
        attributes: {},
        last_changed: 't2',
      },
      {
        entity_id: 'sensor.temp',
        state: '21',
        attributes: { friendly_name: 'Temperatura' },
        last_changed: 't3',
      },
      {
        entity_id: 'update.mosquitto_update',
        state: 'on',
        attributes: {
          friendly_name: 'Mosquitto',
          installed_version: '6.4',
          latest_version: '6.5',
          supported_features: 25,
        },
        last_changed: 't4',
      },
    ]),
  ),
  registries: jest.fn(() =>
    Promise.resolve({
      entities: [{ entity_id: 'update.mosquitto_update', platform: 'hassio' }],
      areas: [{ area_id: 'sala', name: 'Sala' }],
      devices: [],
    }),
  ),
  callService: jest.fn(() => Promise.resolve([{ entity_id: 'light.sala' }])),
  backups: jest.fn(() =>
    Promise.resolve({
      backups: [
        {
          backup_id: 'a',
          name: 'Velho',
          date: '2026-12-01T03:00:00Z',
          agents: { 'hassio.local': { size: 10 * 1024 * 1024 } },
        },
        {
          backup_id: 'b',
          name: 'Novo',
          date: '2026-12-05T03:00:00Z',
          agents: { 'hassio.local': { size: 20 * 1024 * 1024 } },
        },
      ],
    }),
  ),
};

const accounts = [
  {
    id: 'ha-1',
    isActive: true,
    accessToken: 't',
    baseUrl: 'http://ha.example.com:8123',
  },
  {
    id: 'ha-2',
    isActive: true,
    accessToken: 't',
    baseUrl: 'http://ha2.example.com:8123',
  },
];

const connected = { runUpdatesCronJob: jest.fn(() => Promise.resolve(0)) };
const updateFlow = { openAvailable: jest.fn(() => Promise.resolve([])) };

const context = (config: Record<string, unknown>, list = accounts) =>
  ({
    userId: 'user-1',
    runId: 'run-1',
    workflow: { id: 'wf', name: 'Atualizar as apps do HA' },
    node: { id: 'ha', type: 'homeassistant', config },
    outputs: { antes: { luz: 'light.sala' } },
    triggerData: {},
    deps: {
      accounts: { findAllByUser: jest.fn(() => Promise.resolve(list)) },
      connected,
      updateFlow,
    },
  }) as unknown as NodeContext;

describe('nó Home Assistant', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (createHomeAssistantClient as jest.Mock).mockReturnValue(client);
  });

  it('com dois HA ligados pede que se escolha um; com um só usa esse', async () => {
    await expect(
      runHomeAssistant(context({ operation: 'states.list' })),
    ).rejects.toThrow('escolhe um');
    const result = await runHomeAssistant(
      context({ operation: 'states.list' }, [accounts[0]]),
    );
    expect(result.output).toMatchObject({ count: 4 });
    expect(createHomeAssistantClient).toHaveBeenCalledWith(
      'http://ha.example.com:8123',
      't',
    );
  });

  it('ler entidades filtra pelo domínio e pelo nome', async () => {
    const result = await runHomeAssistant(
      context({
        operation: 'states.list',
        accountId: 'ha-2',
        domain: 'light',
        search: 'sala',
      }),
    );
    expect(result.output).toMatchObject({
      count: 1,
      entities: [{ entityId: 'light.sala', name: 'Luz da sala', state: 'on' }],
    });
  });

  it('chamar um serviço junta a entidade (com {{…}}) aos dados', async () => {
    const result = await runHomeAssistant(
      context({
        operation: 'service.call',
        accountId: 'ha-1',
        service: 'light.turn_on',
        entityId: '{{antes.luz}}',
        data: '{"brightness": 120}',
      }),
    );
    expect(client.callService).toHaveBeenCalledWith(
      'light',
      'turn_on',
      { brightness: 120, entity_id: 'light.sala' },
      false,
    );
    expect(result.output).toMatchObject({ changed: 1 });
  });

  it('dados que não são um objeto JSON dão um erro claro', async () => {
    await expect(
      runHomeAssistant(
        context({
          operation: 'service.call',
          accountId: 'ha-1',
          service: 'light.turn_on',
          data: '[1]',
        }),
      ),
    ).rejects.toThrow('objeto JSON');
    await expect(
      runHomeAssistant(
        context({
          operation: 'service.call',
          accountId: 'ha-1',
          service: 'luz',
        }),
      ),
    ).rejects.toThrow('domínio.serviço');
  });

  it('ver atualizações dá as que têm versão nova, por grupo', async () => {
    const result = await runHomeAssistant(
      context({
        operation: 'updates.list',
        accountId: 'ha-1',
        groups: ['addons'],
      }),
    );
    expect(result.output).toMatchObject({
      pending: 1,
      updates: [
        { entityId: 'update.mosquitto_update', group: 'addons', latest: '6.5' },
      ],
    });
    const system = await runHomeAssistant(
      context({
        operation: 'updates.list',
        accountId: 'ha-1',
        groups: ['system'],
      }),
    );
    expect(system.output).toMatchObject({ pending: 0 });
  });

  it('abrir para estudo vê as versões e abre só as partes pedidas (sistema leva o Core)', async () => {
    await runHomeAssistant(
      context({
        operation: 'updates.open',
        accountId: 'ha-1',
        groups: ['system'],
      }),
    );
    expect(connected.runUpdatesCronJob).toHaveBeenCalledTimes(2);
    expect(updateFlow.openAvailable).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        accountIds: ['ha-1'],
        parts: ['app', 'system'],
      }),
      expect.any(String),
    );
  });

  it('os backups vêm do mais recente para o mais antigo', async () => {
    const result = await runHomeAssistant(
      context({ operation: 'backups.list', accountId: 'ha-1' }),
    );
    expect(result.output).toMatchObject({
      count: 2,
      latest: { backupId: 'b', sizeMb: 20 },
    });
  });

  it('uma operação que não existe falha; as que mudam o HA contam como escrita', async () => {
    await expect(
      runHomeAssistant(context({ operation: 'nada', accountId: 'ha-1' })),
    ).rejects.toThrow('não existe');
    const writes = Object.entries(HA_OPERATIONS)
      .filter(([operation]) =>
        isWriteNode({ type: 'homeassistant', config: { operation } }),
      )
      .map(([operation]) => operation);
    expect(writes).toEqual(
      Object.entries(HA_OPERATIONS)
        .filter(([, item]) => item.write)
        .map(([operation]) => operation),
    );
    expect(writes).toContain('backup.restore');
    expect(writes).not.toContain('states.list');
  });
});
