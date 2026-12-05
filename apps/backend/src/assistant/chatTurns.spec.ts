import {
  beginTurn,
  finishTurn,
  rememberRequest,
  repeatedRequest,
  runningTurn,
  stopTurn,
} from './chatTurns';

describe('chatTurns', () => {
  it('uma conversa só tem uma volta de cada vez', () => {
    const first = beginTurn('u1', 'c1');
    expect(first).not.toBeNull();
    expect(beginTurn('u1', 'c1')).toBeNull();
    expect(beginTurn('u1', 'c2')).not.toBeNull();
    finishTurn(first!);
    const again = beginTurn('u1', 'c1');
    expect(again).not.toBeNull();
    finishTurn(again!);
    finishTurn(runningTurn('c2')!);
  });

  it('o Parar cancela só a volta do próprio', () => {
    const turn = beginTurn('u1', 'c3')!;
    expect(stopTurn('u2', 'c3')).toBe(false);
    expect(turn.controller.signal.aborted).toBe(false);
    expect(stopTurn('u1', 'c3')).toBe(true);
    expect(turn.controller.signal.aborted).toBe(true);
    finishTurn(turn);
    expect(stopTurn('u1', 'c3')).toBe(false);
  });

  it('o mesmo envio repetido recebe a mesma resposta, só do mesmo utilizador e por pouco tempo', async () => {
    const result = Promise.resolve('resposta');
    rememberRequest('u1', 'r1', result, 1000);
    expect(repeatedRequest('u1', 'r1', 2000)).toBe(result);
    expect(repeatedRequest('u2', 'r1', 2000)).toBeNull();
    expect(repeatedRequest('u1', 'r1', 1000 + 11 * 60_000)).toBeNull();
    expect(repeatedRequest('u1', undefined)).toBeNull();
    await result;
  });

  it('um envio que falhou pode voltar a ser feito', async () => {
    const failed = Promise.reject(new Error('409'));
    rememberRequest('u1', 'r2', failed);
    await expect(failed).rejects.toThrow('409');
    await Promise.resolve();
    expect(repeatedRequest('u1', 'r2')).toBeNull();
  });
});
