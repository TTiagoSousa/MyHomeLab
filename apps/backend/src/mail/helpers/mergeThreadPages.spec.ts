import { MailThreadItem } from '../mail.types';
import { mailCursor } from './mailCursor';
import { AccountThreadPage, mergeThreadPages } from './mergeThreadPages';

const item = (accountId: string, id: string, date: string): MailThreadItem => ({
  accountId,
  id,
  subject: id,
  from: '',
  fromEmail: '',
  to: '',
  snippet: '',
  date,
  unread: false,
  starred: false,
  important: false,
  hasAttachments: false,
  labelIds: [],
  messageCount: 1,
});

const page = (
  accountId: string,
  dates: string[],
  extra: Partial<AccountThreadPage> = {},
): AccountThreadPage => ({
  accountId,
  items: dates.map((date, index) =>
    item(accountId, `${accountId}${index}`, date),
  ),
  token: null,
  skip: 0,
  nextPageToken: null,
  ...extra,
});

describe('mergeThreadPages', () => {
  it('junta as contas por data, da mais recente para a mais antiga', () => {
    const { items, cursor } = mergeThreadPages(
      [page('a', ['2026-12-05', '2026-12-01']), page('b', ['2026-12-03'])],
      10,
    );
    expect(items.map((thread) => thread.id)).toEqual(['a0', 'b0', 'a1']);
    expect(cursor).toEqual({ a: 'done', b: 'done' });
    expect(mailCursor.encode(cursor)).toBeNull();
  });

  it('no limite, guarda quantas já mostrou da mesma página', () => {
    const { items, cursor } = mergeThreadPages(
      [
        page('a', ['2026-12-05', '2026-12-04', '2026-12-01'], {
          token: 'p2',
          skip: 3,
          nextPageToken: 'p3',
        }),
        page('b', ['2026-12-03']),
      ],
      2,
    );
    expect(items.map((thread) => thread.id)).toEqual(['a0', 'a1']);
    expect(cursor).toEqual({
      a: { token: 'p2', skip: 5 },
      b: { token: null, skip: 0 },
    });
  });

  it('pára quando uma conta acaba a página e ainda tem mais', () => {
    const { items, cursor } = mergeThreadPages(
      [
        page('a', ['2026-12-05'], { nextPageToken: 'next' }),
        page('b', ['2026-12-04', '2026-12-01']),
      ],
      10,
    );
    expect(items.map((thread) => thread.id)).toEqual(['a0']);
    expect(cursor).toEqual({
      a: { token: 'next', skip: 0 },
      b: { token: null, skip: 0 },
    });
  });

  it('o cursor vai e volta como texto', () => {
    const cursor = { a: { token: 'x', skip: 2 }, b: 'done' as const };
    expect(mailCursor.decode(mailCursor.encode(cursor))).toEqual(cursor);
    expect(mailCursor.decode('lixo')).toBeNull();
  });
});
