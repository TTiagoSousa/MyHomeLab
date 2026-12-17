import {
  archiveDelayText,
  archiveMinutesLabel,
  inboxRetentionQuery,
} from './inboxRetention';

const rule = {
  removeFromInboxAfterDays: null,
  removeFromInboxAfterMinutes: null,
  removeOnlyIfRead: false,
};
const now = new Date('2026-12-17T12:00:00Z');
const nowSeconds = now.getTime() / 1000;

describe('inboxRetentionQuery', () => {
  it('arquiva logo: só a caixa de entrada', () => {
    expect(inboxRetentionQuery(rule, now)).toBe('in:inbox');
  });

  it.each([30, 60, 240, 360])(
    'com %i minutos só apanha emails mais velhos do que isso',
    (minutes) => {
      expect(
        inboxRetentionQuery(
          { ...rule, removeFromInboxAfterMinutes: minutes },
          now,
        ),
      ).toBe(`in:inbox before:${nowSeconds - minutes * 60}`);
    },
  );

  it('os dias usam older_than', () => {
    expect(
      inboxRetentionQuery(
        { ...rule, removeFromInboxAfterDays: 3, removeOnlyIfRead: true },
        now,
      ),
    ).toBe('in:inbox older_than:3d is:read');
  });

  it('os minutos ganham aos dias', () => {
    expect(
      inboxRetentionQuery(
        {
          ...rule,
          removeFromInboxAfterDays: 3,
          removeFromInboxAfterMinutes: 60,
        },
        now,
      ),
    ).toBe(`in:inbox before:${nowSeconds - 3600}`);
  });
});

describe('archiveDelayText', () => {
  it('descreve os minutos, as horas e os dias', () => {
    expect(archiveMinutesLabel(30)).toBe('30 min');
    expect(archiveMinutesLabel(240)).toBe('4 h');
    expect(archiveDelayText({ ...rule, removeFromInboxAfterMinutes: 60 })).toBe(
      'ao fim de 1 h',
    );
    expect(archiveDelayText({ ...rule, removeFromInboxAfterDays: 1 })).toBe(
      'ao fim de 1 dia',
    );
    expect(archiveDelayText(rule)).toBe('');
  });
});
