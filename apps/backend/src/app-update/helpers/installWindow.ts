const MINUTES_DAY = 24 * 60;

/** Os minutos do dia em Lisboa (0–1439). */
const lisbonMinutes = (date: Date) => {
  const [hour, minute] = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Lisbon',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(date)
    .split(':')
    .map(Number);
  return hour * 60 + minute;
};

const minutesOf = (text: string) => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const value = Number(match[1]) * 60 + Number(match[2]);
  return Number(match[1]) < 24 && Number(match[2]) < 60 ? value : null;
};

/** A janela "02:00-06:00" (pode passar da meia-noite: "23:00-05:00"); vazia = qualquer hora. */
export function parseWindow(window: string) {
  const text = window.trim();
  if (!text) return null;
  const [start, end] = text.split('-').map((part) => minutesOf(part ?? ''));
  if (
    start === null ||
    end === null ||
    start === undefined ||
    end === undefined
  )
    throw new Error(
      `A janela "${window}" não é válida: escreve HH:MM-HH:MM (ex.: 02:00-06:00).`,
    );
  return { start, end };
}

/** Se agora está dentro da janela (hora de Lisboa). */
export function inWindow(window: string, date: Date) {
  const parsed = parseWindow(window);
  if (!parsed) return true;
  const minutes = lisbonMinutes(date);
  // Início = fim ("02:00-02:00") é o dia inteiro, não uma janela vazia que nunca abre.
  if (parsed.start === parsed.end) return true;
  return parsed.start < parsed.end
    ? minutes >= parsed.start && minutes < parsed.end
    : minutes >= parsed.start || minutes < parsed.end;
}

/** Quando abre a janela outra vez (a partir de agora). */
export function nextWindowStart(window: string, date: Date) {
  const parsed = parseWindow(window);
  if (!parsed || parsed.start === parsed.end) return date;
  const wait =
    (parsed.start - lisbonMinutes(date) + MINUTES_DAY) % MINUTES_DAY ||
    MINUTES_DAY;
  const start = new Date(date.getTime() + wait * 60_000);
  start.setSeconds(0, 0);
  return start;
}
