import { intensityMinutes } from './intensityMinutes';

describe('intensityMinutes', () => {
  it('conta os vigorosos a dobrar e ignora os leves', () => {
    expect(
      intensityMinutes([
        { easy: 1200, moderate: 600, hard: 300, peak: 60 },
        null,
        { easy: 0, moderate: 120, hard: 0, peak: 0 },
      ]),
    ).toBe(24);
  });

  it('sem zonas é zero', () => {
    expect(intensityMinutes([])).toBe(0);
  });
});
