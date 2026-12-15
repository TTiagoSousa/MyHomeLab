import { runCalendar } from './runCalendar';
import { NodeContext } from './nodeContext';

const contextFor = (
  config: Record<string, unknown>,
  calendar: Record<string, jest.Mock>,
) =>
  ({
    userId: 'u',
    workflow: { id: 'wf', name: 'Teste' },
    node: { id: 'n1', type: 'calendar', config },
    outputs: { quando: { day: '2026-12-20' } },
    deps: { calendar },
  }) as unknown as NodeContext;

describe('passo Calendário', () => {
  it('cria (ou atualiza) o evento da chave, à hora de Lisboa', async () => {
    const upsertSubject = jest.fn(
      (
        _u: string,
        _s: string,
        input: { startAt: Date; endAt: Date; allDay: boolean; title: string },
      ) => Promise.resolve({ id: 'e1', calendarId: 'c1', ...input }),
    );
    const result = await runCalendar(
      contextFor(
        {
          operation: 'event.create',
          calendarName: 'Casa',
          title: 'Lixo',
          date: '{{quando.day}}',
          time: '20:00',
          durationMinutes: 30,
          repeat: 'WEEKLY',
          dedupeKey: 'lixo',
        },
        { upsertSubject },
      ),
    );
    expect(upsertSubject).toHaveBeenCalledWith(
      'u',
      'workflow:wf:n1:lixo',
      expect.objectContaining({
        calendar: 'Casa',
        recurrence: 'FREQ=WEEKLY',
        allDay: false,
      }),
    );
    expect(result.output.startAt).toBe('2026-12-20T20:00:00.000Z');
    expect(result.output.endAt).toBe('2026-12-20T20:30:00.000Z');
  });

  it('lê os eventos dos dias pedidos', async () => {
    const events = jest.fn(() =>
      Promise.resolve([
        {
          id: 'e1',
          title: 'Dentista',
          calendarId: 'c1',
          allDay: false,
          location: null,
          occurrenceStart: new Date('2026-12-20T10:00:00Z'),
          occurrenceEnd: new Date('2026-12-20T11:00:00Z'),
        },
      ]),
    );
    const calendars = jest.fn(() =>
      Promise.resolve([{ id: 'c1', name: 'Pessoal' }]),
    );
    const result = await runCalendar(
      contextFor(
        { operation: 'events.list', from: '2026-12-20', days: 2 },
        { events, calendars },
      ),
    );
    expect(events).toHaveBeenCalledWith(
      'u',
      expect.objectContaining({
        from: '2026-12-20T00:00:00.000Z',
        to: '2026-12-22T00:00:00.000Z',
      }),
    );
    expect(result.output).toMatchObject({ count: 1 });
  });
});
