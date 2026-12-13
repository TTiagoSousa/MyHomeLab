import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import {
  createCoolifyClient,
  coolifyVersion,
} from 'src/coolify/coolify.client';
import { VERSION_SOURCES } from 'src/connected-account/helpers/checkAppVersion';
import { cleanVersion, compareVersions } from 'src/integrations/releases';
import { updateLabel } from 'src/app-update/helpers/updateFields';
import { CoolifyOperation, coolifyOperation } from '../coolifyOperations';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

/**
 * O nó "Coolify", sem IA: a versão, os servidores e o estado dos recursos (aplicações,
 * serviços e bases de dados) do Coolify ligado em Apps ligadas → Coolify (o token de API).
 * As versões leem-se onde o "Ver atualizações" da app as lê (a API do Coolify e as releases
 * no GitHub), para o passo e a página dizerem o mesmo.
 * Não instala nada: abre a versão nova para estudo, e a instalação é a do fluxo das
 * atualizações (na máquina do Coolify, com snapshot).
 */

const done = (
  output: Record<string, unknown>,
  summary: string,
): NodeResult => ({ output, summary });

/** O Coolify escolhido (ou o único ligado). */
async function target(context: NodeContext) {
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider.COOLIFY,
    )
  ).filter(
    (account) => account.isActive && account.baseUrl && account.accessToken,
  );
  if (!accounts.length) {
    throw new Error(
      'Não há nenhum Coolify ligado. Liga-o em Apps ligadas → Coolify.',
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
        ? 'O Coolify escolhido já não está ligado: escolhe outro no passo.'
        : `Há ${accounts.length} Coolify ligados: escolhe um no passo.`,
    );
  }
  return account;
}

/** A versão instalada e a mais recente, pela mesma fonte da página da app. */
function versionSource() {
  const source = VERSION_SOURCES[ConnectionProvider.COOLIFY];
  if (!source) throw new Error('O Coolify não diz a versão.');
  return source;
}

/** "running:healthy", "exited:unhealthy"…: só "running" (e saudável ou sem saber) conta como de pé. */
const isUp = (status?: string) => {
  const [state = '', health = ''] = (status ?? '').toLowerCase().split(':');
  return state.startsWith('running') && health !== 'unhealthy';
};

/** Os recursos do Coolify (aplicações, serviços e bases de dados), cada um com o estado. */
async function resourceItems(account: ConnectedAccount) {
  const client = createCoolifyClient(account.baseUrl!, account.accessToken!);
  const resources = await client.resources();
  return resources
    .map((resource) => {
      const up = isUp(resource.status);
      const name = resource.name;
      return {
        key: `coolify:${account.id}:${resource.uuid}`,
        uuid: resource.uuid,
        name,
        type: resource.type ?? null,
        status: resource.status ?? 'desconhecido',
        url: resource.fqdn?.split(',')[0]?.trim() || null,
        up,
        title: `${name} em baixo no Coolify`,
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

async function statusGet(account: ConnectedAccount) {
  const client = createCoolifyClient(account.baseUrl!, account.accessToken!);
  const [version, servers, items] = await Promise.all([
    coolifyVersion(account.baseUrl!, account.accessToken!),
    client.servers(),
    resourceItems(account),
  ]);
  const down = items.filter((item) => !item.up);
  return done(
    {
      version: cleanVersion(version),
      servers: servers.length,
      resources: items.length,
      running: items.length - down.length,
      downCount: down.length,
      down,
    },
    `versão ${cleanVersion(version)}, ${servers.length} servidores, ${items.length - down.length}/${items.length} recursos de pé`,
  );
}

/** Os recursos com o estado, para o Se → Para cada → Notificar / Tarefas (como o Ping). */
async function resourcesList(account: ConnectedAccount) {
  const items = await resourceItems(account);
  const down = items.filter((item) => !item.up);
  return done(
    {
      total: items.length,
      downCount: down.length,
      down,
      ok: items.filter((item) => item.up),
      items,
      text: down.length
        ? `Em baixo no Coolify: ${down.map((item) => `${item.name} (${item.status})`).join(', ')}`
        : `Os ${items.length} recursos do Coolify estão de pé.`,
    },
    down.length
      ? `${down.length} de ${items.length} em baixo`
      : `${items.length} de pé`,
  );
}

async function updatesList(account: ConnectedAccount) {
  const source = versionSource();
  const installed = cleanVersion(await source.installed(account));
  const latest = await source.latest(installed);
  if (!latest) throw new Error('Não consegui ler as releases do Coolify.');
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
              title: 'Coolify',
              installed,
              latest: cleanVersion(latest.version),
            },
          ]
        : [],
      text: pending
        ? `Coolify: ${installed} → ${cleanVersion(latest.version)}`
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

const RUNNERS: Record<CoolifyOperation, Runner> = {
  'status.get': statusGet,
  'resources.list': resourcesList,
  'updates.list': updatesList,
  'updates.open': updatesOpen,
};

/** "Coolify": a operação escolhida no Coolify escolhido. */
export const runCoolify: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'status.get';
  if (!coolifyOperation(operation)) {
    throw new Error(
      `Escolhe a operação do Coolify ("${operation}" não existe).`,
    );
  }
  const account = await target(context);
  return RUNNERS[operation as CoolifyOperation](account, context);
};
