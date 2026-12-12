import { BadRequestException } from '@nestjs/common';
import { parseGraph } from './helpers/parseGraph';
import { renderTemplate } from './helpers/renderTemplate';
import { evaluateCondition } from './helpers/evaluateCondition';
import { parseLooseNumber } from './helpers/parseLooseNumber';
import { workflowNextRun } from './helpers/workflowNextRun';
import { WorkflowNode, nodePorts } from './workflow.types';
import { messageTargets } from './nodes/gmailAccess';
import { nextRunnable } from './helpers/nextRunnable';
import { inQuietHours } from './helpers/inQuietHours';
import { graphWarnings } from './helpers/graphWarnings';
import { capOutput } from './helpers/capOutput';
import { reserveSend } from './helpers/reserveSend';
import { runSet } from './nodes/runSet';
import { runMerge } from './nodes/runMerge';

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
    expect(evaluateCondition('0', 'empty', '')).toBe(false);
    expect(evaluateCondition('[]', 'empty', '')).toBe(true);
    expect(evaluateCondition('pagamento falhou', 'contains', 'falhou')).toBe(
      true,
    );
  });

  it('entende números e datas à portuguesa; "contém" vazio é falso', () => {
    expect(evaluateCondition('1.234,56', 'gt', '999')).toBe(true);
    expect(evaluateCondition('1,234.56', 'equals', '1234,56')).toBe(true);
    expect(evaluateCondition('3,5', 'lt', '10')).toBe(true);
    expect(evaluateCondition('1.234.567', 'equals', '1234567')).toBe(true);
    expect(evaluateCondition('11/12/2026', 'gt', '2026-12-09')).toBe(true);
    expect(evaluateCondition('02/01/2027', 'gt', '31/12/2026')).toBe(true);
    expect(
      evaluateCondition('2026-12-11T10:00:00Z', 'lt', '11/12/2026 11:00'),
    ).toBe(true);
    expect(evaluateCondition('qualquer coisa', 'contains', '')).toBe(false);
    expect(evaluateCondition('qualquer coisa', 'not_contains', '')).toBe(true);
  });
});

describe('parseLooseNumber', () => {
  it('lê os separadores de pt-PT e en', () => {
    expect(parseLooseNumber('1.234,56')).toBe(1234.56);
    expect(parseLooseNumber('1,234.56')).toBe(1234.56);
    expect(parseLooseNumber('1,000')).toBe(1);
    expect(parseLooseNumber('1,000,000')).toBe(1000000);
    expect(parseLooseNumber('-2,5')).toBe(-2.5);
    expect(parseLooseNumber('50%')).toBe(50);
    expect(parseLooseNumber('abc')).toBeNull();
    expect(parseLooseNumber('2026-12-11')).toBeNull();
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

  it('semanal sem dia escolhido corre à segunda (o que o editor mostra)', () => {
    const after = new Date('2026-12-04T12:00:00Z');
    expect(
      workflowNextRun(
        node({ mode: 'schedule', repeat: 'WEEKLY', time: '09:00' }),
        true,
        after,
      )?.toISOString(),
    ).toBe('2026-12-07T09:00:00.000Z');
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
    expect(() => messageTargets('Olá, tudo bem?', 'conta')).toThrow(
      /não é um email/,
    );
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

describe('fichas com acentos, espaços e hífens', () => {
  it('resolvem pelo nome exato ou sem acentos/espaços', () => {
    const outputs = {
      extrair: { 'Data de fim': '11/12', 'código-postal': '1000-001' },
      definir: { Acao: 'arquivar' },
    };
    expect(renderTemplate('{{extrair.Data de fim}}', outputs)).toBe('11/12');
    expect(renderTemplate('{{extrair.código-postal}}', outputs)).toBe(
      '1000-001',
    );
    expect(renderTemplate('{{definir.Ação | upper}}', outputs)).toBe(
      'ARQUIVAR',
    );
  });
});

describe('fichas com filtros, "Definir valores" e "Juntar"', () => {
  const edge = (from: string, to: string) => ({
    id: `${from}-${to}`,
    from,
    port: 'out',
    to,
  });
  const outputs = {
    ler: {
      emails: [
        { subject: 'Fatura', from: 'a@example.com' },
        { subject: 'Olá', from: 'b@example.com' },
      ],
      count: 2,
      vazio: '',
    },
    quando: { at: '2026-12-04T15:30:00.000Z' },
  };

  it('aplica count, join, default, json, date, first, upper e lower', () => {
    expect(renderTemplate('{{ler.emails | count}}', outputs)).toBe('2');
    expect(
      renderTemplate('{{ler.emails | first | json}}', outputs).replace(
        /\s/g,
        '',
      ),
    ).toBe('{"subject":"Fatura","from":"a@example.com"}');
    expect(renderTemplate('{{ler.vazio | default:"nada"}}', outputs)).toBe(
      'nada',
    );
    expect(renderTemplate('{{quando.at | date:"dd/MM HH:mm"}}', outputs)).toBe(
      '04/12 15:30',
    );
    expect(renderTemplate('{{ler.emails.0.subject | upper}}', outputs)).toBe(
      'FATURA',
    );
    expect(renderTemplate('{{ler.emails.1.subject | lower}}', outputs)).toBe(
      'olá',
    );
    expect(
      renderTemplate('{{ler.emails | join:" / "}}', {
        ler: { emails: ['a', 'b'] },
      }),
    ).toBe('a / b');
    expect(renderTemplate('sem filtro: {{ler.count}}', outputs)).toBe(
      'sem filtro: 2',
    );
  });

  it('o "Definir valores" guarda uma ficha sozinha tal e qual (uma lista continua lista)', async () => {
    const result = await runSet({
      node: {
        config: {
          fields: [
            { name: 'lista', value: '{{ler.emails}}' },
            { name: 'quantos', value: '{{ler.emails | count}}' },
            { name: 'frase', value: 'Há {{ler.count}} emails' },
            { name: '', value: 'ignorado' },
          ],
        },
      },
      outputs,
    } as never);
    expect(Array.isArray(result.output.lista)).toBe(true);
    expect(result.output.quantos).toBe(2);
    expect(result.output.frase).toBe('Há 2 emails');
    expect(Object.keys(result.output)).toEqual(['lista', 'quantos', 'frase']);
  });

  it('o "Juntar" dá os campos dos ramos que chegaram e cada um em inputs', async () => {
    const result = await runMerge({
      node: { id: 'juntar', config: {} },
      graph: {
        nodes: [],
        edges: [
          { id: '1', from: 'a', port: 'out', to: 'juntar' },
          { id: '2', from: 'b', port: 'out', to: 'juntar' },
          { id: '3', from: 'c', port: 'out', to: 'juntar' },
        ],
      },
      outputs: { a: { x: 1 }, b: { y: 2 } },
    } as never);
    expect(result.output).toMatchObject({
      x: 1,
      y: 2,
      inputs: { a: { x: 1 }, b: { y: 2 } },
      arrived: ['a', 'b'],
    });
    expect(result.summary).toBe('2 de 3 ramos');
  });

  it('o "Juntar" em modo "first" não espera pelos outros ramos', () => {
    const graph = {
      nodes: [
        { id: 'j', type: 'merge', config: { mode: 'first' } },
      ] as unknown as WorkflowNode[],
      edges: [edge('a', 'j'), edge('b', 'j'), edge('x', 'b')],
    };
    expect(nextRunnable(graph, ['j', 'x'], new Set(['a']))).toBe('j');
    graph.nodes[0].config.mode = 'all';
    expect(nextRunnable(graph, ['j', 'x'], new Set(['a']))).toBe('x');
  });
});

describe('capOutput sem estragar listas', () => {
  it('corta uma lista grande ficando com os primeiros itens (continua lista)', () => {
    const emails = Array.from({ length: 300 }, (_, index) => ({
      id: `m${index}`,
      text: 'x'.repeat(2000),
    }));
    const capped = capOutput({ count: 300, emails });
    expect(Array.isArray(capped.emails)).toBe(true);
    const kept = capped.emails as { id: string }[];
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.length).toBeLessThan(300);
    expect(kept[0].id).toBe('m0');
    expect(capped.cortado).toBe(true);
    expect(capped.listasCortadas).toEqual({
      emails: { kept: kept.length, total: 300 },
    });
    expect(JSON.stringify(capped).length).toBeLessThan(260_000);
    expect(capped.count).toBe(300);
  });

  it('deixa como está o que é pequeno', () => {
    const small = { a: [1, 2, 3], b: 'olá' };
    expect(capOutput(small)).toBe(small);
  });
});

describe('o travão dos envios (reserva atómica)', () => {
  it('reserva com um UPDATE condicional e devolve null quando já não há vaga', async () => {
    const queryRaw = jest
      .fn()
      .mockResolvedValueOnce([{ sends: 1 }])
      .mockResolvedValueOnce([]);
    const executeRaw = jest.fn().mockResolvedValue(1);
    const prisma = { $queryRaw: queryRaw, $executeRaw: executeRaw } as never;
    const release = await reserveSend(prisma, 'wf1', 2);
    expect(release).not.toBeNull();
    const call = queryRaw.mock.calls[0] as unknown[];
    const sql = (call[0] as string[]).join('?');
    expect(sql).toContain('ON CONFLICT');
    expect(sql).toContain('"sends" < ?');
    expect(call).toContain(2);
    await release!();
    expect(executeRaw).toHaveBeenCalled();
    expect(await reserveSend(prisma, 'wf1', 2)).toBeNull();
  });
});

describe('parseGraph e avisos do "Para cada"', () => {
  const nodes = [
    { id: 'quando', type: 'trigger', config: { mode: 'manual' } },
    { id: 'cada', type: 'forEach', config: { items: '{{quando.list}}' } },
    { id: 'a', type: 'notify' },
    { id: 'b', type: 'notify' },
  ];

  it('recusa um passo ligado às duas saídas e um "Para cada" dentro de outro', () => {
    expect(() =>
      parseGraph(nodes, [
        { from: 'quando', to: 'cada' },
        { from: 'cada', port: 'item', to: 'a' },
        { from: 'cada', port: 'out', to: 'b' },
        { from: 'b', to: 'a' },
      ]),
    ).toThrow(/duas saídas/);
    expect(() =>
      parseGraph(
        [...nodes, { id: 'outro', type: 'forEach', config: {} }],
        [
          { from: 'quando', to: 'cada' },
          { from: 'cada', port: 'item', to: 'outro' },
        ],
      ),
    ).toThrow(/dentro de outro/);
  });

  it('avisa de um "Para cada" sem voltas e de fichas de passos que não vêm antes', () => {
    const graph = parseGraph(
      [
        ...nodes.slice(0, 3),
        {
          id: 'b',
          type: 'notify',
          config: { message: '{{a.title}} {{nada.x}} {{quando.date}}' },
        },
      ],
      [
        { from: 'quando', to: 'cada' },
        { from: 'cada', port: 'out', to: 'a' },
        { from: 'quando', to: 'b' },
      ],
    );
    const warnings = graphWarnings(graph);
    expect(warnings).toHaveLength(3);
    expect(warnings[0]).toMatch(/para cada/);
    expect(warnings.join(' ')).toMatch(/\{\{a\.title\}\}/);
    expect(warnings.join(' ')).toMatch(/nenhum passo "nada"/);
  });
});
