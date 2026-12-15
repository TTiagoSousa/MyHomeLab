export const REPEAT_FREQUENCIES = ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const;

export type RepeatFrequency = (typeof REPEAT_FREQUENCIES)[number] | 'CUSTOM';

export const REPEAT_ENDS = ['never', 'until', 'count'] as const;

export type RepeatEnd = (typeof REPEAT_ENDS)[number];

export const WEEKDAY_CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

export interface Repeat {
  freq: RepeatFrequency;
  interval: number;
  byDay: string[];
  end: RepeatEnd;
  until: string;
  count: number;
}

const SIMPLE_KEYS = new Set(['FREQ', 'INTERVAL', 'BYDAY', 'COUNT', 'UNTIL']);

export const emptyRepeat = (): Repeat => ({ freq: 'NONE', interval: 1, byDay: [], end: 'never', until: '', count: 10 });

export const weekdayCodeOf = (dayKey: string) => {
  const [year, month, day] = dayKey.split('-').map(Number);
  return WEEKDAY_CODES[(new Date(year, month - 1, day).getDay() + 6) % 7];
};

export const parseRule = (rule: string | null): Repeat => {
  const repeat = emptyRepeat();
  if (!rule) return repeat;
  const parts = new Map(
    rule
      .replace(/^RRULE:/i, '')
      .split(';')
      .filter(Boolean)
      .map((part) => {
        const [name, value = ''] = part.split('=');
        return [name.toUpperCase(), value.toUpperCase()] as const;
      }),
  );
  const freq = parts.get('FREQ') ?? '';
  const byDay = parts.get('BYDAY')?.split(',').filter(Boolean) ?? [];
  const simpleByDay = byDay.every((code) => WEEKDAY_CODES.includes(code));
  const simple =
    [...parts.keys()].every((name) => SIMPLE_KEYS.has(name)) &&
    (REPEAT_FREQUENCIES as readonly string[]).includes(freq) &&
    freq !== 'NONE' &&
    simpleByDay &&
    (byDay.length === 0 || freq === 'WEEKLY');
  if (!simple) return { ...repeat, freq: 'CUSTOM' };
  const until = parts.get('UNTIL');
  const count = Number(parts.get('COUNT'));
  return {
    freq: freq as RepeatFrequency,
    interval: Math.max(1, Number(parts.get('INTERVAL')) || 1),
    byDay,
    end: until ? 'until' : count ? 'count' : 'never',
    until: until ? `${until.slice(0, 4)}-${until.slice(4, 6)}-${until.slice(6, 8)}` : '',
    count: count || 10,
  };
};

export const buildRule = (repeat: Repeat): string | null => {
  if (repeat.freq === 'NONE' || repeat.freq === 'CUSTOM') return null;
  const parts = [`FREQ=${repeat.freq}`];
  if (repeat.interval > 1) parts.push(`INTERVAL=${repeat.interval}`);
  if (repeat.freq === 'WEEKLY' && repeat.byDay.length) {
    parts.push(`BYDAY=${WEEKDAY_CODES.filter((code) => repeat.byDay.includes(code)).join(',')}`);
  }
  if (repeat.end === 'count' && repeat.count > 0) parts.push(`COUNT=${repeat.count}`);
  if (repeat.end === 'until' && repeat.until) parts.push(`UNTIL=${repeat.until.replace(/-/g, '')}`);
  return parts.join(';');
};
