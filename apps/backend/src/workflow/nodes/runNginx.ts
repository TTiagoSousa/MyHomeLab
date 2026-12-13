import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import {
  createNginxProxyManagerClient,
  nginxProxyManagerVersion,
} from 'src/nginx-proxy-manager/nginx-proxy-manager.client';
import { VERSION_SOURCES } from 'src/connected-account/helpers/checkAppVersion';
import { cleanVersion, compareVersions } from 'src/integrations/releases';
import { updateLabel } from 'src/app-update/helpers/updateFields';
import { NginxOperation, nginxOperation } from '../nginxOperations';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

/**
 * O nó "Nginx Proxy Manager", sem IA: a versão (em /api/) e a conta guardada em Apps ligadas
 * → Nginx Proxy Manager (o email e a password do utilizador do MyHomeLab). As versões leem-se
 * onde o "Ver atualizações" da app as lê (a API do NPM e as releases no GitHub), para o passo
 * e a página dizerem o mesmo.
 * Não instala nada: abre a versão nova para estudo, e a instalação (docker compose na
 * máquina, com snapshot) é a do fluxo das atualizações.
 */

const done = (
  output: Record<string, unknown>,
  summary: string,
): NodeResult => ({ output, summary });

/** O Nginx Proxy Manager escolhido (ou o único ligado). */
async function target(context: NodeContext) {
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider.NGINX_PROXY_MANAGER,
    )
  ).filter(
    (account) =>
      account.isActive &&
      account.baseUrl &&
      account.username &&
      account.appPassword,
  );
  if (!accounts.length) {
    throw new Error(
      'Não há nenhum Nginx Proxy Manager ligado. Liga-o em Apps ligadas → Nginx Proxy Manager.',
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
        ? 'O Nginx Proxy Manager escolhido já não está ligado: escolhe outro no passo.'
        : `Há ${accounts.length} Nginx Proxy Manager ligados: escolhe um no passo.`,
    );
  }
  return account;
}

/** A versão instalada e a mais recente, pela mesma fonte da página da app. */
function versionSource() {
  const source = VERSION_SOURCES[ConnectionProvider.NGINX_PROXY_MANAGER];
  if (!source) throw new Error('O Nginx Proxy Manager não diz a versão.');
  return source;
}

/** Os certificados que acabam dentro deste número de dias contam como "a acabar". */
const EXPIRING_DAYS = 14;

async function statusGet(account: ConnectedAccount) {
  const client = createNginxProxyManagerClient(
    account.baseUrl!,
    account.username!,
    account.appPassword!,
  );
  const [version, user, hosts, certificates] = await Promise.all([
    nginxProxyManagerVersion(account.baseUrl!),
    client.me(),
    client.proxyHosts(),
    client.certificates(),
  ]);
  const limit = Date.now() + EXPIRING_DAYS * 24 * 60 * 60 * 1000;
  const expiring = certificates.filter((certificate) => {
    const ends = certificate.expires_on
      ? Date.parse(certificate.expires_on)
      : NaN;
    return !Number.isNaN(ends) && ends < limit;
  });
  return done(
    {
      version: cleanVersion(version),
      user: user.email,
      admin: (user.roles ?? []).includes('admin'),
      proxyHosts: hosts.length,
      certificates: certificates.length,
      expiringCertificates: expiring.length,
      expiring: expiring.map((certificate) => ({
        name: certificate.nice_name || certificate.domain_names.join(', '),
        expiresOn: certificate.expires_on,
      })),
    },
    `versão ${cleanVersion(version)}, ${hosts.length} proxy hosts, ${certificates.length} certificados${expiring.length ? ` (${expiring.length} a acabar em ${EXPIRING_DAYS} dias)` : ''}`,
  );
}

/** A versão instalada e a mais recente, lidas agora (não grava nada). */
async function updatesList(account: ConnectedAccount) {
  const source = versionSource();
  const installed = cleanVersion(await source.installed(account));
  const latest = await source.latest(installed);
  if (!latest)
    throw new Error('Não consegui ler as releases do Nginx Proxy Manager.');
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
              title: 'Nginx Proxy Manager',
              installed,
              latest: cleanVersion(latest.version),
            },
          ]
        : [],
      text: pending
        ? `Nginx Proxy Manager: ${installed} → ${cleanVersion(latest.version)}`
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

const RUNNERS: Record<NginxOperation, Runner> = {
  'status.get': statusGet,
  'updates.list': updatesList,
  'updates.open': updatesOpen,
};

/** "Nginx Proxy Manager": a operação escolhida no NPM escolhido. */
export const runNginx: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'status.get';
  if (!nginxOperation(operation)) {
    throw new Error(
      `Escolhe a operação do Nginx Proxy Manager ("${operation}" não existe).`,
    );
  }
  const account = await target(context);
  return RUNNERS[operation as NginxOperation](account, context);
};
