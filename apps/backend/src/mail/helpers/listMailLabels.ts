import { mapWithLimit } from 'src/utils/concurrency/mapWithLimit';
import {
  GmailLabelFull,
  getLabelFull,
  listLabelsFull,
} from '../gmail/mailbox.client';
import { MailAccountLabels, MailLabel } from '../mail.types';
import { MailAccount } from './gmailAccountsFor';

/** As pastas do Gmail que aparecem no Email, por esta ordem. */
export const MAIL_FOLDERS = [
  'INBOX',
  'STARRED',
  'IMPORTANT',
  'SENT',
  'DRAFT',
  'SPAM',
  'TRASH',
];

const toLabel = (label: GmailLabelFull): MailLabel => ({
  id: label.id,
  name: label.name,
  type: label.type === 'system' ? 'system' : 'user',
  color: label.color?.backgroundColor ?? null,
  textColor: label.color?.textColor ?? null,
  threadsTotal: label.threadsTotal ?? null,
  threadsUnread: label.threadsUnread ?? null,
});

/**
 * As etiquetas de cada conta. A lista do Gmail não traz os números: só se leem os das
 * pastas (sete pedidos por conta); os das etiquetas dele vêm sem números e contam-se à
 * parte (countMailLabels), só as que ele vê. As contas copiadas para a base ("stored")
 * não pedem os números ao Gmail: contam-se na base. Uma conta que falhe vem com o erro e
 * sem etiquetas.
 */
export async function listMailLabels(
  accounts: MailAccount[],
  stored: Set<string> = new Set(),
): Promise<MailAccountLabels[]> {
  return Promise.all(
    accounts.map(async (account) => {
      try {
        const token = await account.token();
        const all = (await listLabelsFull(token)).filter(
          (label) => label.type !== 'system' || MAIL_FOLDERS.includes(label.id),
        );
        const detailed = await mapWithLimit(all, 8, (label) =>
          label.type === 'system' && !stored.has(account.id)
            ? getLabelFull(token, label.id).catch(() => label)
            : Promise.resolve(label),
        );
        const labels = detailed
          .map(toLabel)
          .sort((left, right) =>
            left.type !== right.type
              ? left.type === 'system'
                ? -1
                : 1
              : left.type === 'system'
                ? MAIL_FOLDERS.indexOf(left.id) - MAIL_FOLDERS.indexOf(right.id)
                : left.name.localeCompare(right.name, 'pt'),
          );
        return { accountId: account.id, email: account.email, labels };
      } catch (error) {
        return {
          accountId: account.id,
          email: account.email,
          labels: [],
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }),
  );
}
