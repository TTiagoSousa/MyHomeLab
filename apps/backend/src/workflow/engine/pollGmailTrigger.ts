import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import {
  getMessageSnippet,
  listMessageRefs,
} from 'src/email-rule/google/gmail-api.client';
import { renderTemplate } from '../helpers/renderTemplate';
import { EmailItem, gmailAccounts, tokenCache } from '../nodes/gmailAccess';
import { WorkflowNode } from '../workflow.types';

/** O que o "Email novo" guarda: os ids já vistos de cada conta. */
export type GmailTriggerState = Record<string, string[]>;

const SEEN_KEEP = 600;
const CHECK_LIMIT = 100;
/** Numa volta, no máximo isto de emails novos (o resto fica para a seguinte); em lote, mais. */
const MAX_NEW = 10;
const MAX_NEW_BATCH = 50;

/**
 * Uma volta do gatilho "Email novo": os emails da pesquisa que ainda não tinha visto. Na
 * primeira volta de uma conta só marca o que já lá está (não dispara pelo passado).
 * Devolve os emails novos, do mais antigo para o mais recente, e o estado a guardar.
 */
export async function pollGmailTrigger(
  accounts: PrismaConnectedAccountRepository,
  userId: string,
  trigger: WorkflowNode,
  state: GmailTriggerState,
): Promise<{ emails: EmailItem[]; state: GmailTriggerState }> {
  const chosen = Array.isArray(trigger.config.accountIds)
    ? trigger.config.accountIds.filter(
        (id): id is string => typeof id === 'string',
      )
    : [];
  const base = renderTemplate(trigger.config.query, {}).trim() || 'in:inbox';
  // Os emails que a própria conta manda não disparam (evita ciclos de respostas automáticas).
  const query = trigger.config.skipOwn === false ? base : `${base} -from:me`;
  const maxNew = trigger.config.batch === true ? MAX_NEW_BATCH : MAX_NEW;
  const token = tokenCache(accounts, userId);
  const next: GmailTriggerState = { ...state };
  const found: EmailItem[] = [];
  for (const account of await gmailAccounts(accounts, userId, chosen)) {
    const access = await token(account.id);
    const refs = await listMessageRefs(
      access,
      `${query} newer_than:2d`,
      CHECK_LIMIT,
    );
    const seen = new Set(state[account.id] ?? []);
    const firstLook = !state[account.id];
    const fresh = firstLook
      ? []
      : refs.filter((ref) => !seen.has(ref.id)).reverse();
    for (const ref of fresh) {
      if (found.length >= maxNew) break;
      const summary = await getMessageSnippet(access, ref.id);
      found.push({
        id: ref.id,
        threadId: ref.threadId,
        accountId: account.id,
        account: account.email,
        ...summary,
      });
      seen.add(ref.id);
    }
    if (firstLook) refs.forEach((ref) => seen.add(ref.id));
    next[account.id] = [...seen].slice(-SEEN_KEEP);
  }
  return { emails: found, state: next };
}
