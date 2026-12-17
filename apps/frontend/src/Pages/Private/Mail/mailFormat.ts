import i18n, { dateLocale } from '../../../i18n';
import type { ComposeDraft, MailMessage, MailThread } from '../../../Hooks/Mail/mailTypes';

export const parseAddress = (value: string) => {
  const match = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(value);
  if (match) return { name: match[1].trim() || match[2].trim(), email: match[2].trim() };
  return { name: value.trim(), email: value.trim() };
};

export const splitAddresses = (value: string) => {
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
};

export const isEmailAddress = (value: string) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(parseAddress(value).email);

const sameDay = (left: Date, right: Date) => left.toDateString() === right.toDateString();

export const formatListDate = (iso: string) => {
  const date = new Date(iso);
  const now = new Date();
  if (sameDay(date, now)) return date.toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) return i18n.t('mail:date.yesterday');
  if (date.getFullYear() === now.getFullYear()) return date.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' });
  return date.toLocaleDateString(dateLocale(), { day: '2-digit', month: '2-digit', year: '2-digit' });
};

export const formatFullDate = (iso: string) =>
  new Date(iso).toLocaleString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export const initialsOf = (name: string) => {
  const words = name.replace(/["'<>@].*$/, '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  return (words.length > 1 ? words[0][0] + words[words.length - 1][0] : words[0].slice(0, 2)).toUpperCase();
};

export const formatSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

const withPrefix = (subject: string, prefix: string) =>
  new RegExp(`^${prefix}:`, 'i').test(subject.trim()) ? subject : `${prefix}: ${subject}`;

const quoted = (message: MailMessage) =>
  `\n\n${i18n.t('mail:compose.quoteHeader', { date: formatFullDate(message.date), from: message.from })}\n${(message.text || message.snippet)
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n')}`;

const own = (address: string, mine: string) => parseAddress(address).email.toLowerCase() === mine.toLowerCase();

export const emptyDraft = (accountId: string): ComposeDraft => ({
  mode: 'new',
  accountId,
  to: [],
  cc: [],
  bcc: [],
  subject: '',
  text: '',
  forwardAttachments: [],
});

export const replyDraft = (thread: MailThread, message: MailMessage, all: boolean): ComposeDraft => {
  const sentByMe = own(message.from, thread.email);
  const primary = sentByMe ? splitAddresses(message.to) : [message.replyTo || message.from];
  const others = all
    ? [...(sentByMe ? [] : splitAddresses(message.to)), ...splitAddresses(message.cc)].filter(
        (address) => !own(address, thread.email) && !primary.some((known) => own(known, parseAddress(address).email)),
      )
    : [];
  return {
    mode: all ? 'replyAll' : 'reply',
    accountId: thread.accountId,
    to: primary,
    cc: others,
    bcc: [],
    subject: withPrefix(message.subject || thread.subject, 'Re'),
    text: quoted(message),
    replyToMessageId: message.id,
    forwardAttachments: [],
  };
};

export const forwardDraft = (thread: MailThread, message: MailMessage): ComposeDraft => ({
  mode: 'forward',
  accountId: thread.accountId,
  to: [],
  cc: [],
  bcc: [],
  subject: withPrefix(message.subject || thread.subject, 'Fwd'),
  text: [
    '',
    '',
    i18n.t('mail:compose.forwardHeader'),
    i18n.t('mail:compose.forwardFrom', { value: message.from }),
    i18n.t('mail:compose.forwardDate', { value: formatFullDate(message.date) }),
    i18n.t('mail:compose.forwardSubject', { value: message.subject }),
    i18n.t('mail:compose.forwardTo', { value: message.to }),
    '',
    message.text || message.snippet,
  ].join('\n'),
  forwardMessageId: message.id,
  forwardAttachments: message.attachments,
});

export const threadKey = (accountId: string, threadId: string) => `${accountId}:${threadId}`;

export const ACCOUNT_TONES = ['var(--accent)', 'var(--stat-positive)', 'var(--stat-attention)', 'var(--danger-color)', 'var(--accent-bright)'];
