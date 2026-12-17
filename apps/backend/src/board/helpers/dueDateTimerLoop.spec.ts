import { dueDateTimerLoop } from './dueDateTimerLoop';

const rules = (entries: [string, string | null, number | null][]) =>
  new Map(
    entries.map(([id, timerStateId, timerDays]) => [
      id,
      { timerStateId, timerDays },
    ]),
  );

describe('dueDateTimerLoop', () => {
  it('A → B → A na data de fim é um ciclo', () => {
    expect(
      dueDateTimerLoop(
        'a',
        rules([
          ['a', 'b', null],
          ['b', 'a', null],
        ]),
      ),
    ).toEqual(['a', 'b', 'a']);
  });

  it('apanha cadeias mais longas', () => {
    expect(
      dueDateTimerLoop(
        'a',
        rules([
          ['a', 'b', null],
          ['b', 'c', null],
          ['c', 'a', null],
        ]),
      ),
    ).toEqual(['a', 'b', 'c', 'a']);
  });

  it('uma cadeia que acaba não é ciclo', () => {
    expect(
      dueDateTimerLoop(
        'a',
        rules([
          ['a', 'b', null],
          ['b', 'c', null],
          ['c', null, null],
        ]),
      ),
    ).toBeNull();
  });

  it('um timer com dias corta o ciclo', () => {
    expect(
      dueDateTimerLoop(
        'a',
        rules([
          ['a', 'b', null],
          ['b', 'a', 7],
        ]),
      ),
    ).toBeNull();
  });
});
