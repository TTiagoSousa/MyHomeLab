import {
  inWindow,
  nextWindowStart,
} from 'src/app-update/helpers/installWindow';
import { logContent } from 'src/app-update/helpers/logContent';
import { archiveStudy } from 'src/app-update/helpers/pastStudies';
import { UpdateWithAccount } from 'src/app-update/app-update.types';
import { isWriteNode, nodePorts } from '../workflow.types';
import { NodeContext } from './nodeContext';
import { resumeUpdate, runUpdate } from './runUpdate';

const update = {
  id: 'u-1',
  status: 'STUDYING',
  boardTaskKey: 'SRV-7',
  hostServerId: 's1',
  hostPackages: 18,
  fromVersion: '9.3.1',
  toVersion: '9.3.1',
  approvedAt: null,
  account: null,
  hostServer: { name: 'Homelab' },
};

const flow = {
  claimNext: jest.fn(),
  claimFromColumn: jest.fn(),
  countInColumn: jest.fn(),
  queueStudy: jest.fn((): Promise<string | null> => Promise.resolve(null)),
  get: jest.fn(() => Promise.resolve(update)),
  phaseOf: jest.fn(() => 'estudar'),
  studyOutcome: jest.fn(),
  decisionOutcome: jest.fn(),
  installOutcome: jest.fn(),
  ask: jest.fn(),
  check: jest.fn(),
  failChecks: jest.fn(),
  clearForInstall: jest.fn(),
  retryStudy: jest.fn(),
  openAvailable: jest.fn(),
};

const connected = { runUpdatesCronJob: jest.fn(() => Promise.resolve(0)) };
const prisma = {
  connectedAccount: {
    findMany: jest.fn(() => Promise.resolve([{ id: 'ha' }])),
  },
};

const context = (config: Record<string, unknown>, trigger = 'interval') =>
  ({
    userId: 'user-1',
    runId: 'run-1',
    workflow: { id: 'wf-1', name: 'Atualizar o Proxmox' },
    node: { id: 'passo', type: 'update', config },
    outputs: { pegar: { updateId: 'u-1' } },
    triggerData: { trigger },
    deps: { updateFlow: flow, connected, prisma },
  }) as unknown as NodeContext;

describe('Atualização · fases', () => {
  beforeEach(() => jest.clearAllMocks());

  it('ver e abrir as novas: vê as versões das partes pedidas e abre as do filtro', async () => {
    flow.openAvailable.mockResolvedValueOnce([
      {
        ...update,
        hostServerId: null,
        boardTaskKey: 'ATU-9',
        component: 'update.mosquitto',
        componentTitle: 'Mosquitto',
        componentGroup: 'addons',
        account: { provider: 'HOME_ASSISTANT', name: 'HA' },
      },
    ]);
    const result = await runUpdate(
      context({
        operation: 'update.open',
        providers: ['HOME_ASSISTANT'],
        parts: ['addons'],
      }),
    );
    expect(connected.runUpdatesCronJob).toHaveBeenCalledTimes(1);
    expect(connected.runUpdatesCronJob).toHaveBeenCalledWith(
      'ha',
      'user-1',
      'components',
      { board: false, projectId: null },
    );
    expect(flow.openAvailable).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        target: 'apps',
        providers: ['HOME_ASSISTANT'],
        parts: ['addons'],
      }),
      expect.any(String),
    );
    expect(result.output).toMatchObject({ opened: 1, tasks: ['ATU-9'] });
  });

  it('pegar a próxima passa as partes e o tipo de app ao filtro', async () => {
    flow.claimNext.mockResolvedValueOnce(null);
    await runUpdate(
      context({
        operation: 'update.next',
        target: 'apps',
        providers: ['HOME_ASSISTANT'],
        parts: ['app', 'system'],
      }),
    );
    expect(flow.claimNext).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        target: 'apps',
        providers: ['HOME_ASSISTANT'],
        parts: ['app', 'system'],
      }),
    );
  });

  it('pegar a próxima da coluna pega a primeira dessa coluna e dá a tarefa', async () => {
    flow.claimFromColumn.mockResolvedValueOnce({
      ...update,
      boardTaskId: 'task-7',
    });
    const found = await runUpdate(
      context({ operation: 'update.fromColumn', stateId: 'col-1' }),
    );
    expect(flow.claimFromColumn).toHaveBeenCalledWith(
      'user-1',
      expect.anything(),
      'run-1',
      'col-1',
    );
    expect(found.port).toBe('encontrou');
    expect(found.output).toMatchObject({ updateId: 'u-1', taskId: 'task-7' });
    flow.claimFromColumn.mockResolvedValueOnce(null);
    const none = await runUpdate(
      context({ operation: 'update.fromColumn', stateId: 'col-1' }),
    );
    expect(none.port).toBe('nada');
    await expect(
      runUpdate(context({ operation: 'update.fromColumn' })),
    ).rejects.toThrow('coluna');
  });

  it('tem mais na coluna: sim enquanto houver, não quando está vazia (e só lê)', async () => {
    flow.countInColumn.mockResolvedValueOnce(2);
    const more = await runUpdate(
      context({ operation: 'update.hasMore', stateId: 'col-1' }),
    );
    expect(flow.countInColumn).toHaveBeenCalledWith(
      'user-1',
      'wf-1',
      'run-1',
      'col-1',
    );
    expect(more.port).toBe('sim');
    expect(more.output).toEqual({ count: 2, more: true });
    flow.countInColumn.mockResolvedValueOnce(0);
    const empty = await runUpdate(
      context({ operation: 'update.hasMore', stateId: 'col-1' }),
    );
    expect(empty.port).toBe('nao');
    await expect(
      runUpdate(context({ operation: 'update.hasMore' })),
    ).rejects.toThrow('coluna');
    const node = {
      type: 'update' as const,
      config: { operation: 'update.hasMore' },
    };
    expect(nodePorts(node)).toEqual(['sim', 'nao']);
    expect(isWriteNode(node)).toBe(false);
  });

  it('o estudo de uma que não pode estudar-se agora segue por "falhou"', async () => {
    flow.queueStudy.mockResolvedValueOnce(
      'está a atualizar: não se estuda agora',
    );
    const result = await runUpdate(
      context({ operation: 'update.study', updateId: '{{pegar.updateId}}' }),
    );
    expect(result.port).toBe('falhou');
  });

  it('pegar a próxima segue pela fase dela, ou "nada"', async () => {
    flow.claimNext.mockResolvedValueOnce(update);
    const found = await runUpdate(context({ operation: 'update.next' }));
    expect(found.port).toBe('estudar');
    expect(found.output).toMatchObject({ updateId: 'u-1', task: 'SRV-7' });
    flow.claimNext.mockResolvedValueOnce(null);
    const none = await runUpdate(context({ operation: 'update.next' }));
    expect(none.port).toBe('nada');
  });

  it('o estudo espera e depois segue por "feito" (fica em Estudo feito)', async () => {
    flow.studyOutcome.mockReturnValueOnce(null);
    const waiting = await runUpdate(
      context({ operation: 'update.study', updateId: '{{pegar.updateId}}' }),
    );
    expect(waiting.waitUntil).toBeInstanceOf(Date);
    expect(waiting.port).toBeUndefined();
    flow.studyOutcome.mockReturnValueOnce('feito');
    const done = await resumeUpdate(
      context({ operation: 'update.study' }),
      waiting.output,
    );
    expect(done?.port).toBe('feito');
  });

  it('correr à mão volta a pedir um estudo que desistiu; a volta automática não', async () => {
    flow.studyOutcome.mockReturnValueOnce('falhou').mockReturnValueOnce(null);
    const manual = await runUpdate(
      context(
        { operation: 'update.study', updateId: '{{pegar.updateId}}' },
        'manual',
      ),
    );
    expect(flow.retryStudy).toHaveBeenCalledTimes(1);
    expect(manual.waitUntil).toBeInstanceOf(Date);
    flow.studyOutcome.mockReturnValueOnce('falhou');
    const automatic = await runUpdate(
      context({ operation: 'update.study', updateId: '{{pegar.updateId}}' }),
    );
    expect(flow.retryStudy).toHaveBeenCalledTimes(1);
    expect(automatic.port).toBe('falhou');
  });

  it('a decisão: pergunta uma vez e acaba sem resposta no prazo', async () => {
    flow.decisionOutcome.mockReturnValue(null);
    const asked = await runUpdate(
      context({ operation: 'update.ask', updateId: '{{pegar.updateId}}' }),
    );
    expect(flow.ask).toHaveBeenCalledTimes(1);
    const expired = await resumeUpdate(context({ operation: 'update.ask' }), {
      ...asked.output,
      deadline: new Date(Date.now() - 1000).toISOString(),
    });
    expect(flow.ask).toHaveBeenCalledTimes(1);
    expect(expired?.port).toBe('semResposta');
  });

  it('uma validação falhada devolve a atualização para ele', async () => {
    flow.check.mockResolvedValueOnce({
      checks: [
        { name: 'Nenhum backup a correr', ok: true, detail: 'nenhum' },
        { name: 'Kernel novo aprovado por ti', ok: false, detail: 'falta' },
      ],
    });
    const result = await runUpdate(
      context({ operation: 'update.checks', updateId: '{{pegar.updateId}}' }),
    );
    expect(result.port).toBe('falhou');
    expect(flow.failChecks).toHaveBeenCalledWith(
      update,
      [expect.objectContaining({ name: 'Kernel novo aprovado por ti' })],
      false,
    );
    expect(flow.clearForInstall).not.toHaveBeenCalled();
  });

  it('com "Se falhar: Failed" a validação falhada pede o Failed, sem pergunta', async () => {
    flow.check.mockResolvedValue({
      checks: [{ name: 'Espaço livre', ok: false, detail: '2 GB' }],
    });
    const result = await runUpdate(
      context({
        operation: 'update.checks',
        updateId: '{{pegar.updateId}}',
        onProblem: 'fail',
      }),
    );
    expect(result.port).toBe('falhou');
    expect(flow.failChecks).toHaveBeenCalledWith(
      update,
      [expect.objectContaining({ name: 'Espaço livre' })],
      true,
    );
  });

  it('fora da janela, as validações esperam por ela', async () => {
    const later = new Date(Date.now() + 3_600_000);
    flow.check.mockResolvedValueOnce({ checks: [], waitUntil: later });
    const result = await runUpdate(
      context({
        operation: 'update.checks',
        updateId: '{{pegar.updateId}}',
        window: '02:00-06:00',
      }),
    );
    expect(result.waitUntil).toEqual(later);
    expect(flow.failChecks).not.toHaveBeenCalled();
  });

  it('fora da janela com "Acabar já": sai por foraDaJanela sem esperar', async () => {
    flow.check.mockResolvedValueOnce({
      checks: [],
      waitUntil: new Date(Date.now() + 3_600_000),
    });
    const node = {
      operation: 'update.checks',
      updateId: '{{pegar.updateId}}',
      window: '02:00-06:00',
      outsideWindow: 'stop',
    };
    const result = await runUpdate(context(node));
    expect(result.port).toBe('foraDaJanela');
    expect(result.waitUntil).toBeUndefined();
    expect(flow.failChecks).not.toHaveBeenCalled();
    expect(nodePorts({ type: 'update', config: node })).toContain(
      'foraDaJanela',
    );
  });

  it('instalar solta a atualização e espera pelo fim', async () => {
    flow.installOutcome.mockReturnValueOnce(null);
    const started = await runUpdate(
      context({ operation: 'update.install', updateId: '{{pegar.updateId}}' }),
    );
    expect(flow.clearForInstall).toHaveBeenCalledTimes(1);
    flow.installOutcome.mockReturnValueOnce('feito');
    const done = await resumeUpdate(
      context({ operation: 'update.install' }),
      started.output,
    );
    expect(done?.port).toBe('feito');
    expect(flow.clearForInstall).toHaveBeenCalledTimes(1);
  });

  it('as saídas de cada fase e todas contam como passos que mudam', () => {
    expect(
      nodePorts({ type: 'update', config: { operation: 'update.ask' } }),
    ).toEqual(['aprovou', 'recusou', 'maisTarde', 'semResposta', 'outro']);
    expect(
      isWriteNode({ type: 'update', config: { operation: 'update.next' } }),
    ).toBe(true);
  });
});

describe('Janela de instalação', () => {
  const at = (iso: string) => new Date(iso);

  it('dentro e fora (hora de Lisboa, também a passar da meia-noite)', () => {
    expect(inWindow('02:00-06:00', at('2026-12-05T03:00:00Z'))).toBe(true);
    expect(inWindow('02:00-06:00', at('2026-12-05T12:00:00Z'))).toBe(false);
    expect(inWindow('23:00-05:00', at('2026-12-05T01:00:00Z'))).toBe(true);
    expect(inWindow('', at('2026-12-05T12:00:00Z'))).toBe(true);
    expect(() => inWindow('2h-6h', new Date())).toThrow('não é válida');
  });

  it('a próxima abertura', () => {
    expect(
      nextWindowStart('02:00-06:00', at('2026-12-05T12:00:00Z')).toISOString(),
    ).toBe('2026-12-06T02:00:00.000Z');
  });
});

describe('Registo com vários estudos', () => {
  it('ao voltar ao estudo, o de agora passa para os anteriores', () => {
    const before = {
      ...update,
      status: 'LATER',
      createdAt: new Date('2026-12-05T10:00:00Z'),
      studiedAt: new Date('2026-12-05T10:30:00Z'),
      summary: 'Kernel novo.',
      study: 'detalhes',
      risk: 'medium',
      recommendation: 'Instalar na janela.',
      question: null,
      pastStudies: null,
    };
    const data = archiveStudy(before as never);
    expect(data.summary).toBeNull();
    expect(data.pastStudies).toEqual([
      expect.objectContaining({
        from: '2026-12-05T10:00:00.000Z',
        summary: 'Kernel novo.',
        decision: 'rever mais tarde',
      }),
    ]);
    expect(archiveStudy({ ...before, studiedAt: null } as never)).toEqual({});
  });

  it('guarda os estudos anteriores e a conversa de cada um', () => {
    const content = logContent(
      {
        ...update,
        status: 'STUDY',
        createdAt: new Date('2026-12-05T10:00:00Z'),
        history: [],
        reasonsFor: [],
        reasonsAgainst: [],
        manualSteps: [],
        pastStudies: [
          {
            from: '2026-12-05T10:00:00Z',
            to: '2026-12-08T09:00:00Z',
            studiedAt: '2026-12-05T10:30:00Z',
            summary: '18 pacotes com kernel novo.',
            risk: 'medium',
            recommendation: 'Instalar na janela.',
            question: 'Avanço às 4h?',
            study: null,
            decision: 'rever mais tarde',
          },
        ],
      } as unknown as UpdateWithAccount,
      'Homelab',
      [
        {
          at: new Date('2026-12-05T15:14:00Z'),
          who: 'Tu',
          text: 'volta a ver daqui a 3 dias',
        },
        { at: new Date('2026-12-08T09:30:00Z'), who: 'Tu', text: 'autorizo' },
      ],
    );
    expect(content).toContain('## Estudo 2 (o de agora)');
    expect(content).toContain('### Estudo 1');
    expect(content).toContain('Acabou em **rever mais tarde**');
    const [now, before] = content.split('## Estudos anteriores');
    expect(now).toContain('autorizo');
    expect(now).not.toContain('volta a ver daqui a 3 dias');
    expect(before).toContain('volta a ver daqui a 3 dias');
  });
});
