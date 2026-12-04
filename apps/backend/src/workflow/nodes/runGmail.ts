import { LabelMode } from 'src/generated/prisma/client/client';
import {
  createLabel,
  getMessageSnippet,
  listLabels,
  listMessageRefs,
  loadLabelCache,
  modifyMessage,
  resolveLabelIds,
} from 'src/email-rule/google/gmail-api.client';
import {
  buildRawEmail,
  createDraft,
  getFullMessage,
  sendDraft,
  trashMessage,
} from 'src/email-rule/google/gmail-message.client';
import { mapWithLimit } from 'src/utils/concurrency/mapWithLimit';
import { lisbonToday } from 'src/utils/lisbonTime';
import { renderTemplate } from '../helpers/renderTemplate';
import {
  GMAIL_OPERATIONS,
  GmailOperation,
  NodeResult,
} from '../workflow.types';
import { NodeContext, NodeRunner, configList, configText } from './nodeContext';
import {
  EmailItem,
  gmailAccounts,
  messageTargets,
  tokenCache,
} from './gmailAccess';

const MAX_LIMIT = 100;
// O Gmail conta a quota por segundo: 5 pedidos de cada vez (como no resumo de hoje).
const CONCURRENCY = 5;
const MAX_TARGETS = 200;

const render = (context: NodeContext, key: string) =>
  renderTemplate(configText(context, key), context.outputs).trim();

/** A pesquisa do Gmail para o que ele escolheu ler. */
const gmailQuery = (scope: string, custom: string) => {
  if (scope === 'unread') return 'in:inbox is:unread';
  if (scope === 'inbox') return 'in:inbox';
  if (scope === 'query' && custom.trim()) return custom.trim();
  return `in:inbox after:${lisbonToday().replaceAll('-', '/')}`;
};

const emailsText = (emails: EmailItem[]) =>
  emails.length
    ? emails
        .map(
          (email, index) =>
            `${index + 1}. [${email.account}] De: ${email.from}\nAssunto: ${email.subject}\n${email.text ? `Texto: ${email.text.slice(0, 3000)}` : `Prévia: ${email.snippet}`}`,
        )
        .join('\n\n')
    : 'Sem emails.';

async function readMany(context: NodeContext): Promise<NodeResult> {
  const { accounts } = context.deps;
  const all = await gmailAccounts(
    accounts,
    context.userId,
    configList(context, 'accountIds'),
  );
  const limit = Math.min(
    MAX_LIMIT,
    Math.max(1, Number(context.node.config.max) || 40),
  );
  const query = gmailQuery(
    configText(context, 'scope'),
    renderTemplate(configText(context, 'query'), context.outputs),
  );
  const full = context.node.config.full === true;
  const token = tokenCache(accounts, context.userId);
  const emails: EmailItem[] = [];
  const perAccount: string[] = [];
  for (const account of all) {
    const access = await token(account.id);
    const refs = await listMessageRefs(access, query, limit);
    const found = await mapWithLimit(refs, CONCURRENCY, async (ref) => {
      if (full) {
        const message = await getFullMessage(access, ref.id);
        return {
          id: ref.id,
          threadId: ref.threadId,
          accountId: account.id,
          account: account.email,
          from: message.from,
          subject: message.subject,
          snippet: message.text.slice(0, 200),
          text: message.text.slice(0, 8000),
          date: message.date,
        };
      }
      const summary = await getMessageSnippet(access, ref.id);
      return {
        id: ref.id,
        threadId: ref.threadId,
        accountId: account.id,
        account: account.email,
        ...summary,
      };
    });
    emails.push(...found);
    perAccount.push(`${account.email} ${found.length}`);
  }
  return {
    output: { count: emails.length, emails, text: emailsText(emails), query },
    summary: `${emails.length} emails (${perAccount.join(', ')})`,
  };
}

/** Os emails escolhidos no campo "Emails", com a conta de cada um. */
function targets(context: NodeContext) {
  const chosen = configList(context, 'accountIds');
  const list = messageTargets(render(context, 'messages'), chosen[0] ?? null);
  if (!list.length) {
    throw new Error(
      'Não há emails para isto: escolhe no campo "Emails" um dado de um passo anterior (ex.: o email do gatilho).',
    );
  }
  return list.slice(0, MAX_TARGETS);
}

async function modifyMany(
  context: NodeContext,
  label: string,
  changes: (labelIds: (accountId: string) => Promise<string[]>) => Promise<{
    add?: (accountId: string) => Promise<string[]>;
    remove?: (accountId: string) => Promise<string[]>;
  }>,
): Promise<NodeResult> {
  const token = tokenCache(context.deps.accounts, context.userId);
  const list = targets(context);
  const labelCaches = new Map<string, Promise<Map<string, string>>>();
  const labelIds = async (accountId: string) => {
    const path = render(context, 'label');
    if (!path) throw new Error('Escreve a etiqueta (ex.: "Faturas/2026").');
    if (!labelCaches.has(accountId)) {
      labelCaches.set(accountId, token(accountId).then(loadLabelCache));
    }
    return resolveLabelIds(
      await token(accountId),
      path,
      LabelMode.LEAF_ONLY,
      await labelCaches.get(accountId)!,
    );
  };
  const plan = await changes(labelIds);
  await mapWithLimit(list, CONCURRENCY, async (target) => {
    await modifyMessage(await token(target.accountId), target.id, {
      addLabelIds: plan.add ? await plan.add(target.accountId) : undefined,
      removeLabelIds: plan.remove
        ? await plan.remove(target.accountId)
        : undefined,
    });
  });
  return {
    output: { changed: list.length, ids: list.map((target) => target.id) },
    summary: `${label}: ${list.length} emails`,
  };
}

/** A conta de onde se envia: a escolhida no nó, ou a única que há. */
async function sendingAccount(context: NodeContext) {
  const chosen = configList(context, 'accountIds');
  const all = await gmailAccounts(
    context.deps.accounts,
    context.userId,
    chosen,
  );
  return all[0];
}

/** Por omissão, cada workflow manda no máximo isto de emails por dia (0 = sem limite). */
const DEFAULT_SENDS_PER_DAY = 30;

/**
 * O travão dos envios: conta os emails que este workflow mandou (ou deixou em rascunho)
 * nas últimas 24 h — um ciclo de respostas automáticas pára aqui.
 */
async function checkSendLimit(context: NodeContext) {
  if (context.runId === 'teste') return;
  const raw = Number(context.workflow.settings.maxSendsPerDay);
  const limit = Number.isFinite(raw) && raw >= 0 ? raw : DEFAULT_SENDS_PER_DAY;
  if (!limit) return;
  const sent = await context.deps.prisma.workflowRunStep.count({
    where: {
      run: { workflowId: context.workflow.id },
      nodeType: 'gmail',
      status: 'DONE',
      finishedAt: { gte: new Date(Date.now() - 24 * 60 * 60_000) },
      OR: [
        { summary: { startsWith: 'enviado para' } },
        { summary: { startsWith: 'rascunho para' } },
      ],
    },
  });
  if (sent >= limit) {
    throw new Error(
      `Este workflow já mandou ${sent} emails nas últimas 24 h (o limite é ${limit}). Muda o limite nas definições do workflow se for preciso.`,
    );
  }
}

async function compose(
  context: NodeContext,
  send: boolean,
): Promise<NodeResult> {
  await checkSendLimit(context);
  const token = tokenCache(context.deps.accounts, context.userId);
  const replying = configText(context, 'operation') === 'message.reply';
  let account = await sendingAccount(context);
  let threadId: string | undefined;
  let to = render(context, 'to');
  let subject = render(context, 'subject');
  let inReplyTo: string | undefined;
  let references: string | undefined;
  if (replying) {
    const target = targets(context)[0];
    const original = await getFullMessage(
      await token(target.accountId),
      target.id,
    );
    account = (
      await gmailAccounts(context.deps.accounts, context.userId, [
        target.accountId,
      ])
    )[0];
    threadId = original.threadId;
    to = to || original.replyTo || original.from;
    subject =
      subject ||
      (/^re:/i.test(original.subject)
        ? original.subject
        : `Re: ${original.subject}`);
    inReplyTo = original.messageId;
    references = [original.references, original.messageId]
      .filter(Boolean)
      .join(' ');
  }
  const text = render(context, 'text');
  if (!to) throw new Error('Escreve para quem vai o email.');
  if (!text) throw new Error('Escreve o texto do email.');
  const raw = buildRawEmail({
    to,
    cc: render(context, 'cc') || undefined,
    subject: subject || '(sem assunto)',
    text,
    inReplyTo,
    references,
  });
  const access = await token(account.id);
  const draft = await createDraft(access, raw, threadId);
  if (!send) {
    return {
      output: {
        draftId: draft.id,
        threadId: draft.threadId,
        to,
        subject,
        account: account.email,
      },
      summary: `rascunho para ${to} em ${account.email}`,
    };
  }
  const sent = await sendDraft(access, draft.id);
  return {
    output: {
      id: sent.id,
      threadId: sent.threadId,
      to,
      subject,
      account: account.email,
    },
    summary: `enviado para ${to} de ${account.email}`,
  };
}

async function labels(
  context: NodeContext,
  create: boolean,
): Promise<NodeResult> {
  const token = tokenCache(context.deps.accounts, context.userId);
  const all = await gmailAccounts(
    context.deps.accounts,
    context.userId,
    configList(context, 'accountIds'),
  );
  if (create) {
    const name = render(context, 'label');
    if (!name) throw new Error('Escreve o nome da etiqueta.');
    for (const account of all) {
      await createLabel(await token(account.id), name).catch(
        (error: unknown) => {
          if (!(
            error instanceof Error && error.name === 'GmailLabelConflictError'
          ))
            throw error;
        },
      );
    }
    return {
      output: { label: name },
      summary: `etiqueta "${name}" em ${all.length} contas`,
    };
  }
  const found: { account: string; name: string; id: string }[] = [];
  for (const account of all) {
    for (const label of await listLabels(await token(account.id))) {
      if (!label.id.startsWith('Label_')) continue;
      found.push({ account: account.email, name: label.name, id: label.id });
    }
  }
  return {
    output: {
      count: found.length,
      labels: found,
      text: found.map((label) => `${label.account}: ${label.name}`).join('\n'),
    },
    summary: `${found.length} etiquetas`,
  };
}

/** "Gmail": a operação escolhida, como no n8n; as que leem não mudam nada. */
export const runGmail: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') as GmailOperation;
  if (!(operation in GMAIL_OPERATIONS)) {
    throw new Error(`Escolhe a operação do Gmail ("${operation}" não existe).`);
  }
  const label = GMAIL_OPERATIONS[operation].label;
  switch (operation) {
    case 'message.getMany':
      return readMany(context);
    case 'message.get': {
      const token = tokenCache(context.deps.accounts, context.userId);
      const target = targets(context)[0];
      const message = await getFullMessage(
        await token(target.accountId),
        target.id,
      );
      return {
        output: {
          ...message,
          accountId: target.accountId,
          text: message.text.slice(0, 20_000),
        },
        summary: `"${message.subject.slice(0, 80)}" de ${message.from}`,
      };
    }
    case 'message.send':
      return compose(context, true);
    case 'message.reply':
      return compose(context, true);
    case 'draft.create':
      return compose(context, false);
    case 'message.addLabel':
      return modifyMany(context, label, (ids) => Promise.resolve({ add: ids }));
    case 'message.removeLabel':
      return modifyMany(context, label, (ids) =>
        Promise.resolve({ remove: ids }),
      );
    case 'message.markRead':
      return modifyMany(context, label, () =>
        Promise.resolve({ remove: () => Promise.resolve(['UNREAD']) }),
      );
    case 'message.markUnread':
      return modifyMany(context, label, () =>
        Promise.resolve({ add: () => Promise.resolve(['UNREAD']) }),
      );
    case 'message.archive':
      return modifyMany(context, label, () =>
        Promise.resolve({ remove: () => Promise.resolve(['INBOX']) }),
      );
    case 'message.star':
      return modifyMany(context, label, () =>
        Promise.resolve({ add: () => Promise.resolve(['STARRED']) }),
      );
    case 'message.trash': {
      const token = tokenCache(context.deps.accounts, context.userId);
      const list = targets(context);
      await mapWithLimit(list, CONCURRENCY, async (target) =>
        trashMessage(await token(target.accountId), target.id),
      );
      return {
        output: { changed: list.length },
        summary: `${label}: ${list.length} emails`,
      };
    }
    case 'label.getMany':
      return labels(context, false);
    case 'label.create':
      return labels(context, true);
    case 'rules.run': {
      const all = await gmailAccounts(
        context.deps.accounts,
        context.userId,
        configList(context, 'accountIds'),
      );
      let changed = 0;
      const perAccount: { account: string; changed: number }[] = [];
      for (const account of all) {
        const count = await context.deps.emailCron.rulesRun(
          context.userId,
          account.id,
        );
        changed += count;
        perAccount.push({ account: account.email, changed: count });
      }
      return {
        output: { changed, accounts: perAccount },
        summary: `${changed} emails alterados (${perAccount.map((entry) => `${entry.account} ${entry.changed}`).join(', ')})`,
      };
    }
  }
};
