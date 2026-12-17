import { EVENT_FIELDS, eventFingerprint } from './subscriptionDiff';

const stored = {
  id: 'e1',
  title: 'Feriado',
  notes: null,
  location: null,
  startAt: new Date('2026-12-25T00:00:00Z'),
  endAt: new Date('2026-12-26T00:00:00Z'),
  allDay: true,
  reminders: [],
  categories: [],
  color: null,
  status: 'CONFIRMED',
  busy: false,
  visibility: 'DEFAULT',
  attendees: [],
  links: [],
  recurrence: null,
  exdates: [],
  organizer: null,
  conferenceUrl: null,
  remindedAt: new Date(),
};

describe('eventFingerprint', () => {
  it('um evento igual ao do ficheiro não muda (ignora id e remindedAt)', () => {
    const { id: _id, remindedAt: _reminded, ...fromFeed } = stored;
    expect(eventFingerprint(fromFeed, EVENT_FIELDS)).toBe(
      eventFingerprint(stored, EVENT_FIELDS),
    );
  });

  it('uma mudança de hora ou de título conta', () => {
    expect(
      eventFingerprint({ ...stored, title: 'Natal' }, EVENT_FIELDS),
    ).not.toBe(eventFingerprint(stored, EVENT_FIELDS));
    expect(
      eventFingerprint(
        { ...stored, startAt: new Date('2026-12-24T00:00:00Z') },
        EVENT_FIELDS,
      ),
    ).not.toBe(eventFingerprint(stored, EVENT_FIELDS));
  });

  it('undefined e null são o mesmo', () => {
    expect(
      eventFingerprint({ ...stored, organizer: undefined }, EVENT_FIELDS),
    ).toBe(eventFingerprint(stored, EVENT_FIELDS));
  });
});
