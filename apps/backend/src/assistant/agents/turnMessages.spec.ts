import { withTurnMessages } from './turnMessages';
import type { TurnMessage } from '../chatTurns';

const tool = {
  name: 'server_run_command',
  description: '',
  inputSchema: { type: 'object' as const },
  handler: () => Promise.resolve('Correu.'),
};

const message = (id: string, text: string): TurnMessage => ({
  id,
  text,
  at: new Date('2026-12-09T19:20:00Z'),
  seenBy: [],
  seenByTop: false,
  handled: false,
});

describe('withTurnMessages', () => {
  it('sem inbox (um disparo) não muda as ferramentas', () => {
    expect(withTurnMessages([tool], undefined, 'Jarvis', true)).toEqual([tool]);
  });

  it('entrega cada mensagem uma vez, no resultado da ferramenta seguinte', async () => {
    const inbox: TurnMessage[] = [];
    const [wrapped] = withTurnMessages([tool], inbox, 'Jarvis', true);
    expect(await wrapped.handler({})).toBe('Correu.');
    inbox.push(message('m1', 'usa o IP .46'));
    const first = await wrapped.handler({});
    expect(first).toContain('Correu.');
    expect(first).toContain('usa o IP .46');
    expect(first).toContain('responde-lhe na resposta final');
    expect(inbox[0].seenByTop).toBe(true);
    expect(inbox[0].seenBy).toEqual(['Jarvis']);
    expect(await wrapped.handler({})).toBe('Correu.');
  });

  it('um subagente também lê, mas não conta como o Jarvis', async () => {
    const inbox = [message('m1', 'para com isso')];
    const [wrapped] = withTurnMessages([tool], inbox, 'Agente de Infra', false);
    const result = await wrapped.handler({});
    expect(result).toContain('para com isso');
    expect(result).toContain('adapta-te já');
    expect(inbox[0].seenByTop).toBe(false);
    expect(inbox[0].seenBy).toEqual(['Agente de Infra']);
  });
});
