import { boundHistory, trimMessage, windowStart } from './boundHistory';

const user = (content: string) => ({ role: 'user' as const, content });
const reply = (content: string) => ({ role: 'assistant' as const, content });

describe('boundHistory', () => {
  it('tira as respostas falhadas, paradas e ocupadas', () => {
    const history = boundHistory([
      user('olá'),
      reply('⚠️ Não consegui responder: rebentou'),
      user('outra vez'),
      reply('⏹️ Parei a pedido.'),
      user('e agora'),
      reply('⏳ Estou ocupado com um disparo — tenta daqui a pouco.'),
      user('vá'),
      reply('feito'),
    ]);
    expect(history.map((entry) => entry.content)).toEqual([
      'olá',
      'outra vez',
      'e agora',
      'vá',
      'feito',
    ]);
  });

  it('corta cada mensagem comprida pelo princípio e pelo fim', () => {
    const long = `${'a'.repeat(5000)}FIM`;
    const [entry] = boundHistory([user(long)], 100);
    expect(entry.content.length).toBeLessThan(200);
    expect(entry.content.startsWith('a')).toBe(true);
    expect(entry.content.endsWith('FIM')).toBe(true);
    expect(entry.content).toContain('caracteres cortados');
  });

  it('larga as mais antigas quando passa do total, com uma nota', () => {
    const history = boundHistory(
      [
        user('1'.repeat(40)),
        reply('2'.repeat(40)),
        user('3'.repeat(40)),
        reply('4'.repeat(40)),
      ],
      1000,
      90,
    );
    expect(history[0].content).toContain('2 mensagens mais antigas');
    expect(history.slice(1).map((entry) => entry.content[0])).toEqual([
      '3',
      '4',
    ]);
  });

  it('não mexe numa conversa pequena (nem na que começa com um disparo)', () => {
    const entries = [reply('disparo'), user('ok'), reply('certo')];
    expect(boundHistory(entries)).toEqual(entries);
  });

  it('trimMessage deixa as curtas como estão', () => {
    expect(trimMessage('curta', 10)).toBe('curta');
  });
});

describe('windowStart', () => {
  it('fica igual durante várias voltas e mostra entre 20 e 29 mensagens', () => {
    expect(windowStart(5)).toBe(0);
    expect(windowStart(29)).toBe(0);
    expect(windowStart(30)).toBe(10);
    expect(windowStart(39)).toBe(10);
    expect(windowStart(40)).toBe(20);
  });
});
