import { getLabelFull } from '../gmail/mailbox.client';
import { MailAccount } from './gmailAccountsFor';

/** Quantas conversas por ler na entrada, somando as contas (para o número no menu). */
export async function mailUnread(accounts: MailAccount[]): Promise<number> {
  const counts = await Promise.all(
    accounts.map(async (account) =>
      getLabelFull(await account.token(), 'INBOX')
        .then((label) => label.threadsUnread ?? 0)
        .catch(() => 0),
    ),
  );
  return counts.reduce((sum, value) => sum + value, 0);
}
