import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import {
  createGameTrackerClient,
  gameTrackerVersion,
} from 'src/gametracker/gametracker.client';
import { VERSION_SOURCES } from 'src/connected-account/helpers/checkAppVersion';
import { cleanVersion, compareVersions } from 'src/integrations/releases';
import { updateLabel } from 'src/app-update/helpers/updateFields';
import {
  GameTrackerOperation,
  gameTrackerOperation,
} from '../gametrackerOperations';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

/**
 * O nó "GamesTracker", sem IA: a versão (no /api/health) e a conta do token guardado em
 * Apps ligadas → GamesTracker. As versões leem-se onde o "Ver atualizações" da app as lê
 * (o /api/health e as releases no GitHub), para o passo e a página dizerem o mesmo. Não
 * instala nada: abre a versão nova para estudo, e a instalação (na máquina, com snapshot) é
 * a do fluxo das atualizações.
 */

const done = (
  output: Record<string, unknown>,
  summary: string,
): NodeResult => ({ output, summary });

/** O GamesTracker escolhido (ou o único ligado). */
async function target(context: NodeContext) {
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider.GAMETRACKER,
    )
  ).filter(
    (account) => account.isActive && account.baseUrl && account.accessToken,
  );
  if (!accounts.length) {
    throw new Error(
      'Não há nenhum GamesTracker ligado. Liga-o em Apps ligadas → GamesTracker.',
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
        ? 'O GamesTracker escolhido já não está ligado: escolhe outro no passo.'
        : `Há ${accounts.length} GamesTracker ligados: escolhe um no passo.`,
    );
  }
  return account;
}

/** A versão instalada e a mais recente, pela mesma fonte da página da app. */
function versionSource() {
  const source = VERSION_SOURCES[ConnectionProvider.GAMETRACKER];
  if (!source) throw new Error('O GamesTracker não diz a versão.');
  return source;
}

async function statusGet(account: ConnectedAccount) {
  const client = createGameTrackerClient(
    account.baseUrl!,
    account.accessToken!,
  );
  const [version, user, library] = await Promise.all([
    gameTrackerVersion(account.baseUrl!),
    client.me(),
    client.library(),
  ]);
  return done(
    {
      version: cleanVersion(version),
      user: user.username,
      admin: user.isAdmin,
      games: library.total,
    },
    `versão ${cleanVersion(version)}, conta ${user.username}${user.isAdmin ? ' (admin)' : ''}, ${library.total} jogos na prateleira`,
  );
}

/** A versão instalada e a mais recente, lidas agora (não grava nada). */
async function updatesList(account: ConnectedAccount) {
  const source = versionSource();
  const installed = cleanVersion(await source.installed(account));
  const latest = await source.latest(installed);
  if (!latest) throw new Error('Não consegui ler as releases do GamesTracker.');
  const pending = compareVersions(latest.version, installed) > 0;
  return done(
    {
      count: 1,
      pending: pending ? 1 : 0,
      installed,
      latest: cleanVersion(latest.version),
      updates: pending
        ? [
            {
              title: 'GamesTracker',
              installed,
              latest: cleanVersion(latest.version),
            },
          ]
        : [],
      text: pending
        ? `GamesTracker: ${installed} → ${cleanVersion(latest.version)}`
        : '',
    },
    pending
      ? `versão nova: ${installed} → ${cleanVersion(latest.version)}`
      : `na versão mais recente (${installed})`,
  );
}

/** A versão nova vai para Espera por estudo, na sua tarefa (como no Forgejo). */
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

const RUNNERS: Record<GameTrackerOperation, Runner> = {
  'status.get': statusGet,
  'updates.list': updatesList,
  'updates.open': updatesOpen,
};

/** "GamesTracker": a operação escolhida no GamesTracker escolhido. */
export const runGameTracker: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'status.get';
  if (!gameTrackerOperation(operation)) {
    throw new Error(
      `Escolhe a operação do GamesTracker ("${operation}" não existe).`,
    );
  }
  const account = await target(context);
  return RUNNERS[operation as GameTrackerOperation](account, context);
};
