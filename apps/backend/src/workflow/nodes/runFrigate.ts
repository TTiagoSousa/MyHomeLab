import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import { createFrigateClient, frigateTag } from 'src/frigate/frigate.client';
import { VERSION_SOURCES } from 'src/connected-account/helpers/checkAppVersion';
import { cleanVersion, compareVersions } from 'src/integrations/releases';
import { updateLabel } from 'src/app-update/helpers/updateFields';
import { FrigateOperation, frigateOperation } from '../frigateOperations';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

/**
 * O nó "Frigate", sem IA: a versão (em /api/version) e o estado (as câmaras), com o
 * endereço e o login guardados em Apps ligadas → Frigate. As versões leem-se onde o "Ver
 * atualizações" da app as lê (a API do Frigate e as releases no GitHub), para o passo e a
 * página dizerem o mesmo. Não instala nada: abre a versão nova para estudo, e a instalação
 * (a imagem do contentor, com snapshot) é a do fluxo das atualizações.
 */

const done = (
  output: Record<string, unknown>,
  summary: string,
): NodeResult => ({ output, summary });

/** O Frigate escolhido (ou o único ligado). */
async function target(context: NodeContext) {
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider.FRIGATE,
    )
  ).filter((account) => account.isActive && account.baseUrl);
  if (!accounts.length) {
    throw new Error(
      'Não há nenhum Frigate ligado. Liga-o em Apps ligadas → Frigate.',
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
        ? 'O Frigate escolhido já não está ligado: escolhe outro no passo.'
        : `Há ${accounts.length} Frigate ligados: escolhe um no passo.`,
    );
  }
  return account;
}

const clientOf = (account: ConnectedAccount) =>
  createFrigateClient({
    baseUrl: account.baseUrl!,
    username: account.username,
    password: account.accessToken,
  });

async function statusGet(account: ConnectedAccount) {
  const client = clientOf(account);
  const [version, stats] = await Promise.all([
    client.version(),
    client.stats(),
  ]);
  const cameras = Object.entries(stats.cameras ?? {}).map(([name, camera]) => ({
    name,
    fps: camera.camera_fps ?? 0,
  }));
  const stopped = cameras.filter((camera) => !camera.fps).map((c) => c.name);
  const installed = cleanVersion(frigateTag(version));
  return done(
    {
      version: installed,
      cameras: cameras.length,
      stopped,
      detectors: Object.keys(stats.detectors ?? {}),
      uptimeSeconds: stats.service?.uptime ?? null,
    },
    `versão ${installed}, ${cameras.length} câmaras${stopped.length ? ` (sem imagem: ${stopped.join(', ')})` : ''}`,
  );
}

/** A versão instalada e a mais recente, lidas agora (não grava nada). */
async function updatesList(account: ConnectedAccount) {
  const source = VERSION_SOURCES[ConnectionProvider.FRIGATE];
  if (!source) throw new Error('O Frigate não diz a versão.');
  const installed = cleanVersion(await source.installed(account));
  const latest = await source.latest(installed);
  if (!latest) throw new Error('Não consegui ler as releases do Frigate.');
  const newest = cleanVersion(latest.version);
  const pending = compareVersions(newest, installed) > 0;
  return done(
    {
      count: 1,
      pending: pending ? 1 : 0,
      installed,
      latest: newest,
      updates: pending ? [{ title: 'Frigate', installed, latest: newest }] : [],
      text: pending ? `Frigate: ${installed} → ${newest}` : '',
    },
    pending
      ? `versão nova: ${installed} → ${newest}`
      : `na versão mais recente (${installed})`,
  );
}

/** A versão nova vai para Espera por estudo, na sua tarefa (como no Dispatcharr). */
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

const RUNNERS: Record<FrigateOperation, Runner> = {
  'status.get': statusGet,
  'updates.list': updatesList,
  'updates.open': updatesOpen,
};

/** "Frigate": a operação escolhida no Frigate escolhido. */
export const runFrigate: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'status.get';
  if (!frigateOperation(operation)) {
    throw new Error(
      `Escolhe a operação do Frigate ("${operation}" não existe).`,
    );
  }
  const account = await target(context);
  return RUNNERS[operation as FrigateOperation](account, context);
};
