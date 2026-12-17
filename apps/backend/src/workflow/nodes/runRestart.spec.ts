import { NodeContext } from './nodeContext';
import { runStop } from './runFlow';
import { WORKFLOW_TEMPLATES } from '../workflow.templates';

const context = (
  config: Record<string, unknown>,
  triggerData: Record<string, unknown>,
) =>
  ({
    userId: 'u1',
    runId: 'r1',
    workflow: { id: 'w1', name: 'Estudar' },
    node: { id: 'recomecar', type: 'stop', config },
    outputs: {},
    triggerData,
  }) as unknown as NodeContext;

describe('"Recomeçar o workflow"', () => {
  it('acaba bem e pede outra execução, a contar as vezes seguidas', async () => {
    const first = await runStop(
      context({ status: 'restart' }, { trigger: 'manual' }),
    );
    expect(first.stop).toEqual({ status: 'done', message: '', restart: 1 });
    const later = await runStop(
      context({ status: 'restart' }, { trigger: 'restart', restarts: 4 }),
    );
    expect(later.stop?.restart).toBe(5);
  });

  it('no limite pára sem recomeçar', async () => {
    const result = await runStop(
      context(
        { status: 'restart', maxRestarts: 3 },
        { trigger: 'restart', restarts: 3 },
      ),
    );
    expect(result.stop?.restart).toBeUndefined();
    expect(result.summary).toContain('limite de 3');
  });

  it('não recomeça dentro de um "Para cada" nem de um workflow chamado', () => {
    expect(() =>
      runStop(context({ status: 'restart' }, { trigger: 'forEach' })),
    ).toThrow('Para cada');
  });
});

describe('modelo "Estudar as atualizações"', () => {
  const template = WORKFLOW_TEMPLATES.find(
    (item) => item.key === 'updates-study',
  )!;
  const node = (id: string) => template.nodes.find((item) => item.id === id)!;
  const target = (from: string, port?: string) =>
    template.edges
      .filter(
        (edge) =>
          edge.from === from && (edge.port ?? 'out') === (port ?? 'out'),
      )
      .map((edge) => edge.to);

  it('começa quando entra uma em Espera por estudo e recomeça enquanto houver mais', () => {
    expect(node('quando').config).toEqual({
      mode: 'column',
      stateKey: 'study',
    });
    expect(target('estudo', 'feito')).toEqual(['temMais']);
    expect(target('estudo', 'cancelada')).toEqual(['temMais']);
    expect(target('falhou')).toEqual(['temMais']);
    expect(target('temMais', 'sim')).toEqual(['recomecar']);
    expect(node('recomecar').config).toMatchObject({ status: 'restart' });
    expect(target('temMais', 'nao')).toEqual(['vazia']);
  });

  it('só chama o agente que revê a lista se houver alguma na coluna', () => {
    expect(target('primeira', 'sim')).toEqual(['haTrabalho']);
    expect(node('haTrabalho').config).toEqual({
      operation: 'update.hasMore',
      stateKey: 'study',
    });
    expect(target('haTrabalho', 'sim')).toEqual(['rever']);
    expect(target('haTrabalho', 'nao')).toEqual(['nada']);
    expect(target('rever')).toEqual(['pegar']);
  });
});
