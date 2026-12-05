import {
  getThreadMessages,
  loadLabelCache,
} from 'src/email-rule/google/gmail-api.client';
import {
  deleteDraft,
  deleteLabel,
  getDraft,
  getFullMessage,
  getLabel,
  getThreadOverview,
  listDrafts,
  listThreadRefs,
} from 'src/email-rule/google/gmail-message.client';
import { mapWithLimit } from 'src/utils/concurrency/mapWithLimit';
import { renderTemplate } from '../helpers/renderTemplate';
import {
  NO_REPLY_PORT,
  NodeResult,
  REPLIED_PORT,
  asText,
} from '../workflow.types';
import { NodeContext, configList, configText } from './nodeContext';
import { gmailAccounts, messageTargets, tokenCache } from './gmailAccess';
import { compose, gmailMax, gmailScopeQuery, targets } from './runGmail';

/** As conversas, os rascunhos, as etiquetas e o "Enviar e esperar pela resposta". */

const CONCURRENCY = 5;
const MAX_THREAD_MESSAGES = 20;
/** De quanto em quanto tempo o "Enviar e esperar" volta a ver se já responderam. */
const CHECK_MINUTES = 2;

const render = (context: NodeContext, key: string) =>
  renderTemplate(configText(context, key), context.outputs).trim();

const accountsOf = (context: NodeContext) =>
  gmailAccounts(
    context.deps.accounts,
    context.userId,
    configList(context, 'accountIds'),
  );

export async function readThreads(context: NodeContext): Promise<NodeResult> {
  const token = tokenCache(context.deps.accounts, context.userId);
  const query = gmailScopeQuery(context);
  const max = gmailMax(context, 20);
  const threads: Record<string, unknown>[] = [];
  for (const account of await accountsOf(context)) {
    const access = await token(account.id);
    const refs = await listThreadRefs(access, query, max);
    const found = await mapWithLimit(refs, CONCURRENCY, async (ref) => {
      const overview = await getThreadOverview(access, ref.id);
      return {
        id: overview.messageIds.at(-1) ?? ref.id,
        threadId: ref.id,
        accountId: account.id,
        account: account.email,
        subject: overview.subject,
        from: overview.from,
        date: overview.date,
        count: overview.count,
        snippet: ref.snippet,
      };
    });
    threads.push(...found);
  }
  return {
    output: {
      count: threads.length,
      threads,
      text: threads
        .map(
          (thread, index) =>
            `${index + 1}. [${asText(thread.account)}] ${asText(thread.subject)} (${asText(thread.count)} mensagens, a última de ${asText(thread.from)})`,
        )
        .join('\n'),
      query,
    },
    summary: `${threads.length} conversas`,
  };
}

export async function readThread(context: NodeContext): Promise<NodeResult> {
  const token = tokenCache(context.deps.accounts, context.userId);
  const target = targets(context, 'threadId')[0];
  const access = await token(target.accountId);
  const overview = await getThreadOverview(access, target.id);
  const messages = await mapWithLimit(
    overview.messageIds.slice(-MAX_THREAD_MESSAGES),
    CONCURRENCY,
    async (id) => {
      const message = await getFullMessage(access, id);
      return {
        id,
        from: message.from,
        date: message.date,
        text: message.text.slice(0, 4000),
      };
    },
  );
  const last = messages.at(-1);
  return {
    output: {
      threadId: overview.id,
      accountId: target.accountId,
      id: last?.id ?? '',
      subject: overview.subject,
      from: last?.from ?? '',
      count: overview.count,
      messages,
      text: messages
        .map(
          (message) => `De: ${message.from} (${message.date})\n${message.text}`,
        )
        .join('\n\n---\n\n'),
    },
    summary: `"${overview.subject.slice(0, 80)}" · ${overview.count} mensagens`,
  };
}

export async function readDrafts(context: NodeContext): Promise<NodeResult> {
  const token = tokenCache(context.deps.accounts, context.userId);
  const max = gmailMax(context, 20);
  const drafts: Record<string, unknown>[] = [];
  for (const account of await accountsOf(context)) {
    const access = await token(account.id);
    const refs = await listDrafts(access, max);
    const found = await mapWithLimit(refs, CONCURRENCY, async (ref) => {
      const message = await getFullMessage(access, ref.messageId);
      return {
        draftId: ref.id,
        id: message.id,
        threadId: message.threadId,
        accountId: account.id,
        account: account.email,
        to: message.to,
        subject: message.subject,
        snippet: message.text.slice(0, 200),
        text: message.text.slice(0, 4000),
      };
    });
    drafts.push(...found);
  }
  return {
    output: {
      count: drafts.length,
      drafts,
      text: drafts
        .map(
          (draft, index) =>
            `${index + 1}. [${asText(draft.account)}] Para: ${asText(draft.to)}\nAssunto: ${asText(draft.subject)}`,
        )
        .join('\n\n'),
    },
    summary: `${drafts.length} rascunhos`,
  };
}

function draftTargets(context: NodeContext) {
  const chosen = configList(context, 'accountIds');
  const list = messageTargets(
    render(context, 'drafts'),
    chosen[0] ?? null,
    'draftId',
  );
  if (!list.length) {
    throw new Error(
      'Não há rascunhos para isto: escolhe no campo "Rascunhos" um dado de um passo anterior (ex.: o draftId de um "Criar um rascunho").',
    );
  }
  return list.slice(0, 100);
}

export async function readDraft(context: NodeContext): Promise<NodeResult> {
  const token = tokenCache(context.deps.accounts, context.userId);
  const target = draftTargets(context)[0];
  const access = await token(target.accountId);
  const draft = await getDraft(access, target.id);
  if (!draft) throw new Error('Esse rascunho já não existe.');
  const message = await getFullMessage(access, draft.messageId);
  return {
    output: {
      ...message,
      draftId: target.id,
      accountId: target.accountId,
      text: message.text.slice(0, 20_000),
    },
    summary: `rascunho "${message.subject.slice(0, 80)}" para ${message.to}`,
  };
}

export async function deleteDrafts(context: NodeContext): Promise<NodeResult> {
  const token = tokenCache(context.deps.accounts, context.userId);
  const list = draftTargets(context);
  await mapWithLimit(list, CONCURRENCY, async (target) =>
    deleteDraft(await token(target.accountId), target.id),
  );
  return {
    output: { changed: list.length, ids: list.map((target) => target.id) },
    summary: `${list.length} rascunhos apagados`,
  };
}

/** O id da etiqueta (só as criadas por ele) em cada conta escolhida; as que não a têm ficam de fora. */
async function labelIds(context: NodeContext) {
  const name = render(context, 'label');
  if (!name) throw new Error('Escreve a etiqueta (ex.: "Faturas/2026").');
  const token = tokenCache(context.deps.accounts, context.userId);
  const found: { account: string; accessToken: string; id: string }[] = [];
  for (const account of await accountsOf(context)) {
    const access = await token(account.id);
    const id = (await loadLabelCache(access)).get(name.toLowerCase());
    if (id?.startsWith('Label_')) {
      found.push({ account: account.email, accessToken: access, id });
    }
  }
  if (!found.length) {
    throw new Error(
      `A etiqueta "${name}" não existe nas contas escolhidas (as do sistema, como a Caixa de entrada, não contam).`,
    );
  }
  return { name, found };
}

export async function labelDetails(context: NodeContext): Promise<NodeResult> {
  const { name, found } = await labelIds(context);
  const labels = await mapWithLimit(found, CONCURRENCY, async (entry) => ({
    account: entry.account,
    ...(await getLabel(entry.accessToken, entry.id)),
  }));
  const total = labels.reduce((sum, label) => sum + label.messagesTotal, 0);
  const unread = labels.reduce((sum, label) => sum + label.messagesUnread, 0);
  return {
    output: { name, messagesTotal: total, messagesUnread: unread, labels },
    summary: `"${name}": ${total} emails, ${unread} por ler`,
  };
}

export async function removeLabel(context: NodeContext): Promise<NodeResult> {
  const { name, found } = await labelIds(context);
  for (const entry of found) await deleteLabel(entry.accessToken, entry.id);
  return {
    output: { label: name, deleted: found.length },
    summary: `etiqueta "${name}" apagada em ${found.length} contas`,
  };
}

/** Quantas horas o "Enviar e esperar" espera pela resposta (1 a 720, por omissão 24). */
export const replyWaitHours = (config: Record<string, unknown>) =>
  Math.min(720, Math.max(1, Math.round(Number(config.waitHours) || 24)));

const nextCheck = (deadline: Date) =>
  new Date(Math.min(deadline.getTime(), Date.now() + CHECK_MINUTES * 60_000));

const lisbon = (date: Date) =>
  date.toLocaleString('pt-PT', {
    timeZone: 'Europe/Lisbon',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

/** Envia e deixa a execução parada; o motor volta cá (`resumeSendAndWait`) de 2 em 2 minutos. */
export async function sendAndWait(context: NodeContext): Promise<NodeResult> {
  const sent = await compose(context, true);
  const deadline = new Date(
    Date.now() + replyWaitHours(context.node.config) * 3_600_000,
  );
  return {
    output: {
      ...sent.output,
      replied: false,
      deadline: deadline.toISOString(),
    },
    summary: `${sent.summary} · à espera da resposta até ${lisbon(deadline)}`,
    waitUntil: nextCheck(deadline),
  };
}

/**
 * Uma volta da espera: há uma mensagem na conversa, depois da enviada, que não é dele
 * (sem SENT nem DRAFT)? Segue por "respondeu" com ela; passado o prazo, por "semResposta";
 * senão espera mais. Um erro do Gmail não acaba a espera: tenta outra vez na volta seguinte.
 */
export async function resumeSendAndWait(
  context: NodeContext,
  saved: Record<string, unknown>,
  summary: string,
): Promise<NodeResult> {
  const deadline = new Date(asText(saved.deadline));
  const expired =
    Number.isNaN(deadline.getTime()) || Date.now() >= deadline.getTime();
  try {
    const access = await tokenCache(
      context.deps.accounts,
      context.userId,
    )(asText(saved.accountId));
    const messages = await getThreadMessages(access, asText(saved.threadId));
    const start = messages.findIndex((message) => message.id === saved.id);
    const reply = messages
      .slice(start + 1)
      .find(
        (message) =>
          !message.labelIds.includes('SENT') &&
          !message.labelIds.includes('DRAFT'),
      );
    if (reply) {
      const message = await getFullMessage(access, reply.id);
      const answer = {
        id: message.id,
        threadId: message.threadId,
        accountId: asText(saved.accountId),
        from: message.from,
        subject: message.subject,
        date: message.date,
        text: message.text.slice(0, 20_000),
      };
      return {
        output: { ...saved, replied: true, reply: answer, email: answer },
        port: REPLIED_PORT,
        summary: `respondeu ${message.from}`,
      };
    }
  } catch (error) {
    if (!expired) {
      return {
        output: saved,
        summary: `${summary.split(' · ')[0]} · erro ao ver a resposta (tenta outra vez): ${error instanceof Error ? error.message.slice(0, 200) : 'erro'}`,
        waitUntil: nextCheck(deadline),
      };
    }
  }
  if (expired) {
    return {
      output: { ...saved, replied: false },
      port: NO_REPLY_PORT,
      summary: 'sem resposta até ao prazo',
    };
  }
  return { output: saved, summary, waitUntil: nextCheck(deadline) };
}
