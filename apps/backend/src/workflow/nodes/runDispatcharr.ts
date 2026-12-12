import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import {
  createDispatcharrClient,
  dispatcharrVersion,
} from 'src/dispatcharr/dispatcharr.client';
import { VERSION_SOURCES } from 'src/connected-account/helpers/checkAppVersion';
import { cleanVersion, compareVersions } from 'src/integrations/releases';
import { updateLabel } from 'src/app-update/helpers/updateFields';
import {
  DispatcharrOperation,
  dispatcharrOperation,
} from '../dispatcharrOperations';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

/**
 * O nó "Dispatcharr", sem IA: a versão (em /api/core/version/) e a conta da chave de API
 * guardada em Apps ligadas → Dispatcharr. As versões leem-se onde o "Ver atualizações" da
 * app as lê (a API do Dispatcharr e as releases no GitHub), para o passo e a página dizerem
 * o mesmo. Não instala nada: abre a versão nova para estudo, e a instalação (docker compose
 * na máquina, com snapshot) é a do fluxo das atualizações.
 */

/** No Dispatcharr, o nível 10 é o de administrador. */
const ADMIN_LEVEL = 10;

const done = (
  output: Record<string, unknown>,
  summary: string,
): NodeResult => ({ output, summary });

/** O Dispatcharr escolhido (ou o único ligado). */
async function target(context: NodeContext) {
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider.DISPATCHARR,
    )
  ).filter(
    (account) => account.isActive && account.baseUrl && account.accessToken,
  );
  if (!accounts.length) {
    throw new Error(
      'Não há nenhum Dispatcharr ligado. Liga-o em Apps ligadas → Dispatcharr.',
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
        ? 'O Dispatcharr escolhido já não está ligado: escolhe outro no passo.'
        : `Há ${accounts.length} Dispatcharr ligados: escolhe um no passo.`,
    );
  }
  return account;
}

/** A versão instalada e a mais recente, pela mesma fonte da página da app. */
function versionSource() {
  const source = VERSION_SOURCES[ConnectionProvider.DISPATCHARR];
  if (!source) throw new Error('O Dispatcharr não diz a versão.');
  return source;
}

async function statusGet(account: ConnectedAccount) {
  const client = createDispatcharrClient(
    account.baseUrl!,
    account.accessToken!,
  );
  const [version, user, channels] = await Promise.all([
    dispatcharrVersion(account.baseUrl!),
    client.me(),
    client.channels({ limit: 1 }),
  ]);
  const admin = (user.user_level ?? 0) >= ADMIN_LEVEL;
  return done(
    {
      version: cleanVersion(version),
      user: user.username,
      admin,
      channels: channels.total,
    },
    `versão ${cleanVersion(version)}, conta ${user.username}${admin ? ' (admin)' : ''}, ${channels.total} canais`,
  );
}

/** A versão instalada e a mais recente, lidas agora (não grava nada). */
async function updatesList(account: ConnectedAccount) {
  const source = versionSource();
  const installed = cleanVersion(await source.installed(account));
  const latest = await source.latest(installed);
  if (!latest) throw new Error('Não consegui ler as releases do Dispatcharr.');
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
              title: 'Dispatcharr',
              installed,
              latest: cleanVersion(latest.version),
            },
          ]
        : [],
      text: pending
        ? `Dispatcharr: ${installed} → ${cleanVersion(latest.version)}`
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

const RUNNERS: Record<DispatcharrOperation, Runner> = {
  'status.get': statusGet,
  'updates.list': updatesList,
  'updates.open': updatesOpen,
};

/** "Dispatcharr": a operação escolhida no Dispatcharr escolhido. */
export const runDispatcharr: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'status.get';
  if (!dispatcharrOperation(operation)) {
    throw new Error(
      `Escolhe a operação do Dispatcharr ("${operation}" não existe).`,
    );
  }
  const account = await target(context);
  return RUNNERS[operation as DispatcharrOperation](account, context);
};
