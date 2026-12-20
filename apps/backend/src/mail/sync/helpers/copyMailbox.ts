import {
  MAIL_BATCH_SIZE,
  batchGetMessages,
  getMailProfile,
  listAllMessageIds,
} from '../../gmail/mailbox-sync.client';
import { MailAccount } from '../../helpers/gmailAccountsFor';
import { toMailboxMessage } from '../../helpers/mailboxRows';
import { PrismaMailboxRepository } from '../../repositories/prisma/prisma-mailbox-repository';

/**
 * O tempo mínimo entre lotes: um lote de 20 mensagens gasta 100 unidades da quota do
 * Gmail por utilizador e por minuto, que é partilhada com tudo o resto que usa essa conta
 * (a lista do Email, as regras, outra instância do MyHomeLab ligada à mesma conta). A 4 s
 * fica em ~1500 por minuto (cerca de 300 mensagens), com muita folga. Se mesmo assim
 * passar, a volta pára com o erro e a conta espera uns minutos (MailboxSyncService).
 */
const BATCH_INTERVAL_MS = 4_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * A primeira cópia da conta: todas as mensagens (com o lixo e o spam), inteiras, da mais
 * recente para a mais antiga, 500 ids de cada vez. O historyId fica guardado antes de
 * começar, para as mudanças feitas entretanto chegarem depois pelo histórico. Retoma na
 * página onde ficou (as mensagens já guardadas saltam-se). Devolve true quando acabou,
 * false quando parou a meio (o backend a desligar).
 */
export async function copyMailbox(
  account: MailAccount,
  mailbox: PrismaMailboxRepository,
  stopped: () => boolean,
): Promise<boolean> {
  let sync = await mailbox.findSync(account.id);
  if (!sync?.historyId) {
    const profile = await getMailProfile(await account.token());
    sync = await mailbox.saveSync(account.id, {
      historyId: profile.historyId,
      total: profile.messagesTotal,
      pageToken: null,
      copied: 0,
      ready: false,
      error: null,
    });
  }
  let pageToken = sync.pageToken;
  for (;;) {
    if (stopped()) return false;
    const page = await listAllMessageIds(await account.token(), pageToken);
    const stored = await mailbox.existingIds(account.id, page.ids);
    const missing = page.ids.filter((id) => !stored.has(id));
    for (let start = 0; start < missing.length; start += MAIL_BATCH_SIZE) {
      if (stopped()) return false;
      const began = Date.now();
      const { messages } = await batchGetMessages(
        await account.token(),
        missing.slice(start, start + MAIL_BATCH_SIZE),
      );
      const rows = messages.map((message) =>
        toMailboxMessage(account.id, message),
      );
      const threadIds = await mailbox.saveMessages(account.id, rows);
      await mailbox.rebuildThreads(account.id, threadIds);
      await mailbox.saveSync(account.id, {
        copied: await mailbox.countMessages(account.id),
        error: null,
      });
      const wait = BATCH_INTERVAL_MS - (Date.now() - began);
      if (wait > 0) await sleep(wait);
    }
    pageToken = page.nextPageToken;
    await mailbox.saveSync(account.id, {
      pageToken,
      copied: await mailbox.countMessages(account.id),
      ...(pageToken ? {} : { ready: true, syncedAt: new Date() }),
    });
    if (!pageToken) return true;
  }
}
