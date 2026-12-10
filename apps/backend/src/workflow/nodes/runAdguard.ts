import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import {
  ADGUARD_REPOSITORY,
  AdguardFilter,
  createAdguardClient,
} from 'src/adguard/adguard.client';
import {
  cleanVersion,
  compareVersions,
  latestGithubRelease,
} from 'src/integrations/releases';
import { updateLabel } from 'src/app-update/helpers/updateFields';
import { AdguardOperation, adguardOperation } from '../adguardOperations';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

/**
 * O nó "AdGuard", sem IA: o estado, as listas e as atualizações, pela API de controlo
 * com o login guardado em Apps ligadas → AdGuard.
 */

const done = (
  output: Record<string, unknown>,
  summary: string,
): NodeResult => ({ output, summary });

/** O AdGuard escolhido (ou o único ligado). */
async function target(context: NodeContext) {
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider.ADGUARD,
    )
  ).filter((account) => account.isActive && account.baseUrl);
  if (!accounts.length) {
    throw new Error(
      'Não há nenhum AdGuard ligado. Liga-o em Apps ligadas → AdGuard.',
    );
  }
  const chosen = configText(context, 'accountId');
  const account = chosen
    ? accounts.find((item) => item.id === chosen)
    : accounts.length === 1
      ? accounts[0]
      : undefined;
  if (!account) {
    throw new Error(
      chosen
        ? 'O AdGuard escolhido já não está ligado: escolhe outro no passo.'
        : `Há ${accounts.length} AdGuard ligados: escolhe um no passo.`,
    );
  }
  return account;
}

function clientOf(account: ConnectedAccount) {
  if (!account.username || !account.appPassword) {
    throw new Error(
      'O AdGuard já não tem a password guardada: liga-o outra vez.',
    );
  }
  return createAdguardClient(
    account.baseUrl!,
    account.username,
    account.appPassword,
  );
}

async function statusGet(account: ConnectedAccount) {
  const status = await clientOf(account).status();
  return done(
    {
      version: status.version,
      running: status.running,
      protection: status.protection_enabled,
    },
    `versão ${status.version}${status.protection_enabled ? '' : ', com a proteção desligada'}`,
  );
}

const listView = (filter: AdguardFilter) => ({
  name: filter.name,
  url: filter.url,
  enabled: filter.enabled,
  rules: filter.rules_count,
  lastUpdated: filter.last_updated ?? null,
});

async function filtersList(account: ConnectedAccount) {
  const status = await clientOf(account).filteringStatus();
  const blocklists = (status.filters ?? []).map(listView);
  const allowlists = (status.whitelist_filters ?? []).map(listView);
  const line = (item: ReturnType<typeof listView>) =>
    `${item.enabled ? '' : '(desligada) '}${item.name}: ${item.rules} regras, atualizada ${item.lastUpdated ?? 'nunca'}`;
  return done(
    {
      filtering: status.enabled,
      blocklists,
      allowlists,
      text: [
        'Bloqueio:',
        ...blocklists.map(line),
        'Permissão:',
        ...allowlists.map(line),
      ].join('\n'),
    },
    `${blocklists.length} de bloqueio, ${allowlists.length} de permissão`,
  );
}

/** Descarrega já as listas (ligadas) de um dos tipos; dá quantas mudaram. */
function refresh(allowlist: boolean) {
  return async (account: ConnectedAccount) => {
    const { updated } = await clientOf(account).refreshFilters(allowlist);
    const kind = allowlist ? 'de permissão' : 'de bloqueio';
    return done(
      { updated },
      updated
        ? `${updated} listas ${kind} com mudanças`
        : `listas ${kind} já em dia`,
    );
  };
}

/** A versão instalada e a mais recente, lidas agora (não grava nada). */
async function updatesList(account: ConnectedAccount) {
  const installed = cleanVersion((await clientOf(account).status()).version);
  const latest = await latestGithubRelease(ADGUARD_REPOSITORY);
  if (!latest) throw new Error('Não consegui ler as releases do AdGuard.');
  const pending = compareVersions(latest.version, installed) > 0;
  return done(
    {
      count: 1,
      pending: pending ? 1 : 0,
      installed,
      latest: latest.version,
      updates: pending
        ? [{ title: 'AdGuard Home', installed, latest: latest.version }]
        : [],
      text: pending ? `AdGuard Home: ${installed} → ${latest.version}` : '',
    },
    pending
      ? `versão nova: ${installed} → ${latest.version}`
      : `na versão mais recente (${installed})`,
  );
}

/** A versão nova vai para Espera por estudo (como no TREK). */
async function updatesOpen(account: ConnectedAccount, context: NodeContext) {
  await context.deps.connected.runUpdatesCronJob(
    account.id,
    context.userId,
    'app',
    { board: false, projectId: null },
  );
  const opened = await context.deps.updateFlow.openAvailable(
    context.userId,
    { target: 'apps', serverIds: [], accountIds: [account.id], parts: ['app'] },
    `pelo workflow «${context.workflow.name}»`,
  );
  const labels = opened.map(
    (update) => `${updateLabel(update)} ${update.toVersion}`,
  );
  return done(
    {
      opened: opened.length,
      tasks: opened.map((update) => update.boardTaskKey).filter(Boolean),
      updates: labels,
    },
    opened.length
      ? `${opened.length} em Espera por estudo: ${labels.join('; ')}`
      : 'nada de novo por abrir',
  );
}

type Runner = (
  account: ConnectedAccount,
  context: NodeContext,
) => Promise<NodeResult>;

const RUNNERS: Record<AdguardOperation, Runner> = {
  'status.get': statusGet,
  'filters.list': filtersList,
  'blocklists.refresh': refresh(false),
  'allowlists.refresh': refresh(true),
  'updates.list': updatesList,
  'updates.open': updatesOpen,
};

/** "AdGuard": a operação escolhida no AdGuard escolhido. */
export const runAdguard: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'status.get';
  if (!adguardOperation(operation)) {
    throw new Error(
      `Escolhe a operação do AdGuard ("${operation}" não existe).`,
    );
  }
  const account = await target(context);
  return RUNNERS[operation as AdguardOperation](account, context);
};
