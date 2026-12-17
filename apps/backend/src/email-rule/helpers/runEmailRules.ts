import { Logger } from '@nestjs/common';
import { PrismaEmailRuleRepository } from '../repositories/prisma/prisma-email-rule-repository';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import { ensureFreshAccessToken } from 'src/connected-account/helpers/ensureFreshAccessToken';
import {
  buildGmailQuery,
  getMessageHeaders,
  getMessageState,
  listMessageRefs,
  loadLabelCache,
  modifyMessage,
  resolveLabelIds,
  MessageHeaders,
  MessageRef,
} from '../google/gmail-api.client';
import { mapWithLimit } from 'src/utils/concurrency/mapWithLimit';
import {
  archiveLeftoverThreads,
  listOwnInboxThreads,
} from './archiveLeftoverThreads';
import { RunScope } from '../dto/run-email-rule.dto';
import { EmailRuleWithLabelPaths } from '../repositories/email-rule-repository';
import { isSafePattern, MAX_INPUT_LENGTH } from './assertSafePatterns';
import { ruleHasAction } from './ruleHasAction';
import { inboxRetentionQuery } from './inboxRetention';

const MAX_MESSAGES_PER_RULE = 200;

/**
 * Quantos candidatos se leem quando o filtro é email a email (REGEX, EXACT, tipo de envio).
 * Só com os 200 mais recentes, os que não batiam tapavam a janela para sempre: numa
 * caixa com muitos emails antigos, os que a regra devia arquivar nunca chegavam a ser vistos.
 */
const MAX_CANDIDATES_PRECISE = 500;

const DAY_MS = 24 * 60 * 60 * 1000;

const logger = new Logger('EmailRules');

// Ler cabeçalhos é um pedido ao Gmail por email, e a quota conta-se por segundo.
const HEADER_CONCURRENCY = 5;

interface RuleRunResult {
  ruleId: string;
  ruleName: string;
  matched: number;
  modified: number;
  /** A regra falhou nesta volta (as seguintes correm na mesma). */
  error?: string;
}

/** Para parar a meio (o tempo máximo de um passo) e saber em que regra vai. */
export interface RunEmailRulesOptions {
  signal?: AbortSignal;
  onRule?: (ruleName: string) => void;
}

export interface RunEmailRulesResult {
  scope: RunScope;
  rulesEvaluated: number;
  messagesMatched: number;
  messagesModified: number;
  truncated: boolean;
  perRule: RuleRunResult[];
}

function safeRegexTest(pattern: string, input: string): boolean {
  if (!isSafePattern(pattern)) return false;
  try {
    return new RegExp(pattern).test(input.slice(0, MAX_INPUT_LENGTH));
  } catch {
    return false;
  }
}

/**
 * O cabeçalho From vem como `"Xbox Support" <xboxsupport3@microsoftsupport.com>`. Comparar
 * o valor da regra com o cabeçalho inteiro nunca batia com um endereço simples — e era
 * isso que se escrevia. Agora o exato aceita o endereço, o nome ou o cabeçalho completo,
 * sem distinguir maiúsculas.
 */
function fromMatchesExactly(value: string, from: string): boolean {
  const expected = value.trim().toLowerCase();
  const address = /<([^>]+)>/.exec(from)?.[1] ?? from;
  const name = from.replace(/<[^>]*>/, '').replace(/"/g, '');
  return [from, address, name].some(
    (candidate) => candidate.trim().toLowerCase() === expected,
  );
}

function matchesPrecisely(
  rule: EmailRuleWithLabelPaths,
  headers: MessageHeaders,
): boolean {
  // O tipo de envio é um filtro à parte: vale sempre, seja a lógica ALL ou ANY.
  if (rule.mailKind === 'BULK' && !headers.isBulk) return false;
  if (rule.mailKind === 'DIRECT' && headers.isBulk) return false;
  if (rule.matchType === 'CONTAINS') return true;

  const checks: boolean[] = [];

  if (rule.fromContains.length > 0) {
    checks.push(
      rule.matchType === 'EXACT'
        ? rule.fromContains.some((value) =>
            fromMatchesExactly(value, headers.from),
          )
        : rule.fromContains.some((value) => safeRegexTest(value, headers.from)),
    );
  }

  if (rule.subjectContains.length > 0) {
    checks.push(
      rule.matchType === 'EXACT'
        ? rule.subjectContains.some(
            (value) =>
              headers.subject.trim().toLowerCase() ===
              value.trim().toLowerCase(),
          )
        : rule.subjectContains.some((value) =>
            safeRegexTest(value, headers.subject),
          ),
    );
  }

  if (checks.length === 0) return true;
  return rule.conditionLogic === 'ANY'
    ? checks.some(Boolean)
    : checks.every(Boolean);
}

export async function filterPreciseMatches(
  rule: EmailRuleWithLabelPaths,
  accessToken: string,
  candidateIds: string[],
): Promise<string[]> {
  // O Gmail não pesquisa por "cancelar a subscrição", por isso o tipo de envio
  // obriga a ler os cabeçalhos — tal como EXACT/REGEX. Sem nenhum dos dois, a
  // pesquisa do Gmail já chegou.
  if (rule.matchType === 'CONTAINS' && rule.mailKind === 'ANY') {
    return candidateIds;
  }

  const verdicts = await mapWithLimit(
    candidateIds,
    HEADER_CONCURRENCY,
    async (messageId) =>
      matchesPrecisely(rule, await getMessageHeaders(accessToken, messageId)),
  );
  return candidateIds.filter((_, index) => verdicts[index]);
}

/** Se a regra só se decide lendo os cabeçalhos de cada email (e não só com a pesquisa do Gmail). */
const needsHeaders = (rule: EmailRuleWithLabelPaths) =>
  rule.matchType !== 'CONTAINS' || rule.mailKind !== 'ANY';

/**
 * Os emails da pesquisa que a regra apanha, até ao limite por regra. Com filtro email a
 * email lê-se mais candidatos, para os que não batem não taparem os que batem.
 */
async function findRuleMatches(
  rule: EmailRuleWithLabelPaths,
  accessToken: string,
  query: string,
): Promise<{ refs: MessageRef[]; truncated: boolean }> {
  const cap = needsHeaders(rule)
    ? MAX_CANDIDATES_PRECISE
    : MAX_MESSAGES_PER_RULE;
  const candidates = await listMessageRefs(accessToken, query, cap);
  const matched = new Set(
    await filterPreciseMatches(
      rule,
      accessToken,
      candidates.map((candidate) => candidate.id),
    ),
  );
  const refs = candidates
    .filter((candidate) => matched.has(candidate.id))
    .slice(0, MAX_MESSAGES_PER_RULE);
  return {
    refs,
    truncated: candidates.length >= cap || matched.size > MAX_MESSAGES_PER_RULE,
  };
}

/**
 * Os emails (de entre estes) que uma regra anterior com "parar aqui" apanha: ficam de fora
 * também da manutenção das regras seguintes, não só da passagem imediata.
 */
async function stoppedByEarlierRules(
  accessToken: string,
  stopRules: EmailRuleWithLabelPaths[],
  extraQuery: string,
  ids: string[],
): Promise<Set<string>> {
  const stopped = new Set<string>();
  for (const stopRule of stopRules) {
    const pending = new Set(ids.filter((id) => !stopped.has(id)));
    if (!pending.size) break;
    const query = `${buildGmailQuery(stopRule, 'ALL')} ${extraQuery}`.trim();
    const refs = await listMessageRefs(
      accessToken,
      query,
      MAX_CANDIDATES_PRECISE,
    );
    const inBoth = refs.map((ref) => ref.id).filter((id) => pending.has(id));
    for (const id of await filterPreciseMatches(stopRule, accessToken, inBoth))
      stopped.add(id);
  }
  return stopped;
}

// Ações de "manutenção" (remover da inbox após X dias, expirar estrela/importante) reavaliam o
// Gmail a cada execução em vez de dependerem de estado guardado — cada mensagem que ainda cumprir
// a condição (ex: "older_than:7d") é apanhada na próxima corrida, agendada ou manual.
interface SweepContext {
  /** Os emails que uma regra anterior com "parar aqui" já apanhou nesta volta. */
  halted: Set<string>;
  /** As regras anteriores com "parar aqui". */
  stopRules: EmailRuleWithLabelPaths[];
}

async function sweepRemoveLabel(
  accessToken: string,
  rule: EmailRuleWithLabelPaths,
  extraQuery: string,
  labelsToRemove: string[],
  context: SweepContext,
  ownInboxThreads?: Set<string>,
): Promise<number> {
  const query = `${buildGmailQuery(rule, 'ALL')} ${extraQuery}`.trim();
  const { refs: found } = await findRuleMatches(rule, accessToken, query);
  const stopped = await stoppedByEarlierRules(
    accessToken,
    context.stopRules,
    extraQuery,
    found.map((ref) => ref.id).filter((id) => !context.halted.has(id)),
  );
  const candidates = found.filter(
    (ref) => !context.halted.has(ref.id) && !stopped.has(ref.id),
  );
  const matchedIds = candidates.map((candidate) => candidate.id);

  for (const messageId of matchedIds) {
    await modifyMessage(accessToken, messageId, {
      removeLabelIds: labelsToRemove,
    });
  }

  // O Gmail mostra a conversa na caixa de entrada enquanto uma mensagem dela lá estiver:
  // arquivar só as do remetente deixava lá as conversas em que respondeste ou reencaminhaste.
  if (labelsToRemove.includes('INBOX') && ownInboxThreads) {
    const archived = new Set(matchedIds);
    const threadIds = candidates
      .filter((candidate) => archived.has(candidate.id))
      .map((candidate) => candidate.threadId);

    // As que ficaram presas em execuções anteriores: o email da regra já foi arquivado,
    // por isso a pesquisa com in:inbox já não o vê — procura-se nas conversas onde ainda
    // há uma mensagem tua na caixa de entrada.
    if (ownInboxThreads.size > 0) {
      const archivedQuery =
        `${buildGmailQuery(rule, 'ALL')} ${extraQuery.replace('in:inbox', '-in:inbox')}`.trim();
      const stuck = (
        await listMessageRefs(accessToken, archivedQuery, MAX_MESSAGES_PER_RULE)
      ).filter((ref) => ownInboxThreads.has(ref.threadId));
      const stuckIds = await filterPreciseMatches(
        rule,
        accessToken,
        stuck.map((ref) => ref.id),
      );
      for (const ref of stuck) {
        if (!stuckIds.includes(ref.id)) continue;
        archived.add(ref.id);
        threadIds.push(ref.threadId);
      }
    }

    const released = await archiveLeftoverThreads(
      accessToken,
      threadIds,
      archived,
      labelsToRemove,
    );
    for (const threadId of released) ownInboxThreads.delete(threadId);
  }

  return matchedIds.length;
}

/**
 * As voltas das regras de cada conta, uma de cada vez: o "Executar agora", o cron job e o
 * passo dos workflows não mexem nos mesmos emails ao mesmo tempo (quem chega espera).
 */
const accountRuns = new Map<string, Promise<unknown>>();

export async function runEmailRules(
  accountId: string,
  scope: RunScope,
  emailRuleRepository: PrismaEmailRuleRepository,
  connectedAccountRepository: PrismaConnectedAccountRepository,
  options: RunEmailRulesOptions = {},
): Promise<RunEmailRulesResult> {
  const previous = accountRuns.get(accountId) ?? Promise.resolve();
  const run = previous
    .catch(() => undefined)
    .then(() =>
      runEmailRulesNow(
        accountId,
        scope,
        emailRuleRepository,
        connectedAccountRepository,
        options,
      ),
    );
  accountRuns.set(accountId, run);
  try {
    return await run;
  } finally {
    if (accountRuns.get(accountId) === run) accountRuns.delete(accountId);
  }
}

/** O que falta mudar num email para ficar como a regra quer (nada, se já está). */
function pendingChanges(
  rule: EmailRuleWithLabelPaths,
  labelIds: string[],
  receivedAt: Date | null,
  addLabelIds: string[],
  removeLabelIds: string[],
) {
  const has = new Set(labelIds);
  const ageDays = receivedAt ? (Date.now() - receivedAt.getTime()) / DAY_MS : 0;
  // A expiração conta da data do email: pôr a estrela (ou o importante) num email que já
  // passou o prazo era tirá-la logo a seguir, e voltar a pô-la na volta seguinte.
  const skip = new Set<string>();
  if (
    rule.starredExpiresAfterDays != null &&
    ageDays >= rule.starredExpiresAfterDays
  )
    skip.add('STARRED');
  if (
    (rule.importantExpiresAfterDays != null &&
      ageDays >= rule.importantExpiresAfterDays) ||
    (rule.importantExpiresOnStar &&
      (has.has('STARRED') ||
        (addLabelIds.includes('STARRED') && !skip.has('STARRED'))))
  )
    skip.add('IMPORTANT');
  return {
    addLabelIds: [...new Set(addLabelIds)].filter(
      (id) => !has.has(id) && !skip.has(id),
    ),
    removeLabelIds: removeLabelIds.filter((id) => has.has(id)),
  };
}

async function runEmailRulesNow(
  accountId: string,
  scope: RunScope,
  emailRuleRepository: PrismaEmailRuleRepository,
  connectedAccountRepository: PrismaConnectedAccountRepository,
  { signal, onRule }: RunEmailRulesOptions,
): Promise<RunEmailRulesResult> {
  signal?.throwIfAborted();
  const accessToken = await ensureFreshAccessToken(
    accountId,
    connectedAccountRepository,
  );
  const allRules = await emailRuleRepository.findAllByAccount(accountId);
  // Uma regra sem nenhuma ação não conta como avaliada: não ia mudar nada.
  const activeRules = allRules.filter(
    (rule) => rule.isActive && ruleHasAction(rule),
  );

  const labelCache = await loadLabelCache(accessToken);
  const haltedMessageIds = new Set<string>();
  const stopRules: EmailRuleWithLabelPaths[] = [];
  const ownInboxThreads = activeRules.some((rule) => rule.removeFromInbox)
    ? await listOwnInboxThreads(accessToken)
    : new Set<string>();

  let messagesMatched = 0;
  let messagesModified = 0;
  let truncated = false;
  const perRule: RuleRunResult[] = [];

  for (const rule of activeRules) {
    // Fora do try: parar a meio não é uma regra que falha.
    signal?.throwIfAborted();
    onRule?.(rule.name);
    let ruleMatched = 0;
    let ruleModified = 0;
    // Uma regra que falha (ex.: uma label que o Gmail recusa) não impede as seguintes.
    try {
      const query = buildGmailQuery(rule, scope);
      const found = await findRuleMatches(rule, accessToken, query);
      if (found.truncated) truncated = true;
      const matchedIds = found.refs
        .map((ref) => ref.id)
        .filter((id) => !haltedMessageIds.has(id));

      const addLabelIds: string[] = [];
      const removeLabelIds: string[] = [];
      if (rule.markAsRead) removeLabelIds.push('UNREAD');
      if (rule.markAsImportant) addLabelIds.push('IMPORTANT');
      if (rule.markAsStarred) addLabelIds.push('STARRED');
      if (matchedIds.length > 0) {
        for (const entry of rule.labelPaths) {
          addLabelIds.push(
            ...(await resolveLabelIds(
              accessToken,
              entry.path,
              entry.labelMode,
              labelCache,
            )),
          );
        }
      }

      const states =
        addLabelIds.length > 0 || removeLabelIds.length > 0
          ? await mapWithLimit(matchedIds, HEADER_CONCURRENCY, (messageId) =>
              getMessageState(accessToken, messageId),
            )
          : [];

      for (const [index, messageId] of matchedIds.entries()) {
        if (signal?.aborted) break;
        ruleMatched += 1;
        messagesMatched += 1;

        const state = states[index];
        // Um email que já está como a regra quer não conta como alterado.
        const changes = state
          ? pendingChanges(
              rule,
              state.labelIds,
              state.receivedAt,
              addLabelIds,
              removeLabelIds,
            )
          : { addLabelIds: [], removeLabelIds: [] };
        if (
          changes.addLabelIds.length > 0 ||
          changes.removeLabelIds.length > 0
        ) {
          await modifyMessage(accessToken, messageId, changes);
          ruleModified += 1;
          messagesModified += 1;
        }

        if (rule.stopProcessing) haltedMessageIds.add(messageId);
      }

      // --- Ações de manutenção: independentes da passagem imediata acima ---
      const sweep = { halted: haltedMessageIds, stopRules: [...stopRules] };

      if (rule.removeFromInbox) {
        const extra = inboxRetentionQuery(rule);

        // Arquivar e marcar como lido são a mesma modificação na mensagem, por isso
        // vão na mesma chamada em vez de uma segunda passagem pelo Gmail.
        const labelsToRemove = rule.markAsReadOnRemove
          ? ['INBOX', 'UNREAD']
          : ['INBOX'];

        const removedCount = await sweepRemoveLabel(
          accessToken,
          rule,
          extra,
          labelsToRemove,
          sweep,
          ownInboxThreads,
        );
        ruleModified += removedCount;
        messagesModified += removedCount;
      }

      if (rule.starredExpiresAfterDays != null) {
        const removedCount = await sweepRemoveLabel(
          accessToken,
          rule,
          `is:starred older_than:${rule.starredExpiresAfterDays}d`,
          ['STARRED'],
          sweep,
        );
        ruleModified += removedCount;
        messagesModified += removedCount;
      }

      if (rule.importantExpiresAfterDays != null) {
        const removedCount = await sweepRemoveLabel(
          accessToken,
          rule,
          `is:important older_than:${rule.importantExpiresAfterDays}d`,
          ['IMPORTANT'],
          sweep,
        );
        ruleModified += removedCount;
        messagesModified += removedCount;
      }

      if (rule.importantExpiresOnStar) {
        const removedCount = await sweepRemoveLabel(
          accessToken,
          rule,
          'is:important is:starred',
          ['IMPORTANT'],
          sweep,
        );
        ruleModified += removedCount;
        messagesModified += removedCount;
      }

      perRule.push({
        ruleId: rule.id,
        ruleName: rule.name,
        matched: ruleMatched,
        modified: ruleModified,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(`Regra «${rule.name}» (${accountId}) falhou: ${message}`);
      perRule.push({
        ruleId: rule.id,
        ruleName: rule.name,
        matched: ruleMatched,
        modified: ruleModified,
        error: message,
      });
    }
    if (rule.stopProcessing) stopRules.push(rule);
  }

  await connectedAccountRepository.update(accountId, { lastRunAt: new Date() });

  logger.log(
    `Regras de ${accountId} (${scope}): ${activeRules.length} regras, ${messagesMatched} emails apanhados, ${messagesModified} alterados${truncated ? ' (limite atingido)' : ''} · ${perRule
      .map(
        (entry) =>
          `${entry.ruleName}: ${entry.matched}/${entry.modified}${entry.error ? ' (erro)' : ''}`,
      )
      .join(' · ')}`,
  );

  return {
    scope,
    rulesEvaluated: activeRules.length,
    messagesMatched,
    messagesModified,
    truncated,
    perRule,
  };
}
