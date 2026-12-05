import {
  TurnAbortedError,
  TurnBusyError,
  inTurn,
  turnState,
} from './claudeCodeQueue';

const later = () => {
  let release!: () => void;
  const done = new Promise<void>((resolve) => (release = resolve));
  return { done, release };
};

const tick = () => new Promise((resolve) => setImmediate(resolve));

describe('inTurn', () => {
  it('corre no máximo `max` ao mesmo tempo e passa a vez pela ordem de chegada', async () => {
    const order: string[] = [];
    const a = later();
    const b = later();
    const first = inTurn(
      'u1',
      2,
      async () => {
        order.push('a');
        await a.done;
      },
      { priority: 'chat' },
    );
    const second = inTurn(
      'u1',
      2,
      async () => {
        order.push('b');
        await b.done;
      },
      { priority: 'chat' },
    );
    const third = inTurn(
      'u1',
      2,
      () => {
        order.push('c');
        return Promise.resolve();
      },
      { priority: 'chat' },
    );
    await Promise.resolve();
    expect(order).toEqual(['a', 'b']);
    expect(turnState('u1')).toMatchObject({ running: 2, waiting: 1 });
    a.release();
    await first;
    await third;
    expect(order).toEqual(['a', 'b', 'c']);
    b.release();
    await second;
    expect(turnState('u1')).toMatchObject({ running: 0, waiting: 0 });
  });

  it('larga a vez quando o trabalho falha', async () => {
    await expect(
      inTurn('u2', 1, () => Promise.reject(new Error('falhou'))),
    ).rejects.toThrow('falhou');
    await expect(inTurn('u2', 1, () => Promise.resolve(7))).resolves.toBe(7);
    expect(turnState('u2')).toMatchObject({ running: 0, waiting: 0 });
  });

  it('cada utilizador tem a sua fila', async () => {
    const hold = later();
    const busy = inTurn('u3', 1, () => hold.done);
    await expect(inTurn('u4', 1, () => Promise.resolve('ok'))).resolves.toBe(
      'ok',
    );
    hold.release();
    await busy;
  });

  it('o chat passa à frente do trabalho de fundo que está à espera', async () => {
    const order: string[] = [];
    const hold = later();
    const running = inTurn('u5', 1, () => hold.done, { label: 'um disparo' });
    const background = inTurn('u5', 1, () => {
      order.push('fundo');
      return Promise.resolve();
    });
    const chat = inTurn(
      'u5',
      1,
      () => {
        order.push('chat');
        return Promise.resolve();
      },
      { priority: 'chat' },
    );
    expect(turnState('u5')).toMatchObject({ waiting: 2, waitingChat: 1 });
    hold.release();
    await Promise.all([running, background, chat]);
    expect(order).toEqual(['chat', 'fundo']);
  });

  it('com duas vagas, o trabalho de fundo deixa uma livre para o chat', async () => {
    const hold = later();
    const first = inTurn('u6', 2, () => hold.done);
    let second = false;
    const waiting = inTurn('u6', 2, () => {
      second = true;
      return Promise.resolve();
    });
    await tick();
    expect(second).toBe(false);
    await expect(
      inTurn('u6', 2, () => Promise.resolve('chat'), { priority: 'chat' }),
    ).resolves.toBe('chat');
    hold.release();
    await Promise.all([first, waiting]);
    expect(second).toBe(true);
  });

  it('o chat desiste ao fim do tempo de espera e diz com o que está ocupado', async () => {
    const hold = later();
    const busy = inTurn('u7', 1, () => hold.done, { label: 'um disparo' });
    const positions: number[] = [];
    const attempt = inTurn('u7', 1, () => Promise.resolve('nunca'), {
      priority: 'chat',
      waitMs: 10,
      onPosition: (position) => positions.push(position),
    });
    await expect(attempt).rejects.toBeInstanceOf(TurnBusyError);
    await expect(attempt).rejects.toThrow(
      'Estou ocupado com um disparo — tenta daqui a pouco.',
    );
    expect(positions).toEqual([1]);
    expect(turnState('u7')).toMatchObject({ running: 1, waiting: 0 });
    hold.release();
    await busy;
  });

  it('sai da fila quando é cancelado', async () => {
    const hold = later();
    const busy = inTurn('u8', 1, () => hold.done);
    const controller = new AbortController();
    const attempt = inTurn('u8', 1, () => Promise.resolve(1), {
      signal: controller.signal,
    });
    controller.abort();
    await expect(attempt).rejects.toBeInstanceOf(TurnAbortedError);
    expect(turnState('u8')).toMatchObject({ waiting: 0 });
    hold.release();
    await busy;
  });
});
