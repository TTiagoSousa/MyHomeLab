import { withTemplateColumns } from './withTemplateColumns';
import { runBoard } from '../nodes/runActions';
import { NodeContext } from '../nodes/nodeContext';

describe('colunas dos modelos', () => {
  const project = {
    id: 'p1',
    states: [
      { id: 's-study', key: 'study' },
      { id: 's-free', key: null },
    ],
  };

  it('troca a ligação pela coluna do projeto e, no quadro, põe o projeto', () => {
    const [pick, move, other] = withTemplateColumns(
      [
        { id: 'pegar', type: 'update', config: { stateKey: 'study' } },
        { id: 'mover', type: 'board', config: { stateKey: 'studied' } },
        { id: 'fim', type: 'stop', config: {} },
      ],
      project,
    );
    expect(pick.config).toEqual({ projectId: 'p1', stateId: 's-study' });
    expect(move.config).toEqual({ projectId: 'p1', stateId: '' });
    expect(other.config).toEqual({});
  });
});

describe('passo "Mover tarefa para coluna"', () => {
  const board = {
    task: jest.fn(() => Promise.resolve({ state: { name: 'Espera' } })),
    updateTask: jest.fn(() =>
      Promise.resolve({ id: 't1', state: { name: 'Study' } }),
    ),
  };
  const context = (config: Record<string, unknown>) =>
    ({
      userId: 'u1',
      workflow: { id: 'w1', name: 'Estudar' },
      node: { id: 'mover', type: 'board', config },
      outputs: { pegar: { taskId: 't1' } },
      deps: { board },
    }) as unknown as NodeContext;

  it('move a tarefa como MyHomeLab (a ligação da coluna não corre)', async () => {
    const result = await runBoard(
      context({
        operation: 'task.move',
        taskId: '{{pegar.taskId}}',
        stateId: 's2',
      }),
    );
    expect(board.updateTask).toHaveBeenCalledWith(
      'u1',
      't1',
      { stateId: 's2' },
      'MyHomeLab',
      { workflowId: 'w1', columnChain: ['w1'] },
    );
    expect(result.summary).toBe('Espera → Study');
  });

  it('sem coluna ou sem tarefa não move', async () => {
    await expect(
      runBoard(context({ operation: 'task.move', taskId: 't1' })),
    ).rejects.toThrow('coluna');
    await expect(
      runBoard(context({ operation: 'task.move', stateId: 's2' })),
    ).rejects.toThrow('tarefa');
  });
});

describe('modelos de instalação: a tarefa muda de coluna em cada fase', () => {
  const { WORKFLOW_TEMPLATES } = jest.requireActual<
    typeof import('../workflow.templates')
  >('../workflow.templates');

  it.each([
    'proxmox-install',
    'app-install',
    'ha-install',
    'ha-apps-install',
    'nextcloud-install',
    'nextcloud-apps-install',
    'forgejo-install',
    'dispatcharr-install',
    'gametracker-install',
  ])('%s tem um "Mover" entre as fases e as ligações batem certo', (key) => {
    const template = WORKFLOW_TEMPLATES.find((item) => item.key === key)!;
    const ids = new Set(template.nodes.map((node) => node.id as string));
    for (const edge of template.edges) {
      expect(ids.has(edge.from)).toBe(true);
      expect(ids.has(edge.to)).toBe(true);
    }
    const moves = template.nodes.filter((node) => node.type === 'board');
    expect(moves.length).toBe(12);
    const target = (from: string, port: string) => {
      const edge = template.edges.find(
        (item) => item.from === from && item.port === port,
      )!;
      const node = template.nodes.find((item) => item.id === edge.to)!;
      return (node.config as Record<string, unknown>).stateKey;
    };
    expect(target('pegar', 'estudar')).toBe('studying');
    expect(target('validacoes', 'passou')).toBe('in_progress');
    expect(target('instalar', 'feito')).toBe('done');
    expect(target('instalar', 'falhou')).toBe('failed');
  });
});
