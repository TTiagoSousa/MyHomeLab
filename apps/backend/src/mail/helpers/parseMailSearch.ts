/** Uma pesquisa do Email que a base sabe fazer sozinha (sem perguntar ao Gmail). */
export interface MailSearch {
  /** Palavras livres: têm de aparecer todas (no início de uma palavra) no assunto, remetente, destinatários ou texto. */
  words: string[];
  from: string[];
  to: string[];
  subject: string[];
  /** in:/label: — pastas (INBOX, SENT…) e etiquetas dele pelo nome. */
  folders: string[];
  labelNames: string[];
  unread?: boolean;
  starred?: boolean;
  important?: boolean;
  attachments?: boolean;
}

const FOLDERS: Record<string, string> = {
  inbox: 'INBOX',
  sent: 'SENT',
  drafts: 'DRAFT',
  draft: 'DRAFT',
  spam: 'SPAM',
  trash: 'TRASH',
  starred: 'STARRED',
  important: 'IMPORTANT',
};

/** As palavras de um texto (letras e números), para o tsquery. */
export const searchWords = (value: string) =>
  value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * A pesquisa do Gmail que a base consegue responder: palavras e frases, from:, to:,
 * subject:, in:, label:, is:unread/read/starred/important e has:attachment. Com outra
 * coisa (OR, -, parênteses, datas, tamanhos…) devolve null e a pesquisa vai ao Gmail.
 */
export function parseMailSearch(query: string): MailSearch | null {
  const search: MailSearch = {
    words: [],
    from: [],
    to: [],
    subject: [],
    folders: [],
    labelNames: [],
  };
  const tokens = query.match(/(?:[^\s"]+:)?"[^"]*"|\S+/g) ?? [];
  for (const token of tokens) {
    if (
      /^(OR|AND)$/.test(token) ||
      /^[-+({]/.test(token) ||
      /[)}]$/.test(token)
    ) {
      return null;
    }
    const colon = token.indexOf(':');
    const key = colon > 0 ? token.slice(0, colon).toLowerCase() : '';
    const raw = (colon > 0 ? token.slice(colon + 1) : token)
      .replace(/"/g, '')
      .trim();
    if (!key) {
      search.words.push(...searchWords(raw));
      continue;
    }
    if (!raw) return null;
    const value = raw.toLowerCase();
    if (key === 'from' || key === 'to' || key === 'subject') {
      search[key].push(value);
    } else if (key === 'in' && FOLDERS[value]) {
      search.folders.push(FOLDERS[value]);
    } else if (key === 'in' && value === 'anywhere') {
      continue;
    } else if (key === 'label') {
      search.labelNames.push(raw);
    } else if (key === 'is' && (value === 'unread' || value === 'read')) {
      search.unread = value === 'unread';
    } else if (key === 'is' && value === 'starred') {
      search.starred = true;
    } else if (key === 'is' && value === 'important') {
      search.important = true;
    } else if (key === 'has' && value === 'attachment') {
      search.attachments = true;
    } else {
      return null;
    }
  }
  return search;
}
