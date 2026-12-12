import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import { createForgejoClient } from 'src/forgejo/forgejo.client';
import { VERSION_SOURCES } from 'src/connected-account/helpers/checkAppVersion';
import { cleanVersion, compareVersions } from 'src/integrations/releases';
import { updateLabel } from 'src/app-update/helpers/updateFields';
import { ForgejoOperation, forgejoOperation } from '../forgejoOperations';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

/**
 * O nó "Forgejo", sem IA: a versão e a conta pela API, com o token guardado em Apps
 * ligadas → Forgejo. As versões leem-se onde o "Ver atualizações" da app as lê (a API do
 * Forgejo e as releases no Codeberg), para o passo e a página dizerem o mesmo. Não instala
 * nada: abre a versão nova para estudo, e a instalação (na máquina, com snapshot) é a do
 * fluxo das atualizações.
 */

const done = (
  output: Record<string, unknown>,
  summary: string,
): NodeResult => ({ output, summary });

/** O Forgejo escolhido (ou o único ligado). */
async function target(context: NodeContext) {
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider.FORGEJO,
    )
  ).filter(
    (account) => account.isActive && account.baseUrl && account.accessToken,
  );
  if (!accounts.length) {
    throw new Error(
      'Não há nenhum Forgejo ligado. Liga-o em Apps ligadas → Forgejo.',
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
        ? 'O Forgejo escolhido já não está ligado: escolhe outro no passo.'
        : `Há ${accounts.length} Forgejo ligados: escolhe um no passo.`,
    );
  }
  return account;
}

/** A versão instalada e a mais recente, pela mesma fonte da página da app. */
function versionSource() {
  const source = VERSION_SOURCES[ConnectionProvider.FORGEJO];
  if (!source) throw new Error('O Forgejo não diz a versão.');
  return source;
}

async function statusGet(account: ConnectedAccount) {
  const client = createForgejoClient({
    baseUrl: account.baseUrl!,
    token: account.accessToken!,
  });
  const [version, user] = await Promise.all([client.version(), client.me()]);
  return done(
    { version: cleanVersion(version), user: user.login, admin: user.is_admin },
    `versão ${cleanVersion(version)}, conta ${user.login}${user.is_admin ? ' (admin)' : ''}`,
  );
}

/** A versão instalada e a mais recente, lidas agora (não grava nada). */
async function updatesList(account: ConnectedAccount) {
  const source = versionSource();
  const installed = cleanVersion(await source.installed(account));
  const latest = await source.latest(installed);
  if (!latest) throw new Error('Não consegui ler as releases do Forgejo.');
  const pending = compareVersions(latest.version, installed) > 0;
  return done(
    {
      count: 1,
      pending: pending ? 1 : 0,
      installed,
      latest: latest.version,
      updates: pending
        ? [{ title: 'Forgejo', installed, latest: latest.version }]
        : [],
      text: pending ? `Forgejo: ${installed} → ${latest.version}` : '',
    },
    pending
      ? `versão nova: ${installed} → ${latest.version}`
      : `na versão mais recente (${installed})`,
  );
}

/** A versão nova vai para Espera por estudo, na sua tarefa (como no AdGuard). */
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

const RUNNERS: Record<ForgejoOperation, Runner> = {
  'status.get': statusGet,
  'updates.list': updatesList,
  'updates.open': updatesOpen,
};

/** "Forgejo": a operação escolhida no Forgejo escolhido. */
export const runForgejo: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'status.get';
  if (!forgejoOperation(operation)) {
    throw new Error(
      `Escolhe a operação do Forgejo ("${operation}" não existe).`,
    );
  }
  const account = await target(context);
  return RUNNERS[operation as ForgejoOperation](account, context);
};
