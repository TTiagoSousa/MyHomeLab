export interface ListItem {
  marker: string;
  ordered: boolean;
  indent: number;
  text: string;
}

export type MarkdownBlock =
  | { type: 'code'; text: string }
  | { type: 'heading'; level: number; text: string }
  | { type: 'list'; items: ListItem[] }
  | { type: 'quote'; text: string }
  | { type: 'table'; rows: string[][] }
  | { type: 'rule' }
  | { type: 'paragraph'; text: string };

const FENCE = /^\s*(```|~~~)/;
const HEADING = /^\s*(#{1,6})\s+(.*)$/;
const RULE = /^\s*(-{3,}|\*{3,}|_{3,})\s*$/;
const QUOTE = /^\s*>\s?(.*)$/;
const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const TABLE = /^\s*\|/;
const SEPARATOR_CELL = /^:?-{2,}:?$/;

const isStructural = (line: string) =>
  FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || ITEM.test(line) || TABLE.test(line);

const tableCells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());

export const parseMarkdown = (source: string): MarkdownBlock[] => {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    if (!line.trim()) {
      index++;
      continue;
    }

    if (FENCE.test(line)) {
      const code: string[] = [];
      index++;
      while (index < lines.length && !FENCE.test(lines[index])) code.push(lines[index++]);
      index++;
      blocks.push({ type: 'code', text: code.join('\n') });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] });
      index++;
      continue;
    }

    if (RULE.test(line)) {
      blocks.push({ type: 'rule' });
      index++;
      continue;
    }

    if (TABLE.test(line)) {
      const rows: string[][] = [];
      while (index < lines.length && TABLE.test(lines[index])) {
        const cells = tableCells(lines[index++]);
        if (!cells.every((cell) => SEPARATOR_CELL.test(cell))) rows.push(cells);
      }
      blocks.push({ type: 'table', rows });
      continue;
    }

    if (QUOTE.test(line)) {
      const quoted: string[] = [];
      while (index < lines.length && QUOTE.test(lines[index])) quoted.push(QUOTE.exec(lines[index++])?.[1] ?? '');
      blocks.push({ type: 'quote', text: quoted.join('\n') });
      continue;
    }

    if (ITEM.test(line)) {
      const items: ListItem[] = [];
      while (index < lines.length) {
        const current = lines[index];
        const item = ITEM.exec(current);
        if (item) {
          const ordered = /\d/.test(item[2]);
          items.push({ marker: ordered ? item[2] : '•', ordered, indent: Math.floor(item[1].length / 2), text: item[3] });
          index++;
          continue;
        }
        if (current.trim() && /^\s{2,}/.test(current) && items.length && !isStructural(current)) {
          items[items.length - 1].text += `\n${current.trim()}`;
          index++;
          continue;
        }
        break;
      }
      blocks.push({ type: 'list', items });
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length && lines[index].trim() && !isStructural(lines[index])) paragraph.push(lines[index++].trim());
    blocks.push({ type: 'paragraph', text: paragraph.join('\n') });
  }

  return blocks;
};

export type InlinePart =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string }
  | { type: 'link'; text: string; url: string };

const INLINE =
  /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*|__[^_\n]+?__)|(\[[^\]\n]+\]\((?:https?:\/\/|mailto:)[^)\s]+\))|(https?:\/\/[^\s<>()]+)|(^|[^\w*])\*([^*\s](?:[^*\n]*[^*\s])?)\*(?![\w*])/g;

const TRAILING_PUNCTUATION = /[.,;:!?'")\]]+$/;

export const parseInline = (text: string): InlinePart[] => {
  const parts: InlinePart[] = [];
  let last = 0;
  const pushText = (value: string) => {
    if (value) parts.push({ type: 'text', text: value });
  };

  for (const match of text.matchAll(INLINE)) {
    const start = match.index ?? 0;
    pushText(text.slice(last, start));
    last = start + match[0].length;
    const [whole, code, bold, link, url, italicPrefix, italic] = match;

    if (code) parts.push({ type: 'code', text: code.slice(1, -1) });
    else if (bold) parts.push({ type: 'bold', text: bold.slice(2, -2) });
    else if (link) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(link);
      parts.push({ type: 'link', text: linkMatch?.[1] ?? link, url: linkMatch?.[2] ?? link });
    } else if (url) {
      const trailing = TRAILING_PUNCTUATION.exec(url)?.[0] ?? '';
      const clean = trailing ? url.slice(0, -trailing.length) : url;
      parts.push({ type: 'link', text: clean, url: clean });
      pushText(trailing);
    } else if (italic !== undefined) {
      pushText(italicPrefix ?? '');
      parts.push({ type: 'italic', text: italic });
    } else pushText(whole);
  }

  pushText(text.slice(last));
  return parts;
};
