import { MailThreadItem, MailThreadPage } from '../mail.types';
import {
  MailboxListCursor,
  PrismaMailboxRepository,
} from '../repositories/prisma/prisma-mailbox-repository';
import { MailAccount } from './gmailAccountsFor';
import { MAIL_PAGE_SIZE, MailThreadQuery } from './listMailThreads';
import { MailboxThreadRow } from './mailboxRows';
import { parseMailSearch } from './parseMailSearch';

/** O cursor da lista guardada leva este prefixo (o da lista do Gmail é outro). */
const PREFIX = 'db.';

export const storedCursor = {
  is: (value: string | undefined | null) => !value || value.startsWith(PREFIX),
  encode: (row: MailboxThreadRow) =>
    PREFIX +
    Buffer.from(
      JSON.stringify({
        date: row.date.toISOString(),
        accountId: row.accountId,
        id: row.id,
      }),
      'utf8',
    ).toString('base64url'),
  decode(value: string | undefined | null): MailboxListCursor | null {
    if (!value?.startsWith(PREFIX)) return null;
    try {
      const parsed = JSON.parse(
        Buffer.from(value.slice(PREFIX.length), 'base64url').toString('utf8'),
      ) as Partial<MailboxListCursor>;
      return parsed.date && parsed.accountId && parsed.id
        ? (parsed as MailboxListCursor)
        : null;
    } catch {
      return null;
    }
  },
};

export const storedThreadItem = (row: MailboxThreadRow): MailThreadItem => ({
  accountId: row.accountId,
  id: row.id,
  subject: row.subject,
  from: row.from,
  fromEmail: row.fromEmail,
  to: row.to,
  snippet: row.snippet,
  date: row.date.toISOString(),
  unread: row.unread,
  starred: row.starred,
  important: row.important,
  hasAttachments: row.hasAttachments,
  labelIds: row.labelIds,
  messageCount: row.messageCount,
});

/**
 * Uma página da lista lida da base (as contas com a cópia pronta). A etiqueta pelo nome
 * e o label: da pesquisa passam a ids de cada conta (uma conta sem essa etiqueta fica de
 * fora). Devolve null quando a pesquisa tem coisas que só o Gmail sabe fazer.
 */
export async function listStoredThreads(
  mailbox: PrismaMailboxRepository,
  accounts: MailAccount[],
  query: MailThreadQuery,
  labelIdsByName: (name: string) => Map<string, string>,
): Promise<MailThreadPage | null> {
  const q = query.q?.trim() ?? '';
  const search = q ? parseMailSearch(q) : null;
  if (q && !search) return null;
  const names = [
    ...(query.labelName ? [query.labelName] : []),
    ...(search?.labelNames ?? []),
  ].map(labelIdsByName);
  const common = [
    ...(!query.labelName && query.labelId && query.labelId !== 'ALL'
      ? [query.labelId]
      : []),
    ...(search?.folders ?? []),
  ];
  const scope = accounts.flatMap((account) => {
    const byName = names.map((map) => map.get(account.id));
    if (byName.some((id) => !id)) return [];
    return [
      {
        accountId: account.id,
        labelIds: [...new Set([...common, ...(byName as string[])])],
      },
    ];
  });
  const rows = await mailbox.listThreads({
    scope,
    search,
    cursor: storedCursor.decode(query.cursor),
    limit: MAIL_PAGE_SIZE + 1,
  });
  const page = rows.slice(0, MAIL_PAGE_SIZE);
  return {
    items: page.map(storedThreadItem),
    cursor:
      rows.length > MAIL_PAGE_SIZE
        ? storedCursor.encode(page[page.length - 1])
        : null,
    errors: [],
  };
}
