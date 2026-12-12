import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import {
  NEXTCLOUD_REPOSITORY,
  nextcloudAppUpdates,
  nextcloudForAccount,
  nextcloudStoreApps,
} from 'src/nextcloud/nextcloud.client';
import { latestGithubRelease } from 'src/integrations/releases';
import { updateLabel } from 'src/app-update/helpers/updateFields';
import {
  NEXTCLOUD_UPDATE_GROUPS,
  NextcloudOperation,
  NextcloudUpdateGroup,
  nextcloudOperation,
} from '../nextcloudOperations';
import { nextcloudUpdateItems } from '../helpers/nextcloudUpdateItems';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configList, configText } from './nodeContext';

/**
 * O nó "Nextcloud", sem IA: a versão (status.php), a conta (OCS), as apps ligadas e a
 * App Store, com a password de app guardada em Apps ligadas → Nextcloud. As apps só se
 * veem com uma conta de administrador. Não instala nada: abre as versões novas para
 * estudo, e a instalação (occ na máquina, com snapshot) é a do fluxo das atualizações.
 */

const done = (
  output: Record<string, unknown>,
  summary: string,
): NodeResult => ({ output, summary });

/** O Nextcloud escolhido (ou o único ligado). */
async function target(context: NodeContext) {
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider.NEXTCLOUD,
    )
  ).filter(
    (account) =>
      account.isActive &&
      (account.baseUrl || account.caldavUrl) &&
      account.caldavPassword,
  );
  if (!accounts.length) {
    throw new Error(
      'Não há nenhum Nextcloud ligado. Liga-o em Apps ligadas → Nextcloud.',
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
        ? 'O Nextcloud escolhido já não está ligado: escolhe outro no passo.'
        : `Há ${accounts.length} Nextcloud ligados: escolhe um no passo.`,
    );
  }
  return account;
}

/** As partes escolhidas no passo (nenhuma = as duas). */
const groupsOf = (context: NodeContext): NextcloudUpdateGroup[] => {
  const chosen = configList(context, 'groups').filter((group) =>
    (NEXTCLOUD_UPDATE_GROUPS as readonly string[]).includes(group),
  ) as NextcloudUpdateGroup[];
  return chosen.length ? chosen : [...NEXTCLOUD_UPDATE_GROUPS];
};

async function statusGet(account: ConnectedAccount) {
  const client = nextcloudForAccount(account);
  const [status, user] = await Promise.all([client.status(), client.me()]);
  return done(
    {
      version: status.version,
      maintenance: status.maintenance,
      needsDbUpgrade: status.needsDbUpgrade,
      user: user.id,
      admin: user.isAdmin,
    },
    `versão ${status.version}${status.maintenance ? ', em manutenção' : ''}${status.needsDbUpgrade ? ', falta o occ upgrade' : ''}`,
  );
}

async function appsList(account: ConnectedAccount) {
  const client = nextcloudForAccount(account);
  if ((await client.me()).isAdmin === false) {
    throw new Error(
      'A conta ligada não é administradora: o Nextcloud só diz as apps a um administrador.',
    );
  }
  const [{ version }, installed] = await Promise.all([
    client.status(),
    client.apps(),
  ]);
  const store = await nextcloudStoreApps(version);
  const updates = new Map(
    nextcloudAppUpdates(installed, store).map((item) => [item.id, item]),
  );
  const apps = installed.map((app) => ({
    id: app.id,
    name: app.name,
    installed: app.version,
    latest: store.get(app.id)?.latest ?? null,
    update: updates.has(app.id),
  }));
  return done(
    {
      count: apps.length,
      withUpdates: updates.size,
      apps,
      text: apps
        .map(
          (app) =>
            `${app.name} ${app.installed}${app.update ? ` → ${app.latest}` : ''}`,
        )
        .join('\n'),
    },
    `${apps.length} apps, ${updates.size} com versão nova`,
  );
}

/** O servidor e as apps com versão nova, lidos agora (não grava nada). */
async function updatesList(account: ConnectedAccount, context: NodeContext) {
  const groups = groupsOf(context);
  const client = nextcloudForAccount(account);
  const { version } = await client.status();
  let server: { installed: string; latest: string | null } | null = null;
  if (groups.includes('server')) {
    const latest = await latestGithubRelease(NEXTCLOUD_REPOSITORY);
    if (!latest) throw new Error('Não consegui ler as releases do Nextcloud.');
    server = { installed: version, latest: latest.version };
  }
  let apps: ReturnType<typeof nextcloudAppUpdates> = [];
  let note = '';
  if (groups.includes('apps')) {
    // Sem administrador o Nextcloud não diz as apps: fica só o servidor (como no cron job).
    if ((await client.me()).isAdmin === false) {
      note = 'a conta não é administradora: as apps ficaram por ver';
    } else {
      apps = nextcloudAppUpdates(
        await client.apps(),
        await nextcloudStoreApps(version),
      );
    }
  }
  const items = nextcloudUpdateItems(server, apps);
  return done(
    {
      count: items.length,
      pending: items.length,
      installed: version,
      latest: server?.latest ?? null,
      updates: items,
      note,
      text: items
        .map((item) => `${item.title}: ${item.installed} → ${item.latest}`)
        .join('\n'),
    },
    (items.length
      ? `${items.length} com versão nova: ${items.map((item) => item.title).join(', ')}`
      : 'nada com versão nova') + (note ? ` (${note})` : ''),
  );
}

/**
 * As versões novas das partes escolhidas vão para Espera por estudo, cada uma na sua
 * tarefa: o próprio Nextcloud ("app") e cada app dentro dele ("apps"), à parte.
 */
async function updatesOpen(account: ConnectedAccount, context: NodeContext) {
  const groups = groupsOf(context);
  const parts = [
    ...(groups.includes('server') ? ['app'] : []),
    ...(groups.includes('apps') ? ['apps'] : []),
  ];
  if (groups.includes('server')) {
    await context.deps.connected.runUpdatesCronJob(
      account.id,
      context.userId,
      'app',
      { board: false, projectId: null },
    );
  }
  if (groups.includes('apps')) {
    await context.deps.connected.runUpdatesCronJob(
      account.id,
      context.userId,
      'components',
      { board: false, projectId: null },
    );
  }
  const opened = await context.deps.updateFlow.openAvailable(
    context.userId,
    { target: 'apps', serverIds: [], accountIds: [account.id], parts },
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

const RUNNERS: Record<NextcloudOperation, Runner> = {
  'status.get': statusGet,
  'apps.list': appsList,
  'updates.list': updatesList,
  'updates.open': updatesOpen,
};

/** "Nextcloud": a operação escolhida no Nextcloud escolhido. */
export const runNextcloud: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'status.get';
  if (!nextcloudOperation(operation)) {
    throw new Error(
      `Escolhe a operação do Nextcloud ("${operation}" não existe).`,
    );
  }
  const account = await target(context);
  return RUNNERS[operation as NextcloudOperation](account, context);
};
