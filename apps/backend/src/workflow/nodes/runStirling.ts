import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import { createStirlingClient } from 'src/stirling/stirling.client';
import { VERSION_SOURCES } from 'src/connected-account/helpers/checkAppVersion';
import { cleanVersion, compareVersions } from 'src/integrations/releases';
import { updateLabel } from 'src/app-update/helpers/updateFields';
import { StirlingOperation, stirlingOperation } from '../stirlingOperations';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

/**
 * O nó "Stirling-PDF", sem IA: a versão e o estado (em /api/v1/info/status), com a chave
 * de API guardada em Apps ligadas → Stirling-PDF. As versões leem-se onde o "Ver
 * atualizações" da app as lê (a API do Stirling e as releases no GitHub), para o passo e a
 * página dizerem o mesmo. Não instala nada: abre a versão nova para estudo.
 */

const done = (
  output: Record<string, unknown>,
  summary: string,
): NodeResult => ({ output, summary });

/** O Stirling-PDF escolhido (ou o único ligado). */
async function target(context: NodeContext) {
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider.STIRLING_PDF,
    )
  ).filter(
    (account) => account.isActive && account.baseUrl && account.accessToken,
  );
  if (!accounts.length) {
    throw new Error(
      'Não há nenhum Stirling-PDF ligado. Liga-o em Apps ligadas → Stirling-PDF.',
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
        ? 'O Stirling-PDF escolhido já não está ligado: escolhe outro no passo.'
        : `Há ${accounts.length} Stirling-PDF ligados: escolhe um no passo.`,
    );
  }
  return account;
}

/** A versão instalada e a mais recente, pela mesma fonte da página da app. */
function versionSource() {
  const source = VERSION_SOURCES[ConnectionProvider.STIRLING_PDF];
  if (!source) throw new Error('O Stirling-PDF não diz a versão.');
  return source;
}

async function statusGet(account: ConnectedAccount) {
  const status = await createStirlingClient(
    account.baseUrl!,
    account.accessToken!,
  ).status();
  const version = cleanVersion(status.version);
  return done(
    { version, status: status.status },
    `versão ${version || '?'}, ${status.status === 'UP' ? 'a responder' : status.status || 'sem estado'}`,
  );
}

/** A versão instalada e a mais recente, lidas agora (não grava nada). */
async function updatesList(account: ConnectedAccount) {
  const source = versionSource();
  const installed = cleanVersion(await source.installed(account));
  const latest = await source.latest(installed);
  if (!latest) throw new Error('Não consegui ler as releases do Stirling-PDF.');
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
              title: 'Stirling-PDF',
              installed,
              latest: cleanVersion(latest.version),
            },
          ]
        : [],
      text: pending
        ? `Stirling-PDF: ${installed} → ${cleanVersion(latest.version)}`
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

const RUNNERS: Record<StirlingOperation, Runner> = {
  'status.get': statusGet,
  'updates.list': updatesList,
  'updates.open': updatesOpen,
};

/** "Stirling-PDF": a operação escolhida no Stirling-PDF escolhido. */
export const runStirling: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'status.get';
  if (!stirlingOperation(operation)) {
    throw new Error(
      `Escolhe a operação do Stirling-PDF ("${operation}" não existe).`,
    );
  }
  const account = await target(context);
  return RUNNERS[operation as StirlingOperation](account, context);
};
