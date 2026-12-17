import { mapWithLimit } from 'src/utils/concurrency/mapWithLimit';
import { getLabelFull } from '../gmail/mailbox.client';
import { MailLabelCount } from '../mail.types';
import { MailAccount } from './gmailAccountsFor';

/**
 * Os números (por ler e total) de algumas etiquetas, poucas de cada vez (o Gmail limita
 * por segundo). Uma que falhe fica de fora.
 */
export async function countMailLabels(
  accounts: MailAccount[],
  items: { accountId: string; id: string }[],
): Promise<MailLabelCount[]> {
  const tokens = new Map<string, Promise<string>>();
  const tokenFor = (account: MailAccount) => {
    let token = tokens.get(account.id);
    if (!token) {
      token = account.token();
      tokens.set(account.id, token);
    }
    return token;
  };
  const counted = await mapWithLimit(items, 8, async (item) => {
    const account = accounts.find((one) => one.id === item.accountId);
    if (!account) return null;
    try {
      const label = await getLabelFull(await tokenFor(account), item.id);
      return {
        accountId: item.accountId,
        id: item.id,
        threadsTotal: label.threadsTotal ?? 0,
        threadsUnread: label.threadsUnread ?? 0,
      };
    } catch {
      return null;
    }
  });
  return counted.filter((item): item is MailLabelCount => item !== null);
}
