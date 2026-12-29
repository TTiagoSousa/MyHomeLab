import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import {
  isMediaAppKind,
  MEDIA_APPS,
  MediaAppIssue,
  MediaAppKind,
} from 'src/media-stack/media-stack.client';
import { mediaAppClientFor } from 'src/connected-account/helpers/refreshMediaAppAccount';
import { VERSION_SOURCES } from 'src/connected-account/helpers/checkAppVersion';
import { cleanVersion, compareVersions } from 'src/integrations/releases';
import { updateLabel } from 'src/app-update/helpers/updateFields';
import { MediaAppOperation, mediaAppOperation } from '../mediaAppOperations';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

/**
 * O nó "Filmes e séries", sem IA: o Radarr, o Sonarr, o Prowlarr, o Bazarr ou o qBittorrent
 * ligados em Apps ligadas, com a chave de API ou o login guardados. Vê o estado (e se o login
 * ainda entra), os avisos de saúde que a própria app dá, a fila e a versão. As versões leem-se
 * onde o "Ver atualizações" da app as lê, para o passo e a página dizerem o mesmo. Não instala
 * nada: abre a versão nova para estudo, e a instalação é a do fluxo das atualizações.
 */

const done = (
  output: Record<string, unknown>,
  summary: string,
): NodeResult => ({ output, summary });

/** A app escolhida no passo e a conta dela (ou a única ligada). */
async function target(context: NodeContext) {
  const kind = configText(context, 'app');
  if (!isMediaAppKind(kind)) {
    throw new Error(
      'Escolhe a app no passo: Radarr, Sonarr, Prowlarr, Bazarr ou qBittorrent.',
    );
  }
  const name = MEDIA_APPS[kind].name;
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider[kind],
    )
  ).filter((account) => account.isActive && account.baseUrl);
  if (!accounts.length) {
    throw new Error(
      `Não há nenhum ${name} ligado. Liga-o em Apps ligadas → ${name}.`,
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
        ? `O ${name} escolhido já não está ligado: escolhe outro no passo.`
        : `Há ${accounts.length} ${name} ligados: escolhe um no passo.`,
    );
  }
  return { kind, name, account };
}

interface Target {
  kind: MediaAppKind;
  name: string;
  account: ConnectedAccount;
}

const issueText = (issues: MediaAppIssue[]) =>
  issues
    .map((issue) => [issue.source, issue.message].filter(Boolean).join(': '))
    .join('\n');

async function statusGet({ name, account }: Target) {
  const status = await mediaAppClientFor(account).status();
  const errors = status.issues.filter((issue) => issue.level === 'error');
  return done(
    {
      app: name,
      version: status.version,
      loggedIn: status.loggedIn,
      items: status.items,
      missing: status.missing,
      queue: status.queue,
      issues: status.issues.length,
      errors: errors.length,
      details: status.details.join(' · '),
      ...(status.transfer ? { transfer: status.transfer } : {}),
    },
    `${name} ${status.version}, login ok, ${status.queue} na fila, ${status.issues.length} avisos`,
  );
}

async function healthList({ name, account }: Target) {
  const issues = await mediaAppClientFor(account).health();
  const errors = issues.filter((issue) => issue.level === 'error').length;
  const warnings = issues.filter((issue) => issue.level === 'warning').length;
  return done(
    {
      count: issues.length,
      errors,
      warnings,
      issues,
      text: issueText(issues),
    },
    issues.length
      ? `${name}: ${errors} erros e ${warnings} avisos`
      : `${name}: sem avisos de saúde`,
  );
}

async function queueList({ name, account }: Target) {
  const items = await mediaAppClientFor(account).queue();
  const failed = items.filter((item) => item.error).length;
  return done(
    {
      count: items.length,
      failed,
      items,
      text: items
        .map(
          (item) =>
            `${item.title} (${item.status}${item.progress !== null ? `, ${item.progress}%` : ''}${item.error ? `: ${item.error}` : ''})`,
        )
        .join('\n'),
    },
    items.length
      ? `${name}: ${items.length} na fila${failed ? `, ${failed} com problemas` : ''}`
      : `${name}: a fila está vazia`,
  );
}

/** A versão instalada e a mais recente, lidas agora (não grava nada). */
async function updatesList({ kind, name, account }: Target) {
  const source = VERSION_SOURCES[ConnectionProvider[kind]];
  if (!source) throw new Error(`O ${name} não diz a versão.`);
  const installed = cleanVersion(await source.installed(account));
  const latest = await source.latest(installed);
  if (!latest) throw new Error(`Não consegui ler as releases do ${name}.`);
  const newest = cleanVersion(latest.version);
  const pending = compareVersions(newest, installed) > 0;
  return done(
    {
      count: 1,
      pending: pending ? 1 : 0,
      installed,
      latest: newest,
      updates: pending ? [{ title: name, installed, latest: newest }] : [],
      text: pending ? `${name}: ${installed} → ${newest}` : '',
    },
    pending
      ? `versão nova do ${name}: ${installed} → ${newest}`
      : `${name} na versão mais recente (${installed})`,
  );
}

/** A versão nova vai para Espera por estudo, na sua tarefa (como no Jellyfin). */
async function updatesOpen({ account }: Target, context: NodeContext) {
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

type Runner = (app: Target, context: NodeContext) => Promise<NodeResult>;

const RUNNERS: Record<MediaAppOperation, Runner> = {
  'status.get': statusGet,
  'health.list': healthList,
  'queue.list': queueList,
  'updates.list': updatesList,
  'updates.open': updatesOpen,
};

/** "Filmes e séries": a operação escolhida na app escolhida. */
export const runMediaApp: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'status.get';
  if (!mediaAppOperation(operation)) {
    throw new Error(`Escolhe a operação do passo ("${operation}" não existe).`);
  }
  return RUNNERS[operation as MediaAppOperation](
    await target(context),
    context,
  );
};
