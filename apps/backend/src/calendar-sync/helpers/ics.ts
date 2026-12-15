import { zonedTimeToUtc } from 'src/utils/lisbonTime';

/** Uma linha do iCalendar: o nome, os parâmetros (";TZID=…") e o valor. */
export interface IcsLine {
  name: string;
  params: string;
  value: string;
}

/** Um componente (VCALENDAR, VEVENT, VALARM…) com as linhas e os componentes de dentro. */
export interface IcsComponent {
  name: string;
  props: IcsLine[];
  children: IcsComponent[];
}

export const icsText = (value: string) =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');

export const icsUntext = (value: string) =>
  value.replace(/\\([\\,;nN])/g, (_, char: string) =>
    char === 'n' || char === 'N' ? '\n' : char,
  );

/** O ":" que separa o nome do valor: o primeiro fora de aspas (as aspas só nos parâmetros). */
const valueColon = (line: string) => {
  let quoted = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (char === '"') quoted = !quoted;
    else if (char === ':' && !quoted) return index;
  }
  return -1;
};

export const parseLine = (line: string): IcsLine => {
  const colon = valueColon(line);
  const head = colon < 0 ? line : line.slice(0, colon);
  const value = colon < 0 ? '' : line.slice(colon + 1);
  const semi = head.indexOf(';');
  return {
    name: (semi < 0 ? head : head.slice(0, semi)).toUpperCase(),
    params: semi < 0 ? '' : head.slice(semi),
    value,
  };
};

export const lineText = (line: IcsLine) =>
  `${line.name}${line.params}:${line.value}`;

/** Lê um ficheiro .ics (as linhas desdobradas) para a árvore de componentes. */
export function parseIcs(ics: string): IcsComponent | null {
  const lines = ics
    .replace(/\r?\n[ \t]/g, '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map(parseLine);
  const root: IcsComponent = { name: '', props: [], children: [] };
  const stack: IcsComponent[] = [root];
  for (const line of lines) {
    const current = stack[stack.length - 1];
    if (line.name === 'BEGIN') {
      const child = { name: line.value.toUpperCase(), props: [], children: [] };
      current.children.push(child);
      stack.push(child);
    } else if (line.name === 'END') {
      if (stack.length > 1) stack.pop();
    } else current.props.push(line);
  }
  return root.children.find((child) => child.name === 'VCALENDAR') ?? null;
}

/** Dobra as linhas compridas a 75 caracteres, como o iCalendar pede. */
const fold = (line: string) => {
  const parts: string[] = [];
  let rest = line;
  while (rest.length > 75) {
    parts.push(rest.slice(0, 75));
    rest = ` ${rest.slice(75)}`;
  }
  parts.push(rest);
  return parts.join('\r\n');
};

export function writeIcs(component: IcsComponent): string {
  const out: string[] = [];
  const walk = (node: IcsComponent) => {
    out.push(`BEGIN:${node.name}`);
    node.props.forEach((prop) => out.push(fold(lineText(prop))));
    node.children.forEach(walk);
    out.push(`END:${node.name}`);
  };
  walk(component);
  return `${out.join('\r\n')}\r\n`;
}

export const getProp = (component: IcsComponent, name: string) =>
  component.props.find((prop) => prop.name === name);

export const paramOf = (params: string, name: string) =>
  new RegExp(`;${name}=("[^"]*"|[^;:]*)`, 'i')
    .exec(params)?.[1]
    ?.replace(/^"|"$/g, '') ?? null;

/**
 * Uma data do iCalendar: "20261215" (dia), "20261215T100000Z" (UTC) ou
 * "20261215T100000" com TZID (hora de relógio nesse fuso; sem TZID conta como Lisboa).
 */
export function parseIcsDate(
  value: string,
  params = '',
): { date: Date; allDay: boolean } | null {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(
    value.trim(),
  );
  if (!match) return null;
  const [, y, m, d, hh, mm, ss, zulu] = match;
  if (hh === undefined)
    return { date: new Date(Date.UTC(+y, +m - 1, +d)), allDay: true };
  if (zulu)
    return {
      date: new Date(Date.UTC(+y, +m - 1, +d, +hh, +mm, +ss)),
      allDay: false,
    };
  const zone = paramOf(params, 'TZID') ?? 'Europe/Lisbon';
  try {
    return {
      date: new Date(
        zonedTimeToUtc(+y, +m, +d, +hh, +mm, zone).getTime() + +ss * 1000,
      ),
      allDay: false,
    };
  } catch {
    return {
      date: zonedTimeToUtc(+y, +m, +d, +hh, +mm, 'Europe/Lisbon'),
      allDay: false,
    };
  }
}

/** "20261215" de um dia (meia-noite UTC). */
export const icsDay = (date: Date) =>
  date.toISOString().slice(0, 10).replace(/-/g, '');

/** "20261215T100000Z" de um instante. */
export const icsUtc = (date: Date) =>
  date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

/** "20261215T100000" à hora de Lisboa (para DTSTART;TZID=Europe/Lisbon). */
export function icsLisbon(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Lisbon',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? '00';
  return `${get('year')}${get('month')}${get('day')}T${get('hour')}${get('minute')}${get('second')}`;
}

/** Os dias apagados de uma série: todas as linhas EXDATE (cada uma pode ter vários, por vírgulas). */
export function parseExdates(lines: IcsLine[]): Date[] {
  return lines
    .filter((line) => line.name === 'EXDATE')
    .flatMap((line) =>
      line.value
        .split(',')
        .map((value) => parseIcsDate(value, line.params)?.date ?? null)
        .filter((date): date is Date => Boolean(date)),
    );
}

/** As linhas EXDATE de uma série (dias ou horas de Lisboa). */
export function exdateLines(exdates: Date[], allDay: boolean): IcsLine[] {
  if (!exdates.length) return [];
  return [
    allDay
      ? {
          name: 'EXDATE',
          params: ';VALUE=DATE',
          value: exdates.map(icsDay).join(','),
        }
      : {
          name: 'EXDATE',
          params: ';TZID=Europe/Lisbon',
          value: exdates.map(icsLisbon).join(','),
        },
  ];
}

/** "-PT15M", "-P1D", "PT0S" → minutos antes do início (null se não se percebe ou é depois). */
export function triggerMinutes(value: string): number | null {
  const match =
    /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
      value.trim(),
    );
  if (!match) return null;
  const [, sign, w, d, h, m] = match;
  const minutes =
    (+(w ?? 0) * 7 * 24 + +(d ?? 0) * 24 + +(h ?? 0)) * 60 + +(m ?? 0);
  if (sign !== '-' && minutes > 0) return null;
  return minutes;
}

/** O TRIGGER de um lembrete com estes minutos antes. */
export const triggerOf = (minutes: number) =>
  minutes === 0 ? 'PT0S' : `-PT${minutes}M`;

/** A RRULE como o iCalendar a quer: nos de dia inteiro o UNTIL é um dia. */
export function rruleFor(rule: string, allDay: boolean) {
  return allDay
    ? rule.replace(/UNTIL=(\d{8})T\d{6}Z?/, 'UNTIL=$1')
    : rule.replace(/UNTIL=(\d{8})(?!T)/, 'UNTIL=$1T235959Z');
}

/** O fuso de Lisboa (para quem lê as horas de relógio com TZID=Europe/Lisbon). */
export const LISBON_VTIMEZONE: IcsComponent = {
  name: 'VTIMEZONE',
  props: [{ name: 'TZID', params: '', value: 'Europe/Lisbon' }],
  children: [
    {
      name: 'DAYLIGHT',
      props: [
        { name: 'TZOFFSETFROM', params: '', value: '+0000' },
        { name: 'TZOFFSETTO', params: '', value: '+0100' },
        { name: 'TZNAME', params: '', value: 'WEST' },
        { name: 'DTSTART', params: '', value: '19700329T010000' },
        {
          name: 'RRULE',
          params: '',
          value: 'FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
        },
      ],
      children: [],
    },
    {
      name: 'STANDARD',
      props: [
        { name: 'TZOFFSETFROM', params: '', value: '+0100' },
        { name: 'TZOFFSETTO', params: '', value: '+0000' },
        { name: 'TZNAME', params: '', value: 'WET' },
        { name: 'DTSTART', params: '', value: '19701025T020000' },
        {
          name: 'RRULE',
          params: '',
          value: 'FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
        },
      ],
      children: [],
    },
  ],
};
