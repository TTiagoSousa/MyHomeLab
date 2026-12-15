import {
  ConnectedAccount,
  ConnectionProvider,
  MonitorKind,
} from 'src/generated/prisma/client/client';
import { lisbonTime } from 'src/service-monitor/helpers/lisbonTime';
import { BackService, closeBack } from '../helpers/closeBack';
import {
  createClickhouseClient,
  num,
  quoteText,
} from 'src/clickhouse/clickhouse.client';
import { VERSION_SOURCES } from 'src/connected-account/helpers/checkAppVersion';
import { cleanVersion, compareVersions } from 'src/integrations/releases';
import { updateLabel } from 'src/app-update/helpers/updateFields';
import {
  ClickhouseOperation,
  clickhouseOperation,
} from '../clickhouseOperations';
import { NodeResult } from '../workflow.types';
import { databaseKey } from '../helpers/databaseKey';
import { saveDatabaseResults } from '../helpers/saveDatabaseResults';
import { NodeContext, NodeRunner, configList, configText } from './nodeContext';

/**
 * O nó "ClickHouse", sem IA: o servidor ligado em Apps ligadas → ClickHouse (o utilizador e a
 * password guardados). Lê o estado e as bases de dados, faz ping a uma base, a várias ou a
 * todas (cada uma tem de existir e responder; o resultado de cada base fica no PingResult,
 * como no passo "Ping", para o diagrama da Estrutura) e vê as atualizações pela mesma fonte do "Ver
 * atualizações" da app. Não instala nada: abre a versão nova para estudo.
 */

/** As bases do próprio ClickHouse, que não contam como bases criadas. */
const SYSTEM_DATABASES = ['system', 'INFORMATION_SCHEMA', 'information_schema'];

const done = (
  output: Record<string, unknown>,
  summary: string,
): NodeResult => ({ output, summary });

/** O ClickHouse escolhido (ou o único ligado). */
async function target(context: NodeContext) {
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider.CLICKHOUSE,
    )
  ).filter(
    (account) => account.isActive && account.baseUrl && account.accessToken,
  );
  if (!accounts.length) {
    throw new Error(
      'Não há nenhum ClickHouse ligado. Liga-o em Apps ligadas → ClickHouse.',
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
        ? 'O ClickHouse escolhido já não está ligado: escolhe outro no passo.'
        : `Há ${accounts.length} ClickHouse ligados: escolhe um no passo.`,
    );
  }
  return account;
}

const clientOf = (account: ConnectedAccount) =>
  createClickhouseClient(
    account.baseUrl!,
    account.username ?? '',
    account.accessToken!,
  );

interface DatabaseRow {
  name: string;
  engine: string;
  tables: number;
  rows: number;
  bytes: number;
}

/** As bases criadas (sem as do sistema), com as tabelas, as linhas e o espaço. */
async function databases(account: ConnectedAccount) {
  const result = await clientOf(account).select<DatabaseRow>(
    `SELECT d.name AS name, d.engine AS engine,
            countDistinct(t.name) AS tables,
            sum(t.total_rows) AS rows, sum(t.total_bytes) AS bytes
       FROM system.databases d
       LEFT JOIN system.tables t ON t.database = d.name
      WHERE d.name NOT IN (${SYSTEM_DATABASES.map(quoteText).join(', ')})
      GROUP BY d.name, d.engine
      ORDER BY d.name`,
  );
  return result.data.map((row) => ({
    name: row.name,
    engine: row.engine,
    tables: num(row.tables),
    rows: num(row.rows),
    bytes: num(row.bytes),
  }));
}

async function statusGet(account: ConnectedAccount) {
  const client = clientOf(account);
  const [who, list] = await Promise.all([client.whoami(), databases(account)]);
  const version = cleanVersion(who.version);
  return done(
    { version, user: who.user, databases: list.length },
    `versão ${version}, utilizador ${who.user}, ${list.length} bases de dados`,
  );
}

async function databasesList(account: ConnectedAccount) {
  const list = await databases(account);
  return done(
    {
      count: list.length,
      databases: list,
      names: list.map((item) => item.name),
    },
    list.length
      ? `${list.length} bases: ${list.map((item) => item.name).join(', ')}`
      : 'nenhuma base de dados criada',
  );
}

interface PingItem {
  key: string;
  name: string;
  server: string;
  accountId: string;
  latencyMs: number | null;
  tables: number | null;
  error: string | null;
  title: string;
}

/**
 * Ping a cada base escolhida (vazio = todas as criadas): o servidor tem de responder e a base
 * tem de existir. Cada uma diz quanto demorou e quantas tabelas tem; as que falham vão em
 * `down`, para os passos seguintes (Se → Para cada → Notificar / Tarefas).
 */
async function databasesPing(account: ConnectedAccount, context: NodeContext) {
  const client = clientOf(account);
  const server = account.displayName || 'ClickHouse';
  const chosen = configList(context, 'databases');
  let names = chosen;
  if (!names.length) {
    try {
      names = (await databases(account)).map((item) => item.name);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const item: PingItem = {
        key: `${account.id}:*`,
        name: server,
        server,
        accountId: account.id,
        latencyMs: null,
        tables: null,
        error: message,
        title: `${server} não responde`,
      };
      // Sem a lista, as bases que já se conheciam ficam em baixo (não cinzentas).
      await context.deps.prisma.pingResult.updateMany({
        where: { workflowId: context.workflow.id, nodeId: context.node.id },
        data: {
          up: false,
          latencyMs: null,
          error: message.slice(0, 500),
          checkedAt: new Date(),
        },
      });
      return pingResult([item], server);
    }
  }
  const items: PingItem[] = [];
  for (const name of names) {
    const started = Date.now();
    try {
      const result = await client.select<{ found: number; tables: number }>(
        `SELECT (SELECT count() FROM system.databases WHERE name = ${quoteText(name)}) AS found,
                (SELECT count() FROM system.tables WHERE database = ${quoteText(name)}) AS tables`,
      );
      const row = result.data[0];
      const found = num(row?.found) > 0;
      items.push({
        key: databaseKey(account.id, name),
        name,
        server,
        accountId: account.id,
        latencyMs: Date.now() - started,
        tables: found ? num(row?.tables) : null,
        error: found ? null : 'a base de dados não existe',
        title: `Base de dados ${name} em baixo · ${server}`,
      });
    } catch (error) {
      items.push({
        key: databaseKey(account.id, name),
        name,
        server,
        accountId: account.id,
        latencyMs: null,
        tables: null,
        error: error instanceof Error ? error.message : String(error),
        title: `Base de dados ${name} em baixo · ${server}`,
      });
    }
  }
  await saveDatabaseResults(context, account, items);
  const back = await closeRecovered(context, account, server, items);
  return pingResult(items, server, back);
}

/**
 * O que voltou fecha-se: o aviso, a tarefa e o cartão do quadro do servidor que não
 * respondia (a chave `<conta>:*`) e os de cada base que voltou a responder. Só o que este
 * workflow criou (pela chave ou pelo título no quadro); sem nada aberto não muda nada.
 */
async function closeRecovered(
  context: NodeContext,
  account: ConnectedAccount,
  server: string,
  items: PingItem[],
) {
  if (context.node.config.closeBack === false) return 0;
  const ok = items.filter((item) => !item.error);
  if (!ok.length) return 0;
  const service = (
    key: string,
    name: string,
    title: string,
    ms: number | null,
  ): BackService => ({
    target: {
      key,
      name,
      url: account.baseUrl ?? '',
      kind: MonitorKind.HTTP,
      server,
      vmid: null,
      accountId: null,
      serverConnectionId: null,
    },
    title,
    ms,
  });
  const services = [
    service(
      `${account.id}:*`,
      server,
      `${server} não responde`,
      ok[0].latencyMs,
    ),
    ...ok.map((item) =>
      service(item.key, item.name, item.title, item.latencyMs),
    ),
  ];
  const closed = await closeBack(context, services, lisbonTime(new Date()));
  return closed.filter(
    (item) => item.notifications + item.tasks + item.boardTasks > 0,
  ).length;
}

function pingResult(items: PingItem[], server: string, backCount = 0) {
  const down = items.filter((item) => item.error);
  const ok = items.filter((item) => !item.error);
  return done(
    {
      total: items.length,
      downCount: down.length,
      backCount,
      down,
      ok,
      items,
      text: down.map((item) => `${item.name}: ${item.error}`).join('\n'),
    },
    !items.length
      ? `nenhuma base de dados para testar em ${server}`
      : down.length
        ? `${down.length} de ${items.length} em baixo: ${down.map((item) => item.name).join(', ')}`
        : `${items.length} a responder`,
  );
}

/** A versão instalada e a mais recente, pela mesma fonte da página da app. */
function versionSource() {
  const source = VERSION_SOURCES[ConnectionProvider.CLICKHOUSE];
  if (!source) throw new Error('O ClickHouse não diz a versão.');
  return source;
}

/** A versão instalada e a mais recente da mesma linha, lidas agora (não grava nada). */
async function updatesList(account: ConnectedAccount) {
  const source = versionSource();
  const installed = cleanVersion(await source.installed(account));
  const latest = await source.latest(installed);
  if (!latest) throw new Error('Não consegui ler as releases do ClickHouse.');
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
              title: 'ClickHouse',
              installed,
              latest: cleanVersion(latest.version),
            },
          ]
        : [],
      text: pending
        ? `ClickHouse: ${installed} → ${cleanVersion(latest.version)}`
        : '',
    },
    pending
      ? `versão nova: ${installed} → ${cleanVersion(latest.version)}`
      : `na versão mais recente da linha (${installed})`,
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

const RUNNERS: Record<ClickhouseOperation, Runner> = {
  'status.get': statusGet,
  'databases.list': databasesList,
  'databases.ping': databasesPing,
  'updates.list': updatesList,
  'updates.open': updatesOpen,
};

/** "ClickHouse": a operação escolhida no ClickHouse escolhido. */
export const runClickhouse: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'status.get';
  if (!clickhouseOperation(operation)) {
    throw new Error(
      `Escolhe a operação do ClickHouse ("${operation}" não existe).`,
    );
  }
  const account = await target(context);
  return RUNNERS[operation as ClickhouseOperation](account, context);
};
