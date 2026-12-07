import { WORKFLOW_TEMPLATES } from '../workflow.templates';
import { isWriteNode } from '../workflow.types';
import { NodeContext } from './nodeContext';
import { runOpenGym } from './runOpenGym';

const today = new Date().toISOString().slice(0, 10);
const state = {
  unit: 'kg',
  routines: [
    { id: 'r1', name: 'Peito', ex: [{ id: 'e1', sets: 3, reps: 10 }] },
    { id: 'r2', name: 'Pernas', ex: [] },
  ],
  week: { '1': ['r1'], '4': 'r2' },
  workouts: [
    { id: 'w1', d: today, name: 'Peito', routineId: 'r1' },
    { id: 'w2', d: '2001-01-01', name: 'Antigo' },
  ],
};

jest.mock('src/opengym/opengym.client', () => ({
  OPENGYM_REPOSITORY: 'dono/openGym',
  createOpenGymClient: () => ({
    me: () => Promise.resolve({ user: { id: 'u', name: 'Ana' } }),
    data: () => Promise.resolve({ state, rev: 1 }),
  }),
  openGymHealth: () => Promise.resolve({ ok: true, users: 1, writable: true }),
  openGymVersion: () => Promise.resolve('1.4.2'),
}));
jest.mock('src/integrations/releases', () => ({
  ...jest.requireActual<object>('src/integrations/releases'),
  latestGithubRelease: () =>
    Promise.resolve({ version: '1.5.0', url: 'https://example.com' }),
}));
const deleteRoutine = jest.fn(() => Promise.resolve('Apaguei a rotina'));
jest.mock('src/assistant/tools/openGymTools', () => ({
  createRoutine: () => Promise.resolve('Estes ids não estão no catálogo'),
  deleteRoutine: (...args: unknown[]) => deleteRoutine(...(args as [])),
  scheduleWeek: () => Promise.resolve('Plano da semana gravado: x'),
}));

let accounts = [
  { id: 'a1', isActive: true, accessToken: 't', baseUrl: 'http://gym.test' },
];
const runUpdatesCronJob = jest.fn(() => Promise.resolve(1));
const openAvailable = jest.fn(() => Promise.resolve([]));

const context = (config: Record<string, unknown>) =>
  ({
    userId: 'u1',
    workflow: { name: 'Teste' },
    node: { id: 'gym', type: 'opengym', config },
    outputs: {},
    deps: {
      accounts: { findAllByUser: () => Promise.resolve(accounts) },
      connected: { runUpdatesCronJob },
      updateFlow: { openAvailable },
    },
  }) as unknown as NodeContext;

describe('openGym', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    accounts = [
      {
        id: 'a1',
        isActive: true,
        accessToken: 't',
        baseUrl: 'http://gym.test',
      },
    ];
  });

  it('lê o perfil, as rotinas e o plano da semana', async () => {
    const profile = await runOpenGym(context({ operation: 'profile.get' }));
    expect(profile.output).toMatchObject({
      name: 'Ana',
      routines: 2,
      workouts: 2,
    });
    const week = await runOpenGym(context({ operation: 'week.get' }));
    expect(week.output.text).toContain('segunda: Peito');
    expect(week.output.text).toContain('quinta: Pernas');
  });

  it('os treinos só dos últimos dias pedidos', async () => {
    const result = await runOpenGym(
      context({ operation: 'workouts.list', days: '7' }),
    );
    expect(result.output).toMatchObject({ count: 1 });
  });

  it('vê a versão nova sem gravar nada e abre-a para estudo', async () => {
    const list = await runOpenGym(context({ operation: 'updates.list' }));
    expect(list.output).toMatchObject({
      pending: 1,
      installed: '1.4.2',
      latest: '1.5.0',
    });
    expect(runUpdatesCronJob).not.toHaveBeenCalled();
    await runOpenGym(context({ operation: 'updates.open' }));
    expect(runUpdatesCronJob).toHaveBeenCalledWith('a1', 'u1', 'app', {
      board: false,
      projectId: null,
    });
    expect(openAvailable).toHaveBeenCalledWith(
      'u1',
      { target: 'apps', serverIds: [], accountIds: ['a1'], parts: ['app'] },
      'pelo workflow «Teste»',
    );
  });

  it('um erro de uma escrita faz falhar o passo', async () => {
    await expect(
      runOpenGym(
        context({ operation: 'routine.create', name: 'X', exercises: '[]' }),
      ),
    ).rejects.toThrow('não estão no catálogo');
    await runOpenGym(
      context({ operation: 'routine.delete', routine: 'Peito' }),
    );
    expect(deleteRoutine).toHaveBeenCalledWith(accounts[0], {
      routine: 'Peito',
      confirm: true,
    });
  });

  it('sem openGym ligado, ou com dois sem escolher, explica', async () => {
    accounts = [];
    await expect(
      runOpenGym(context({ operation: 'profile.get' })),
    ).rejects.toThrow('Não há nenhum openGym ligado');
    accounts = [
      { id: 'a1', isActive: true, accessToken: 't', baseUrl: 'http://a.test' },
      { id: 'a2', isActive: true, accessToken: 't', baseUrl: 'http://b.test' },
    ];
    await expect(
      runOpenGym(context({ operation: 'profile.get' })),
    ).rejects.toThrow('escolhe um no passo');
  });

  it('as que gravam ou abrem atualizações escrevem; ler não', () => {
    for (const operation of ['routine.create', 'week.schedule', 'updates.open'])
      expect(isWriteNode({ type: 'opengym', config: { operation } })).toBe(
        true,
      );
    for (const operation of ['profile.get', 'workouts.list', 'updates.list'])
      expect(isWriteNode({ type: 'opengym', config: { operation } })).toBe(
        false,
      );
  });

  it('o modelo "Atualizações das apps" tem um ramo do openGym', () => {
    const template = WORKFLOW_TEMPLATES.find(
      (item) => item.key === 'apps-updates',
    )!;
    expect(
      template.nodes
        .filter((node) => node.type === 'opengym')
        .map((node) => node.config),
    ).toEqual([
      { operation: 'updates.list', accountId: '' },
      { operation: 'updates.open', accountId: '' },
    ]);
    expect(template.edges).toContainEqual({ from: 'quando', to: 'verOpenGym' });
  });
});
