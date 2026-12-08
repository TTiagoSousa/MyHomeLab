import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import {
  createTrekAdminClient,
  fetchTrekAppConfig,
  TREK_REPOSITORY,
  TrekRawBackup,
} from 'src/trek/trek.client';
import {
  isReadOnlyTool,
  trekMcpCall,
  trekMcpOf,
  trekMcpTools,
} from 'src/trek/trekMcp.client';
import {
  cleanVersion,
  compareVersions,
  latestGithubRelease,
} from 'src/integrations/releases';
import { updateLabel } from 'src/app-update/helpers/updateFields';
import { renderTemplate } from '../helpers/renderTemplate';
import { TrekOperation, trekOperation } from '../trekOperations';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

/**
 * O nó "TREK", sem IA: a versão vem da configuração pública, as viagens e as outras
 * leituras do MCP do TREK (o cliente máquina em Apps ligadas → TREK) e os backups do
 * login de admin. Pelo MCP só se lê: mudar viagens é do agente de viagens.
 */

const TEXT_MAX = 20_000;

const done = (
  output: Record<string, unknown>,
  summary: string,
): NodeResult => ({ output, summary });

/** Um campo com {{…}} já trocado. */
const field = (context: NodeContext, key: string) =>
  renderTemplate(configText(context, key), context.outputs).trim();

const cut = (text: string) =>
  text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX)}…` : text;

/** O TREK escolhido (ou o único ligado). */
async function target(context: NodeContext) {
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider.TREK,
    )
  ).filter((account) => account.isActive && account.baseUrl);
  if (!accounts.length) {
    throw new Error(
      'Não há nenhum TREK ligado. Liga-o em Apps ligadas → TREK.',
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
        ? 'O TREK escolhido já não está ligado: escolhe outro no passo.'
        : `Há ${accounts.length} TREK ligados: escolhe um no passo.`,
    );
  }
  return account;
}

function mcpOf(account: ConnectedAccount) {
  const credentials = trekMcpOf(account);
  if (!credentials) {
    throw new Error(
      'Este TREK não tem o cliente MCP ligado (Apps ligadas → TREK → Conta → Cliente MCP).',
    );
  }
  return credentials;
}

function adminOf(account: ConnectedAccount) {
  if (!account.username || !account.appPassword) {
    throw new Error(
      'O TREK já não tem a password de admin guardada: liga-o outra vez.',
    );
  }
  return createTrekAdminClient(
    account.baseUrl!,
    account.username,
    account.appPassword,
  );
}

/** Uma ferramenta de leitura do MCP; um erro do TREK faz falhar o passo. */
async function readTool(
  account: ConnectedAccount,
  name: string,
  args: Record<string, unknown>,
) {
  const credentials = mcpOf(account);
  const tool = (await trekMcpTools(credentials)).find(
    (item) => item.name === name,
  );
  if (!tool) throw new Error(`O TREK não tem a ferramenta "${name}".`);
  if (!isReadOnlyTool(tool)) {
    throw new Error(
      `${name} muda o TREK: neste passo só se lê (para mudar, usa o agente de viagens).`,
    );
  }
  const result = await trekMcpCall(credentials, name, args);
  if (result.isError) throw new Error(`O TREK recusou ${name}: ${result.text}`);
  return result.text;
}

async function healthGet(account: ConnectedAccount) {
  const config = await fetchTrekAppConfig(account.baseUrl!);
  const registrationOpen = Boolean(
    config.allow_registration &&
    (config.password_registration || config.oidc_registration),
  );
  return done(
    {
      version: config.version ?? null,
      registrationOpen,
      timezone: config.timezone ?? null,
      mcp: Boolean(trekMcpOf(account)),
    },
    `versão ${config.version ?? '?'}${registrationOpen ? ', com o registo aberto' : ''}`,
  );
}

async function tripsList(account: ConnectedAccount) {
  const text = await readTool(account, 'list_trips', {});
  return done({ text: cut(text) }, text ? 'viagens lidas' : 'nenhuma viagem');
}

async function toolRead(account: ConnectedAccount, context: NodeContext) {
  const name = field(context, 'tool');
  if (!name) throw new Error('Diz a ferramenta do TREK (ex.: get_trip).');
  const raw = field(context, 'arguments');
  let args: unknown;
  try {
    args = JSON.parse(raw || '{}');
  } catch {
    throw new Error('Os argumentos têm de ser um objeto JSON: {"trip_id": 1}.');
  }
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    throw new Error('Os argumentos têm de ser um objeto JSON.');
  }
  const text = await readTool(account, name, args as Record<string, unknown>);
  return done({ tool: name, text: cut(text) }, `${name}: lido`);
}

const backupView = (backup: TrekRawBackup) => ({
  file: backup.filename,
  sizeMb: Math.round((backup.size / 1_048_576) * 10) / 10,
  createdAt: backup.created_at,
});

async function backupsList(account: ConnectedAccount) {
  const backups = (await adminOf(account).listBackups())
    .map(backupView)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  return done(
    {
      count: backups.length,
      last: backups[0] ?? null,
      backups,
      text: backups
        .map((item) => `${item.createdAt}: ${item.file} (${item.sizeMb} MB)`)
        .join('\n'),
    },
    backups.length
      ? `${backups.length} backups, o último a ${backups[0].createdAt}`
      : 'nenhum backup',
  );
}

async function backupCreate(account: ConnectedAccount) {
  const backup = backupView(await adminOf(account).createBackup());
  return done(backup, `backup ${backup.file} (${backup.sizeMb} MB)`);
}

/** A versão instalada e a mais recente, lidas agora (não grava nada). */
async function updatesList(account: ConnectedAccount) {
  const config = await fetchTrekAppConfig(account.baseUrl!);
  const installed = cleanVersion(config.version ?? '');
  const latest = await latestGithubRelease(TREK_REPOSITORY);
  if (!latest) throw new Error('Não consegui ler as releases do TREK.');
  const pending = compareVersions(latest.version, installed) > 0;
  return done(
    {
      count: 1,
      pending: pending ? 1 : 0,
      installed,
      latest: latest.version,
      updates: pending
        ? [{ title: 'TREK', installed, latest: latest.version }]
        : [],
      text: pending ? `TREK: ${installed} → ${latest.version}` : '',
    },
    pending
      ? `versão nova: ${installed} → ${latest.version}`
      : `na versão mais recente (${installed})`,
  );
}

/** A versão nova vai para Espera por estudo (como no openGym). */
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

const RUNNERS: Record<TrekOperation, Runner> = {
  'health.get': healthGet,
  'trips.list': tripsList,
  'tool.read': toolRead,
  'backups.list': backupsList,
  'backup.create': backupCreate,
  'updates.list': updatesList,
  'updates.open': updatesOpen,
};

/** "TREK": a operação escolhida no TREK escolhido. */
export const runTrek: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'health.get';
  if (!trekOperation(operation)) {
    throw new Error(`Escolhe a operação do TREK ("${operation}" não existe).`);
  }
  const account = await target(context);
  return RUNNERS[operation as TrekOperation](account, context);
};
