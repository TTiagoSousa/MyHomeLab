import { SESSION_MAX_TURNS, sessionToContinue } from './sessionToContinue';

describe('sessionToContinue', () => {
  it('continues a session with few turns', () => {
    const meta = { sessionId: 's1', syncedAt: 'x', turns: 3 };
    expect(sessionToContinue(meta)).toBe(meta);
  });

  it('starts a new one after the maximum of turns', () => {
    const next = sessionToContinue({
      sessionId: 's1',
      syncedAt: 'x',
      turns: SESSION_MAX_TURNS,
      mode: 'auto',
    });
    expect(next.sessionId).toBeUndefined();
    expect(next.syncedAt).toBeUndefined();
    expect(next.mode).toBe('auto');
  });

  it('an old session without a count keeps going', () => {
    expect(sessionToContinue({ sessionId: 's1' }).sessionId).toBe('s1');
  });
});
