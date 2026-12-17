export interface Frame_Palette {
  background: string;
  text: string;
  link: string;
  faint: string;
  line: string;
}

const ORIGINAL_KEY = 'mail:original';

const toRgb = (color: string): [number, number, number] | null => {
  const probe = document.createElement('span');
  probe.style.color = color;
  probe.style.display = 'none';
  document.body.appendChild(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  const match = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(computed);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
};

const clamp = (value: number) => Math.round(Math.min(255, Math.max(0, value)));

const hueRotateHalf = ([r, g, b]: [number, number, number]): [number, number, number] => [
  clamp(-0.574 * r + 1.43 * g + 0.144 * b),
  clamp(0.426 * r + 0.43 * g + 0.144 * b),
  clamp(0.426 * r + 1.43 * g - 0.856 * b),
];

const beforeInvert = (color: string, fallback: string) => {
  const rgb = toRgb(color);
  if (!rgb) return fallback;
  const [r, g, b] = hueRotateHalf([255 - rgb[0], 255 - rgb[1], 255 - rgb[2]]);
  return `rgb(${r}, ${g}, ${b})`;
};

const themeVar = (name: string) => getComputedStyle(document.body).getPropertyValue(name).trim();

export const darkPalette = (): Frame_Palette => ({
  background: beforeInvert(themeVar('--cards-background') || '#191a1f', '#e6e5e0'),
  text: beforeInvert(themeVar('--text-main') || '#e6e6e6', '#1f2328'),
  link: beforeInvert(themeVar('--accent-bright') || '#7aa2ff', '#0b57d0'),
  faint: beforeInvert(themeVar('--text-faint') || '#8a8f98', '#57606a'),
  line: beforeInvert(themeVar('--hud-line') || '#2a2d35', '#d0d7de'),
});

const readOriginals = () => {
  try {
    return JSON.parse(localStorage.getItem(ORIGINAL_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
};

export const prefersOriginal = (sender: string) => readOriginals().includes(sender.toLowerCase());

export const rememberOriginal = (sender: string, original: boolean) => {
  const key = sender.toLowerCase();
  const others = readOriginals().filter((item) => item !== key);
  localStorage.setItem(ORIGINAL_KEY, JSON.stringify(original ? [...others, key].slice(-300) : others));
};

const QUOTE_HEADER = /(wrote|escreveu|escribió|a écrit|schrieb):\s*$/i;

export const splitQuotedText = (text: string) => {
  const lines = text.split(/\r?\n/);
  const firstQuote = lines.findIndex((line) => /^\s*>/.test(line));
  if (firstQuote < 0) return { body: text, quoted: '' };
  let start = firstQuote;
  while (start > 0 && (lines[start - 1].trim() === '' || QUOTE_HEADER.test(lines[start - 1]))) {
    if (QUOTE_HEADER.test(lines[start - 1])) {
      start -= 1;
      break;
    }
    start -= 1;
  }
  const body = lines.slice(0, start).join('\n').trimEnd();
  if (!body.trim()) return { body: text, quoted: '' };
  return { body, quoted: lines.slice(start).join('\n') };
};

const URL_PATTERN = /(https?:\/\/[^\s<>"')\]]+)/g;

export const linkParts = (text: string) =>
  text.split(URL_PATTERN).map((part, index) => ({ text: part, link: index % 2 === 1 }));
