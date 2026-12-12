import { AUTO_MODE_MS, effectiveMode } from './effectiveMode';

describe('effectiveMode', () => {
  const now = Date.parse('2026-12-11T10:00:00Z');

  it('keeps Auto until the deadline', () => {
    const autoUntil = new Date(now + AUTO_MODE_MS).toISOString();
    expect(effectiveMode({ mode: 'auto', autoUntil }, now)).toEqual({
      mode: 'auto',
      autoUntil,
    });
  });

  it('goes back to Ask after the deadline', () => {
    const autoUntil = new Date(now - 1).toISOString();
    expect(effectiveMode({ mode: 'auto', autoUntil }, now).mode).toBe('ask');
  });

  it('treats an old Auto without a deadline as over', () => {
    expect(effectiveMode({ mode: 'auto' }, now).mode).toBe('ask');
  });

  it('Ask stays Ask', () => {
    expect(effectiveMode({ mode: 'ask' }, now)).toEqual({
      mode: 'ask',
      autoUntil: null,
    });
    expect(effectiveMode({}, now).mode).toBe('ask');
  });
});
