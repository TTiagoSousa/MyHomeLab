import { MailThreadItem } from '../mail.types';
import { MailCursor } from './mailCursor';

export interface AccountThreadPage {
  accountId: string;
  /** As da página que ainda não foram mostradas, da mais recente para a mais antiga. */
  items: MailThreadItem[];
  /** A página do Gmail de onde vêm (null: a primeira). */
  token: string | null;
  /** Quantas desta página já tinham sido mostradas antes. */
  skip: number;
  nextPageToken: string | null;
}

/**
 * Junta as páginas de várias contas por data, até "limit". Pára quando uma conta acaba a
 * página e ainda tem mais: a página seguinte dela pode ter conversas mais recentes do que
 * as que sobram nas outras. O cursor diz a cada conta onde continuar (a mesma página com
 * mais "skip", a seguinte, ou "done").
 */
export function mergeThreadPages(
  pages: AccountThreadPage[],
  limit: number,
): { items: MailThreadItem[]; cursor: MailCursor } {
  const taken = pages.map(() => 0);
  const items: MailThreadItem[] = [];
  while (items.length < limit) {
    let best = -1;
    pages.forEach((page, index) => {
      const head = page.items[taken[index]];
      if (!head) return;
      if (best < 0 || head.date > pages[best].items[taken[best]].date) {
        best = index;
      }
    });
    if (best < 0) break;
    items.push(pages[best].items[taken[best]]);
    taken[best] += 1;
    const page = pages[best];
    if (taken[best] >= page.items.length && page.nextPageToken) break;
  }
  const cursor: MailCursor = {};
  pages.forEach((page, index) => {
    if (taken[index] < page.items.length) {
      cursor[page.accountId] = {
        token: page.token,
        skip: page.skip + taken[index],
      };
    } else {
      cursor[page.accountId] = page.nextPageToken
        ? { token: page.nextPageToken, skip: 0 }
        : 'done';
    }
  });
  return { items, cursor };
}
