import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import {
  createGiteaMirrorClient,
  giteaMirrorHealth,
} from 'src/gitea-mirror/gitea-mirror.client';
import { VERSION_SOURCES } from 'src/connected-account/helpers/checkAppVersion';
import { cleanVersion, compareVersions } from 'src/integrations/releases';
import { updateLabel } from 'src/app-update/helpers/updateFields';
import {
  GiteaMirrorOperation,
  giteaMirrorOperation,
} from '../giteaMirrorOperations';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

/**
 * O nó "Gitea Mirror", sem IA: a versão e o estado (em /api/health, sem chave) e os
 * repositórios que falharam (com a chave guardada em Apps ligadas → Gitea Mirror). As
 * versões leem-se onde o "Ver atualizações" da app as lê (o /api/health e as releases no
 * GitHub), para o passo e a página dizerem o mesmo. Não instala nada: abre a versão nova
 * para estudo, e a instalação (com snapshot) é a do fluxo das atualizações.
 */

const done = (
  output: Record<string, unknown>,
  summary: string,
): NodeResult => ({ output, summary });

/** O Gitea Mirror escolhido (ou o único ligado). */
async function target(context: NodeContext) {
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider.GITEA_MIRROR,
    )
  ).filter((account) => account.isActive && account.baseUrl);
  if (!accounts.length) {
    throw new Error(
      'Não há nenhum Gitea Mirror ligado. Liga-o em Apps ligadas → Gitea Mirror.',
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
        ? 'O Gitea Mirror escolhido já não está ligado: escolhe outro no passo.'
        : `Há ${accounts.length} Gitea Mirror ligados: escolhe um no passo.`,
    );
  }
  return account;
}

async function statusGet(account: ConnectedAccount) {
  const health = await giteaMirrorHealth(account.baseUrl!);
  // Os repositórios só com a chave; sem ela (ou se falhar) fica só o estado.
  const repositories = account.accessToken
    ? await createGiteaMirrorClient(account.baseUrl!, account.accessToken)
        .repositories()
        .catch(() => null)
    : null;
  const failed = repositories
    ? repositories.filter((item) => item.status === 'failed').length
    : null;
  const version = cleanVersion(health.version ?? '');
  const database = health.database?.connected !== false;
  return done(
    {
      version,
      status: health.status,
      database,
      repositories: repositories?.length ?? null,
      failed,
    },
    `versão ${version}, ${health.status}${database ? '' : ', sem base de dados'}${failed != null ? `, ${failed} repositórios a falhar` : ''}`,
  );
}

/** A versão instalada e a mais recente, lidas agora (não grava nada). */
async function updatesList(account: ConnectedAccount) {
  const source = VERSION_SOURCES[ConnectionProvider.GITEA_MIRROR];
  if (!source) throw new Error('O Gitea Mirror não diz a versão.');
  const installed = cleanVersion(await source.installed(account));
  const latest = await source.latest(installed);
  if (!latest) throw new Error('Não consegui ler as releases do Gitea Mirror.');
  const newest = cleanVersion(latest.version);
  const pending = compareVersions(newest, installed) > 0;
  return done(
    {
      count: 1,
      pending: pending ? 1 : 0,
      installed,
      latest: newest,
      updates: pending
        ? [{ title: 'Gitea Mirror', installed, latest: newest }]
        : [],
      text: pending ? `Gitea Mirror: ${installed} → ${newest}` : '',
    },
    pending
      ? `versão nova: ${installed} → ${newest}`
      : `na versão mais recente (${installed})`,
  );
}

/** A versão nova vai para Espera por estudo, na sua tarefa (como no Jellyfin). */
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

const RUNNERS: Record<GiteaMirrorOperation, Runner> = {
  'status.get': statusGet,
  'updates.list': updatesList,
  'updates.open': updatesOpen,
};

/** "Gitea Mirror": a operação escolhida no Gitea Mirror escolhido. */
export const runGiteaMirror: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'status.get';
  if (!giteaMirrorOperation(operation)) {
    throw new Error(
      `Escolhe a operação do Gitea Mirror ("${operation}" não existe).`,
    );
  }
  const account = await target(context);
  return RUNNERS[operation as GiteaMirrorOperation](account, context);
};
