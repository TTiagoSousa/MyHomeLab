import type { Agent } from 'src/generated/prisma/client/client';
import { composeAgentPrompt } from './composeSystemPrompt';

const agent = (fields: Partial<Agent>) =>
  ({
    prompt: null,
    extraPrompt: null,
    reportsToId: null,
    isActive: true,
    description: '',
    ...fields,
  }) as Agent;

const ceo = agent({ id: 'c', key: 'ceo', template: 'ceo', name: 'Jarvis' });
const infra = agent({
  id: 'i',
  key: 'infra',
  template: 'infra',
  name: 'Engenheiro de Infraestrutura',
  reportsToId: 'c',
});
const network = agent({
  id: 'n',
  key: 'network',
  template: 'network',
  name: 'Engenheiro de Redes',
  reportsToId: 'i',
});

describe('composeAgentPrompt: a quem responde', () => {
  it('o chefe vem da equipa de agora, não das instruções do site', () => {
    const underInfra = composeAgentPrompt(network, [ceo, infra, network]);
    expect(underInfra).toContain(
      'Trabalhas para Engenheiro de Infraestrutura.',
    );
    expect(underInfra).not.toMatch(/Respondes ao Engenheiro/);

    const moved = { ...network, reportsToId: 'c' };
    const underCeo = composeAgentPrompt(moved, [ceo, infra, moved]);
    expect(underCeo).toContain('Trabalhas para Jarvis.');
    expect(underCeo).not.toContain('Trabalhas para Engenheiro');
  });

  it('o ask_network só aparece ao infra com o Engenheiro de Redes ativo por baixo', () => {
    expect(composeAgentPrompt(infra, [ceo, infra, network])).toContain(
      'ask_network: Engenheiro de Redes.',
    );
    const off = { ...network, isActive: false };
    expect(composeAgentPrompt(infra, [ceo, infra, off])).not.toContain(
      'ask_network',
    );
    const elsewhere = { ...network, reportsToId: 'c' };
    expect(composeAgentPrompt(infra, [ceo, infra, elsewhere])).not.toContain(
      'ask_network',
    );
  });

  it('o CEO não tem chefe', () => {
    expect(composeAgentPrompt(ceo, [ceo, infra])).not.toContain(
      'A QUEM RESPONDES',
    );
  });
});
