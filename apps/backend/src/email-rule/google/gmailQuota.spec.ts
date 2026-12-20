import {
  GmailQuotaBuckets,
  gmailQuotaKey,
  gmailRequestCost,
  rememberGmailToken,
  withGmailPriority,
  currentGmailPriority,
} from './gmailQuota';

const fakeClock = () => {
  let now = 0;
  const slept: number[] = [];
  return {
    slept,
    clock: {
      now: () => now,
      sleep: (ms: number) => {
        slept.push(ms);
        now += ms;
        return Promise.resolve();
      },
    },
  };
};

describe('custo dos pedidos ao Gmail', () => {
  const base = 'https://gmail.googleapis.com/gmail/v1/users/me';
  it('segue a tabela do Google', () => {
    expect(gmailRequestCost(`${base}/messages/abc?format=full`)).toBe(5);
    expect(gmailRequestCost(`${base}/threads/abc?format=metadata`)).toBe(10);
    expect(gmailRequestCost(`${base}/labels`)).toBe(1);
    expect(gmailRequestCost(`${base}/labels`, 'POST')).toBe(5);
    expect(gmailRequestCost(`${base}/history?startHistoryId=1`)).toBe(2);
    expect(gmailRequestCost(`${base}/profile`)).toBe(1);
    expect(gmailRequestCost(`${base}/messages/batchModify`, 'POST')).toBe(50);
    expect(
      gmailRequestCost(
        'https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send',
        'POST',
      ),
    ).toBe(100);
  });

  it('num lote soma os pedidos de dentro', () => {
    const body = [
      '--b',
      'Content-Type: application/http',
      '',
      'GET /gmail/v1/users/me/messages/a?format=full',
      '',
      '--b',
      'Content-Type: application/http',
      '',
      'GET /gmail/v1/users/me/threads/t',
      '',
      '--b--',
    ].join('\r\n');
    expect(
      gmailRequestCost(
        'https://gmail.googleapis.com/batch/gmail/v1',
        'POST',
        body,
      ),
    ).toBe(15);
  });
});

describe('a chave do balde', () => {
  it('é a conta do token, ou o token se não se souber', () => {
    rememberGmailToken('tok-1', 'conta-1');
    expect(gmailQuotaKey({ Authorization: 'Bearer tok-1' })).toBe('conta-1');
    expect(gmailQuotaKey(new Headers({ authorization: 'Bearer tok-2' }))).toBe(
      'tok-2',
    );
  });
});

describe('a prioridade', () => {
  it('passa para dentro do que a função faz', async () => {
    expect(currentGmailPriority()).toBe('normal');
    await withGmailPriority('background', async () => {
      await Promise.resolve();
      expect(currentGmailPriority()).toBe('background');
    });
  });
});

describe('GmailQuotaBuckets (600 por minuto: 10 por segundo, balde de 100)', () => {
  it('deixa sair até ao balde e depois espaça ao ritmo do teto', async () => {
    const { clock, slept } = fakeClock();
    const quota = new GmailQuotaBuckets(600, clock);
    for (let i = 0; i < 10; i += 1) await quota.take('a', 10, 'interactive');
    expect(slept).toEqual([]);
    await quota.take('a', 10, 'interactive');
    expect(slept.reduce((sum, ms) => sum + ms, 0)).toBe(1000);
  });

  it('o normal deixa um quarto do balde ao interativo', async () => {
    const { clock, slept } = fakeClock();
    const quota = new GmailQuotaBuckets(600, clock);
    for (let i = 0; i < 7; i += 1) await quota.take('a', 10, 'normal');
    expect(slept).toEqual([]);
    await quota.take('a', 10, 'normal');
    expect(slept.length).toBeGreaterThan(0);
    slept.length = 0;
    await quota.take('a', 20, 'interactive');
    expect(slept).toEqual([]);
  });

  it('o background só gasta 60% e com metade do balde cheio', async () => {
    const { clock } = fakeClock();
    const quota = new GmailQuotaBuckets(600, clock);
    const start = clock.now();
    for (let i = 0; i < 60; i += 1) await quota.take('a', 10, 'background');
    const seconds = (clock.now() - start) / 1000;
    expect(600 / seconds).toBeLessThanOrEqual(7);
  });

  it('os baldes são de cada conta', async () => {
    const { clock, slept } = fakeClock();
    const quota = new GmailQuotaBuckets(600, clock);
    for (let i = 0; i < 10; i += 1) await quota.take('a', 10, 'interactive');
    await quota.take('b', 10, 'interactive');
    expect(slept).toEqual([]);
  });

  it('depois de uma recusa do Gmail o background pára três minutos e o interativo não', async () => {
    const { clock } = fakeClock();
    const quota = new GmailQuotaBuckets(600, clock);
    quota.exceeded('a');
    const start = clock.now();
    await quota.take('a', 10, 'interactive');
    expect(clock.now() - start).toBeLessThanOrEqual(5_000);
    const before = clock.now();
    await quota.take('a', 10, 'background');
    expect(clock.now() - start).toBeGreaterThanOrEqual(180_000);
    expect(clock.now()).toBeGreaterThan(before);
  });
});
