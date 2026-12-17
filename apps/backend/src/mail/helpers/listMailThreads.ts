import { mapWithLimit } from 'src/utils/concurrency/mapWithLimit';
import {
  getThread,
  listLabelsFull,
  listThreadIds,
} from '../gmail/mailbox.client';
import { MailThreadPage } from '../mail.types';
import { MailAccount } from './gmailAccountsFor';
import { MailCursor, mailCursor } from './mailCursor';
import { AccountThreadPage, mergeThreadPages } from './mergeThreadPages';
import { toThreadItem } from './toThreadItem';

/** Quantas conversas por página (de cada conta e no total). */
export const MAIL_PAGE_SIZE = 20;

export interface MailThreadQuery {
  /** Uma pasta ou etiqueta (o id do Gmail); "ALL" ou vazio: todo o correio. */
  labelId?: string;
  /** Uma etiqueta dele pelo nome (com várias contas, cada uma tem o seu id). */
  labelName?: string;
  q?: string;
  cursor?: string;
}

/** As etiquetas a pedir ao Gmail nesta conta; null quando a conta não tem a etiqueta. */
async function labelIdsFor(
  token: string,
  query: MailThreadQuery,
): Promise<string[] | null> {
  if (query.labelName) {
    const wanted = query.labelName.toLowerCase();
    const label = (await listLabelsFull(token)).find(
      (item) => item.name.toLowerCase() === wanted,
    );
    return label ? [label.id] : null;
  }
  if (!query.labelId || query.labelId === 'ALL') return [];
  return [query.labelId];
}

/**
 * Uma página da lista: de cada conta, a página do Gmail onde ela vai (com o cabeçalho de
 * cada conversa) e depois tudo junto por data. Uma conta que falhe fica de fora desta
 * página, com o erro, mas guarda a posição no cursor para o «Carregar mais» a tentar outra vez.
 */
export async function listMailThreads(
  accounts: MailAccount[],
  query: MailThreadQuery,
): Promise<MailThreadPage> {
  const cursor = mailCursor.decode(query.cursor);
  const errors: MailThreadPage['errors'] = [];
  const pages: AccountThreadPage[] = [];
  const finished: string[] = [];
  const retry: MailCursor = {};

  await Promise.all(
    accounts.map(async (account) => {
      const position = cursor ? (cursor[account.id] ?? 'done') : null;
      if (position === 'done') {
        finished.push(account.id);
        return;
      }
      const token = position?.token ?? null;
      const skip = position?.skip ?? 0;
      try {
        const access = await account.token();
        const labelIds = await labelIdsFor(access, query);
        if (!labelIds) {
          finished.push(account.id);
          return;
        }
        const listed = await listThreadIds(access, {
          labelIds,
          q: query.q?.trim() ?? '',
          pageToken: token,
          max: MAIL_PAGE_SIZE,
        });
        const threads = await mapWithLimit(listed.ids.slice(skip), 6, (id) =>
          getThread(access, id, 'metadata'),
        );
        pages.push({
          accountId: account.id,
          items: threads
            .map((thread) => toThreadItem(account.id, thread))
            .sort((left, right) => right.date.localeCompare(left.date)),
          token,
          skip,
          nextPageToken: listed.nextPageToken,
        });
      } catch (error) {
        retry[account.id] = { token, skip };
        errors.push({
          accountId: account.id,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }),
  );

  const merged = mergeThreadPages(pages, MAIL_PAGE_SIZE);
  for (const id of finished) merged.cursor[id] = 'done';
  Object.assign(merged.cursor, retry);
  return {
    items: merged.items,
    cursor: mailCursor.encode(merged.cursor),
    errors,
  };
}
