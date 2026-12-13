import { effectiveTimer, timerOnEntry } from './columnTimer';

const now = new Date('2026-12-10T10:00:00Z');
const task = {
  timerAt: null,
  timerStateId: null,
  timerBy: null,
  dueDate: null,
};

describe('timers do quadro', () => {
  it('a coluna com dias guarda o timer na tarefa que entra', () => {
    expect(timerOnEntry({ timerStateId: 's2', timerDays: 7 }, now)).toEqual({
      timerAt: new Date('2026-12-17T10:00:00Z'),
      timerStateId: 's2',
      timerBy: 'coluna',
    });
  });

  it('na data de fim não guarda nada: vê-se na data de fim da tarefa', () => {
    expect(timerOnEntry({ timerStateId: 's2', timerDays: null }, now)).toEqual({
      timerAt: null,
      timerStateId: null,
      timerBy: null,
    });
    const due = new Date('2026-12-17T00:00:00Z');
    expect(
      effectiveTimer(
        { ...task, dueDate: due },
        { timerStateId: 's2', timerDays: null },
      ),
    ).toEqual({ at: due, stateId: 's2', by: 'coluna', source: 'column' });
  });

  it('o timer da tarefa manda; sem nada, nenhum', () => {
    const at = new Date('2026-12-12T09:00:00Z');
    expect(
      effectiveTimer(
        { ...task, timerAt: at, timerStateId: 's3', timerBy: 'user' },
        { timerStateId: 's2', timerDays: null },
      ),
    ).toMatchObject({ at, stateId: 's3', source: 'task' });
    expect(
      effectiveTimer(task, { timerStateId: null, timerDays: null }),
    ).toBeNull();
  });
});
