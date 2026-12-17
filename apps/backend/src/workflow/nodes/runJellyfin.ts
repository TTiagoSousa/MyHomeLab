import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import { createJellyfinClient } from 'src/jellyfin/jellyfin.client';
import { VERSION_SOURCES } from 'src/connected-account/helpers/checkAppVersion';
import { cleanVersion, compareVersions } from 'src/integrations/releases';
import { updateLabel } from 'src/app-update/helpers/updateFields';
import { JellyfinOperation, jellyfinOperation } from '../jellyfinOperations';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

/**
 * O nó "Jellyfin", sem IA: a versão e o estado (em /System/Info e /Sessions), com o
 * endereço e a chave de API guardados em Apps ligadas → Jellyfin. As versões leem-se onde o
 * "Ver atualizações" da app as lê (a API do Jellyfin e as releases no GitHub), para o passo
 * e a página dizerem o mesmo. Não instala nada: abre a versão nova para estudo, e a
 * instalação (com snapshot) é a do fluxo das atualizações.
 */

const done = (
  output: Record<string, unknown>,
  summary: string,
): NodeResult => ({ output, summary });

/** O Jellyfin escolhido (ou o único ligado). */
async function target(context: NodeContext) {
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider.JELLYFIN,
    )
  ).filter(
    (account) => account.isActive && account.baseUrl && account.accessToken,
  );
  if (!accounts.length) {
    throw new Error(
      'Não há nenhum Jellyfin ligado. Liga-o em Apps ligadas → Jellyfin.',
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
        ? 'O Jellyfin escolhido já não está ligado: escolhe outro no passo.'
        : `Há ${accounts.length} Jellyfin ligados: escolhe um no passo.`,
    );
  }
  return account;
}

async function statusGet(account: ConnectedAccount) {
  const client = createJellyfinClient(account.baseUrl!, account.accessToken!);
  const [info, sessions] = await Promise.all([
    client.info(),
    client.sessions(),
  ]);
  const playing = sessions.filter((session) => session.NowPlayingItem).length;
  const version = cleanVersion(info.Version ?? '');
  return done(
    {
      version,
      server: info.ServerName ?? '',
      playing,
      pendingRestart: Boolean(info.HasPendingRestart),
    },
    `versão ${version}, ${playing} a ver agora${info.HasPendingRestart ? ', à espera de reiniciar' : ''}`,
  );
}

/** A versão instalada e a mais recente, lidas agora (não grava nada). */
async function updatesList(account: ConnectedAccount) {
  const source = VERSION_SOURCES[ConnectionProvider.JELLYFIN];
  if (!source) throw new Error('O Jellyfin não diz a versão.');
  const installed = cleanVersion(await source.installed(account));
  const latest = await source.latest(installed);
  if (!latest) throw new Error('Não consegui ler as releases do Jellyfin.');
  const newest = cleanVersion(latest.version);
  const pending = compareVersions(newest, installed) > 0;
  return done(
    {
      count: 1,
      pending: pending ? 1 : 0,
      installed,
      latest: newest,
      updates: pending
        ? [{ title: 'Jellyfin', installed, latest: newest }]
        : [],
      text: pending ? `Jellyfin: ${installed} → ${newest}` : '',
    },
    pending
      ? `versão nova: ${installed} → ${newest}`
      : `na versão mais recente (${installed})`,
  );
}

/** A versão nova vai para Espera por estudo, na sua tarefa (como no Frigate). */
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

const RUNNERS: Record<JellyfinOperation, Runner> = {
  'status.get': statusGet,
  'updates.list': updatesList,
  'updates.open': updatesOpen,
};

/** "Jellyfin": a operação escolhida no Jellyfin escolhido. */
export const runJellyfin: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'status.get';
  if (!jellyfinOperation(operation)) {
    throw new Error(
      `Escolhe a operação do Jellyfin ("${operation}" não existe).`,
    );
  }
  const account = await target(context);
  return RUNNERS[operation as JellyfinOperation](account, context);
};
