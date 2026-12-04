import { BadRequestException } from '@nestjs/common';
import { parseGraph } from './helpers/parseGraph';
import { renderTemplate } from './helpers/renderTemplate';
import { evaluateCondition } from './helpers/evaluateCondition';
import { workflowNextRun } from './helpers/workflowNextRun';
import { WorkflowNode, nodePorts } from './workflow.types';
import { messageTargets } from './nodes/gmailAccess';
import { nextRunnable } from './helpers/nextRunnable';
import { inQuietHours } from './helpers/inQuietHours';

const trigger = { id: 'quando', type: 'trigger', config: { mode: 'manual' } };

describe('parseGraph', () => {
  it('aceita um desenho válido e põe nos nós sem posição uma coluna pela distância', () => {
    const graph = parseGraph(
      [
        trigger,
        { id: 'ler', type: 'gmail' },
        { id: 'se', type: 'if' },
        { id: 'aviso', type: 'notify' },
      ],
      [
        { from: 'quando', to: 'ler' },
        { from: 'ler', to: 'se' },
        { from: 'se', port: 'sim', to: 'aviso' },
      ],
    );
    expect(graph.nodes.map((node) => node.x)).toEqual([0, 260, 520, 780]);
    expect(graph.edges[0].port).toBe('out');
    expect(graph.nodes[1].name).toBe('Gmail');
  });

  it('recusa sem "Quando", com dois, ou com uma saída que o nó não tem', () => {
    expect(() => parseGraph([{ id: 'a', type: 'notify' }], [])).toThrow(
      BadRequestException,
    );
    expect(() =>
      parseGraph([trigger, { ...trigger, id: 'outro' }], []),
    ).toThrow(BadRequestException);
    expect(() =>
      parseGraph(
        [trigger, { id: 'a', type: 'notify' }],
        [{ from: 'quando', port: 'sim', to: 'a' }],
      ),
    ).toThrow(/não tem a saída/);
  });

  it('aceita a saída "erro" em qualquer nó e recusa ligar ao "Quando"', () => {
    const nodes = [
      trigger,
      { id: 'a', type: 'notify' },
      { id: 'b', type: 'notify' },
    ];
    expect(
      parseGraph(nodes, [{ from: 'a', port: 'erro', to: 'b' }]).edges[0].port,
    ).toBe('erro');
    expect(() => parseGraph(nodes, [{ from: 'a', to: 'quando' }])).toThrow(
      BadRequestException,
    );
  });
});

describe('renderTemplate', () => {
  it('troca as fichas pelo que os nós deram e deixa vazio o que não existe', () => {
    const outputs = {
      ler: { count: 3, emails: [{ from: 'x' }] },
      quando: { date: '04/12/2026' },
    };
    expect(
      renderTemplate(
        'Resumo · {{quando.date}} · {{ler.count}} · {{nada.x}}',
        outputs,
      ),
    ).toBe('Resumo · 04/12/2026 · 3 · ');
    expect(renderTemplate('{{ler.emails}}', outputs)).toBe('[{"from":"x"}]');
  });
});

describe('evaluateCondition', () => {
  it('compara sem acentos nem maiúsculas, e números como números', () => {
    expect(evaluateCondition('Não', 'equals', 'nao')).toBe(true);
    expect(evaluateCondition('10', 'gt', '9')).toBe(true);
    expect(evaluateCondition('0', 'empty', '')).toBe(true);
    expect(evaluateCondition('pagamento falhou', 'contains', 'falhou')).toBe(
      true,
    );
  });
});

describe('workflowNextRun', () => {
  const node = (config: Record<string, unknown>): WorkflowNode[] => [
    {
      id: 'quando',
      type: 'trigger',
      name: 'Quando',
      note: '',
      x: 0,
      y: 0,
      config,
    },
  ];

  it('marca a próxima hora de Lisboa só quando está ligado e com hora', () => {
    const after = new Date('2026-12-04T12:00:00Z');
    expect(
      workflowNextRun(
        node({ mode: 'schedule', repeat: 'DAILY', time: '20:00' }),
        true,
        after,
      )?.toISOString(),
    ).toBe('2026-12-04T20:00:00.000Z');
    expect(
      workflowNextRun(
        node({ mode: 'schedule', repeat: 'DAILY', time: '20:00' }),
        false,
        after,
      ),
    ).toBeNull();
    expect(workflowNextRun(node({ mode: 'manual' }), true, after)).toBeNull();
    expect(
      workflowNextRun(
        node({ mode: 'interval', everyMinutes: 30 }),
        true,
        after,
      )?.toISOString(),
    ).toBe('2026-12-04T12:30:00.000Z');
  });
});

describe('nodePorts e messageTargets', () => {
  it('o "Classificar" tem uma saída por categoria e mais "outro"', () => {
    const graph = parseGraph(
      [
        { id: 'quando', type: 'trigger', config: { mode: 'manual' } },
        {
          id: 'ia',
          type: 'ai',
          config: {
            task: 'classify',
            categories: [{ name: 'Fatura' }, { name: 'Precisa de resposta' }],
          },
        },
        { id: 'a', type: 'notify' },
      ],
      [
        { from: 'quando', to: 'ia' },
        { from: 'ia', port: 'precisa-de-resposta', to: 'a' },
      ],
    );
    expect(nodePorts(graph.nodes[1])).toEqual([
      'fatura',
      'precisa-de-resposta',
      'outro',
    ]);
  });

  it('lê os emails de uma lista, de um email ou de ids soltos', () => {
    expect(
      messageTargets(
        '[{"id":"m1","accountId":"a1"},{"id":"m2","accountId":"a2"}]',
        null,
      ),
    ).toEqual([
      { id: 'm1', accountId: 'a1' },
      { id: 'm2', accountId: 'a2' },
    ]);
    expect(messageTargets('{"id":"m3","accountId":"a1"}', null)).toEqual([
      { id: 'm3', accountId: 'a1' },
    ]);
    expect(messageTargets('m4, m5', 'conta')).toEqual([
      { id: 'm4', accountId: 'conta' },
      { id: 'm5', accountId: 'conta' },
    ]);
  });
});

describe('v3: junções, silêncio, ciclos e saídas', () => {
  const edge = (from: string, to: string, port = 'out') => ({
    id: `${from}-${to}`,
    from,
    port,
    to,
  });

  it('um passo com dois pais espera pelo ramo que ainda pode chegar', () => {
    const graph = {
      nodes: [],
      edges: [
        edge('a', 'b'),
        edge('b', 'x'),
        edge('x', 'd'),
        edge('a', 'c'),
        edge('c', 'd'),
      ],
    };
    expect(nextRunnable(graph, ['d', 'x'], new Set(['a', 'b', 'c']))).toBe('x');
    expect(nextRunnable(graph, ['d'], new Set(['a', 'b', 'c', 'x']))).toBe('d');
  });

  it('horas de silêncio que passam a meia-noite', () => {
    const settings = { quietFrom: '22:00', quietTo: '07:00' };
    expect(inQuietHours(settings, new Date('2026-12-04T23:30:00Z'))).toBe(true);
    expect(inQuietHours(settings, new Date('2026-12-04T12:00:00Z'))).toBe(
      false,
    );
    expect(inQuietHours({}, new Date('2026-12-04T23:30:00Z'))).toBe(false);
  });

  it('recusa ciclos e limpa os ids dos passos', () => {
    expect(() =>
      parseGraph(
        [
          { id: 'quando', type: 'trigger', config: {} },
          { id: 'a', type: 'notify' },
          { id: 'b', type: 'notify' },
        ],
        [edge('quando', 'a'), edge('a', 'b'), edge('b', 'a')],
      ),
    ).toThrow(/ciclo/);
    const graph = parseGraph(
      [
        { id: 'quando', type: 'trigger', config: {} },
        { id: 'ação', type: 'notify' },
      ],
      [edge('quando', 'ação')],
    );
    expect(graph.nodes[1].id).toBe('acao');
    expect(graph.edges[0].to).toBe('acao');
  });

  it('as categorias usam a saída fixa e nunca um nome reservado', () => {
    expect(
      nodePorts({
        type: 'ai',
        config: {
          task: 'classify',
          categories: [{ port: 'c1', name: 'Faturas' }, { name: 'Erro' }],
        },
      }),
    ).toEqual(['c1', 'c-erro', 'outro']);
    expect(
      nodePorts({
        type: 'switch',
        config: { cases: [{ port: 'k1', name: 'Alta' }] },
      }),
    ).toEqual(['k1', 'outro']);
  });
});
