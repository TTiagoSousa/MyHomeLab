import type { Agent } from 'src/generated/prisma/client/client';
import { applyAgentChange, planAgentChange, TeamContext } from './manageTeam';

const ceo = {
  id: 'ceo-id',
  key: 'ceo',
  template: 'ceo',
  name: 'Jarvis',
  reportsToId: null,
  isActive: true,
} as Agent;

const context = { userId: 'u1', team: [ceo] } as unknown as TeamContext;

describe('planAgentChange com template', () => {
  it('um agente do site vem com o nome, as instruções, as ferramentas e o chefe do site', async () => {
    const plan = await planAgentChange(
      'create',
      { template: 'infra' },
      context,
    );
    if (typeof plan === 'string') throw new Error(plan);
    expect(plan.agentName).toBe('Engenheiro de Infraestrutura');
    expect(plan.input).toMatchObject({ template: 'infra', reports_to: 'ceo' });
    expect(plan.addedTools.map((tool) => tool.name)).toContain(
      'ha_update_install',
    );
    expect(plan.addedTools.map((tool) => tool.name)).not.toContain(
      'docs_decide',
    );
  });

  it('um template que não existe é recusado com a lista', async () => {
    expect(
      await planAgentChange('create', { template: 'xpto' }, context),
    ).toMatch(/Não há o agente do site "xpto"/);
  });

  it('sem template, continua a pedir nome, descrição e instruções', async () => {
    expect(await planAgentChange('create', { name: 'X' }, context)).toMatch(
      /precisa de nome, descrição e instruções/,
    );
  });
});

describe('planAgentChange ao apagar', () => {
  it('o cartão lista o que apagar o agente toca', async () => {
    const network = {
      id: 'net-id',
      key: 'network',
      name: 'Engenheiro de Redes',
      reportsToId: 'ceo-id',
    } as Agent;
    const findReferences = jest.fn().mockResolvedValue({
      schedules: [{ id: 's1', title: 'Ver o router', enabled: true }],
      workflows: [],
      workflowNodes: [{ id: 'w1', name: 'Bloqueios' }],
      appAccess: 2,
      docLinks: 1,
      projects: [],
    });
    const plan = await planAgentChange('delete', { agent: 'network' }, {
      userId: 'u1',
      team: [ceo, network],
      agentRepository: { findReferences },
    } as unknown as TeamContext);
    if (typeof plan === 'string') throw new Error(plan);
    expect(findReferences).toHaveBeenCalledWith('u1', 'network');
    expect(plan.changes.map((change) => change.field)).toEqual([
      'schedules',
      'workflowNodes',
      'appAccess',
      'docLinks',
    ]);
    expect(plan.changes[0].after).toMatch(/«Ver o router».*Jarvis, desligados/);
  });
});

describe('planAgentChange com template e chefe desligado', () => {
  it('sem o chefe do site ligado, o agente novo responde ao CEO', async () => {
    const infra = {
      id: 'infra-id',
      key: 'infra',
      template: 'infra',
      name: 'Engenheiro de Infraestrutura',
      reportsToId: 'ceo-id',
      isActive: false,
    } as Agent;
    const plan = await planAgentChange('create', { template: 'network' }, {
      userId: 'u1',
      team: [ceo, infra],
    } as unknown as TeamContext);
    if (typeof plan === 'string') throw new Error(plan);
    expect(plan.input).toMatchObject({ template: 'network' });
    expect((plan.input as { reports_to?: string }).reports_to).toBeUndefined();
    expect(plan.changes[0]).toMatchObject({
      field: 'reportsTo',
      after: 'Jarvis',
    });
  });
});

describe('applyAgentChange', () => {
  it('uma mudança que não chega a gravar-se sai como erro, não como texto', async () => {
    await expect(
      applyAgentChange(
        { action: 'delete', agentKey: 'xpto' } as never,
        context,
      ),
    ).rejects.toThrow(/Não há nenhum agente "xpto"/);
  });
});
