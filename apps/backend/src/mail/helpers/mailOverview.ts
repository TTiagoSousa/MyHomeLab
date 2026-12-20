import { lisbonInstant, lisbonToday } from 'src/utils/lisbonTime';
import { countThreads } from '../gmail/mailbox.client';
import { MailAccountLabels, MailOverview } from '../mail.types';
import { MailAccount } from './gmailAccountsFor';

/** A meia-noite de hoje em Portugal (o início do "hoje" do Email). */
export const mailTodayStart = () => lisbonInstant(lisbonToday());

/**
 * Os números do topo do Email: por ler na entrada, recebidos hoje (desde a meia-noite de
 * Portugal), com estrela e as etiquetas dele com mais por ler. Os das etiquetas vêm da
 * lista que já foi lida (só as que já foram contadas); só o "hoje" pergunta ao Gmail, nas
 * contas que não estão copiadas na base (as copiadas chegam contadas em "storedToday").
 */
export async function mailOverview(
  accounts: MailAccount[],
  labels: MailAccountLabels[],
  storedToday = 0,
): Promise<MailOverview> {
  const since = Math.floor(mailTodayStart().getTime() / 1000);
  const today = await Promise.all(
    accounts.map(async (account) =>
      countThreads(await account.token(), `in:inbox after:${since}`).catch(
        () => 0,
      ),
    ),
  );
  const count = (id: string, field: 'threadsUnread' | 'threadsTotal') =>
    labels.reduce(
      (sum, item) =>
        sum + (item.labels.find((label) => label.id === id)?.[field] ?? 0),
      0,
    );
  return {
    unread: count('INBOX', 'threadsUnread'),
    today: today.reduce((sum, value) => sum + value, storedToday),
    starred: count('STARRED', 'threadsTotal'),
    labels: labels
      .flatMap((item) =>
        item.labels
          .filter(
            (label) => label.type === 'user' && (label.threadsUnread ?? 0) > 0,
          )
          .map((label) => ({
            accountId: item.accountId,
            id: label.id,
            name: label.name,
            color: label.color,
            unread: label.threadsUnread ?? 0,
          })),
      )
      .sort((left, right) => right.unread - left.unread)
      .slice(0, 5),
  };
}
