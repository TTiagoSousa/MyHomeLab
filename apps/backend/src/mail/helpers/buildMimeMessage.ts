import { randomBytes } from 'node:crypto';
import { parseAddress } from './parseAddress';

export interface MimeFile {
  filename: string;
  mimeType: string;
  data: Buffer;
}

export interface MimeInput {
  from: string;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  text: string;
  html?: string | null;
  inReplyTo?: string;
  references?: string;
  files?: MimeFile[];
  /** Para os testes: a data e o id fixos. */
  date?: Date;
  messageId?: string;
}

const ASCII = /^[\x20-\x7e]*$/;

/** Uma quebra de linha num cabeçalho acrescentava cabeçalhos escondidos (ex.: um Bcc). */
const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim();

/** Um cabeçalho com acentos vai em RFC 2047 (base64 UTF-8). */
const encodeWord = (value: string) =>
  ASCII.test(value)
    ? value
    : `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;

/** Separa "a@x, "Silva, Ana" <b@y>" pelas vírgulas que não estão entre aspas. */
function splitAddresses(value: string): string[] {
  const parts: string[] = [];
  let current = '';
  let quoted = false;
  for (const char of value) {
    if (char === '"') quoted = !quoted;
    if ((char === ',' || char === ';') && !quoted) {
      parts.push(current);
      current = '';
    } else current += char;
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
}

/** Uma lista de endereços pronta para o cabeçalho: os nomes com acentos vão codificados. */
function encodeAddresses(value: string): string {
  return splitAddresses(oneLine(value))
    .map((item) => {
      const { name, email } = parseAddress(item);
      if (name === email) return email;
      const clean = name.replace(/"/g, '');
      return ASCII.test(clean)
        ? `"${clean}" <${email}>`
        : `${encodeWord(clean)} <${email}>`;
    })
    .join(', ');
}

const base64Lines = (data: Buffer) =>
  data.toString('base64').replace(/.{76}/g, '$&\r\n');

const textPart = (type: string, content: string) =>
  [
    `Content-Type: ${type}; charset="UTF-8"`,
    'Content-Transfer-Encoding: base64',
    '',
    base64Lines(Buffer.from(content, 'utf8')),
  ].join('\r\n');

/** O nome do ficheiro: ASCII entre aspas, ou RFC 2231 (filename*) com acentos. */
function fileParams(filename: string, key: 'name' | 'filename'): string {
  const safe = oneLine(filename).replace(/"/g, '');
  if (ASCII.test(safe)) return `${key}="${safe}"`;
  return `${key}*=UTF-8''${encodeURIComponent(safe)}`;
}

const boundary = (kind: string) =>
  `mhl_${kind}_${randomBytes(9).toString('hex')}`;

/** O texto simples em HTML (escapado, com as quebras de linha), para a parte HTML. */
function textToHtml(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  return `<div style="font-family:sans-serif;font-size:14px;line-height:1.5">${escaped.replace(/\r?\n/g, '<br>')}</div>`;
}

/**
 * O email em MIME (RFC 5322): texto e HTML em multipart/alternative e, com anexos,
 * tudo dentro de um multipart/mixed. Devolve os bytes, para o upload do Gmail.
 */
export function buildMimeMessage(input: MimeInput): Buffer {
  const domain = parseAddress(input.from).email.split('@')[1] ?? 'localhost';
  const head = [
    `From: ${encodeAddresses(input.from)}`,
    `To: ${encodeAddresses(input.to)}`,
    ...(input.cc?.trim() ? [`Cc: ${encodeAddresses(input.cc)}`] : []),
    ...(input.bcc?.trim() ? [`Bcc: ${encodeAddresses(input.bcc)}`] : []),
    `Subject: ${encodeWord(oneLine(input.subject))}`,
    `Date: ${(input.date ?? new Date()).toUTCString()}`,
    `Message-ID: ${input.messageId ?? `<mhl.${randomBytes(12).toString('hex')}@${domain}>`}`,
    ...(input.inReplyTo ? [`In-Reply-To: ${oneLine(input.inReplyTo)}`] : []),
    ...(input.references ? [`References: ${oneLine(input.references)}`] : []),
    'MIME-Version: 1.0',
  ];

  const altBoundary = boundary('alt');
  const alternative = [
    `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
    '',
    `--${altBoundary}`,
    textPart('text/plain', input.text),
    `--${altBoundary}`,
    textPart('text/html', input.html ?? textToHtml(input.text)),
    `--${altBoundary}--`,
  ].join('\r\n');

  if (!input.files?.length) {
    return Buffer.from([...head, alternative].join('\r\n'), 'utf8');
  }

  const mixedBoundary = boundary('mixed');
  const body = [
    `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
    '',
    `--${mixedBoundary}`,
    alternative,
    ...input.files.flatMap((file) => [
      `--${mixedBoundary}`,
      `Content-Type: ${oneLine(file.mimeType) || 'application/octet-stream'}; ${fileParams(file.filename, 'name')}`,
      `Content-Disposition: attachment; ${fileParams(file.filename, 'filename')}`,
      'Content-Transfer-Encoding: base64',
      '',
      base64Lines(file.data),
    ]),
    `--${mixedBoundary}--`,
  ].join('\r\n');
  return Buffer.from([...head, body].join('\r\n'), 'utf8');
}
