import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import { createPbsClient, pbsFullVersion } from 'src/pbs/pbs.client';
import { VERSION_SOURCES } from 'src/connected-account/helpers/checkAppVersion';
import { cleanVersion, compareVersions } from 'src/integrations/releases';
import { isHostUpdate, updateLabel } from 'src/app-update/helpers/updateFields';
import {
  PbsLatestBackup,
  latestPbsBackups,
} from 'src/pbs/helpers/latestPbsBackups';
import { lisbon } from 'src/app-update/helpers/updateDates';
import { renderTemplate } from '../helpers/renderTemplate';
import { createProxmoxClient } from 'src/proxmox/proxmox.client';
import { toProxmoxConnection } from 'src/server-connection/server-connection.service';
import { guestBackupJobs } from 'src/proxmox/helpers/guestBackupJobs';
import { PbsOperation, pbsOperation } from '../pbsOperations';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

/**
 * O nó "PBS", sem IA: a versão, o servidor e o espaço dos datastores do Proxmox Backup Server
 * ligado em Apps ligadas → PBS (o token de API). As versões leem-se onde o "Ver atualizações"
 * da app as lê (a API do PBS e o apt público da Proxmox), para o passo e a página dizerem o
 * mesmo. Não instala nada: abre a versão nova para estudo.
 */

/** A partir de quanto um datastore conta como cheio, por omissão (em %). */
const DEFAULT_FULL_PERCENT = 85;

const done = (
  output: Record<string, unknown>,
  summary: string,
): NodeResult => ({ output, summary });

/** O PBS escolhido (ou o único ligado). */
async function target(context: NodeContext) {
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider.PBS,
    )
  ).filter(
    (account) =>
      account.isActive &&
      account.baseUrl &&
      account.accessToken &&
      account.username,
  );
  if (!accounts.length) {
    throw new Error('Não há nenhum PBS ligado. Liga-o em Apps ligadas → PBS.');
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
        ? 'O PBS escolhido já não está ligado: escolhe outro no passo.'
        : `Há ${accounts.length} PBS ligados: escolhe um no passo.`,
    );
  }
  return account;
}

const clientFor = (account: ConnectedAccount) =>
  createPbsClient({
    baseUrl: account.baseUrl!,
    tokenId: account.username!,
    tokenSecret: account.accessToken!,
    fingerprint: account.tlsFingerprint,
  });

function versionSource() {
  const source = VERSION_SOURCES[ConnectionProvider.PBS];
  if (!source) throw new Error('O PBS não diz a versão.');
  return source;
}

const GIB = 1024 ** 3;
const gib = (bytes: number | null) =>
  bytes == null ? null : Math.round((bytes / GIB) * 10) / 10;

/** Os datastores com o espaço; "full" quando passam do limite ou o PBS dá erro neles. */
async function datastoreItems(account: ConnectedAccount, fullPercent: number) {
  const datastores = await clientFor(account).datastoreUsage();
  return datastores
    .map((item) => {
      const percent =
        item.used != null && item.total
          ? Math.round((item.used / item.total) * 1000) / 10
          : null;
      const full = Boolean(item.error) || (percent ?? 0) >= fullPercent;
      return {
        key: `pbs:${account.id}:${item.store}`,
        name: item.store,
        usedGb: gib(item.used ?? null),
        totalGb: gib(item.total ?? null),
        availGb: gib(item.avail ?? null),
        percent,
        error: item.error ?? null,
        full,
        title: item.error
          ? `Datastore ${item.store} do PBS com erro`
          : `Datastore ${item.store} do PBS a ${percent}%`,
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

const fullPercentOf = (context: NodeContext) => {
  const value = Number(context.node.config.fullPercent);
  return Number.isFinite(value) && value > 0 && value <= 100
    ? value
    : DEFAULT_FULL_PERCENT;
};

async function statusGet(account: ConnectedAccount, context: NodeContext) {
  const client = clientFor(account);
  const [version, node, items] = await Promise.all([
    client.version(),
    client.nodeStatus().catch(() => null),
    datastoreItems(account, fullPercentOf(context)),
  ]);
  const full = items.filter((item) => item.full);
  const installed = pbsFullVersion(version);
  return done(
    {
      version: installed,
      uptime: node?.uptime ?? null,
      datastores: items.length,
      fullCount: full.length,
      full,
    },
    `versão ${installed}, ${items.length} datastores${full.length ? `, ${full.length} quase cheios` : ''}`,
  );
}

/** Os datastores com o espaço, para o Se → Para cada → Notificar / Tarefas (como o Ping). */
async function datastoresList(account: ConnectedAccount, context: NodeContext) {
  const fullPercent = fullPercentOf(context);
  const items = await datastoreItems(account, fullPercent);
  const full = items.filter((item) => item.full);
  return done(
    {
      total: items.length,
      fullCount: full.length,
      full,
      ok: items.filter((item) => !item.full),
      items,
      text: full.length
        ? `Datastores do PBS quase cheios (≥ ${fullPercent}%) ou com erro: ${full.map((item) => (item.error ? `${item.name} (${item.error})` : `${item.name} (${item.percent}%)`)).join(', ')}`
        : `Os ${items.length} datastores do PBS têm espaço.`,
    },
    full.length
      ? `${full.length} de ${items.length} quase cheios`
      : `${items.length} com espaço`,
  );
}

async function updatesList(account: ConnectedAccount) {
  const source = versionSource();
  const installed = cleanVersion(await source.installed(account));
  const latest = await source.latest(installed);
  if (!latest) {
    throw new Error('Não consegui ler as versões no repositório da Proxmox.');
  }
  const newest = cleanVersion(latest.version);
  const pending = compareVersions(newest, installed) > 0;
  return done(
    {
      count: 1,
      pending: pending ? 1 : 0,
      installed,
      latest: newest,
      updates: pending
        ? [{ title: 'Proxmox Backup Server', installed, latest: newest }]
        : [],
      text: pending ? `PBS: ${installed} → ${newest}` : '',
    },
    pending
      ? `versão nova: ${installed} → ${newest}`
      : `na versão mais recente (${installed})`,
  );
}

/** A versão nova vai para Espera por estudo, na sua tarefa (como no Coolify). */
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

const DEFAULT_MAX_AGE_HOURS = 48;

const hoursSince = (date: Date) =>
  Math.round(((Date.now() - date.getTime()) / 3_600_000) * 10) / 10;

/** O Proxmox da máquina: o da app ligada, ou o único ligado. */
async function proxmoxFor(context: NodeContext, serverId: string | null) {
  const servers = await context.deps.prisma.serverConnection.findMany({
    where: {
      userId: context.userId,
      ...(serverId ? { id: serverId } : {}),
    },
  });
  return servers.length === 1
    ? createProxmoxClient(toProxmoxConnection(servers[0]))
    : null;
}

/**
 * "Backup recente?": a máquina (CT/VM) tem um backup com menos de N horas? Vê no PBS (todos
 * os datastores e namespaces) e no Proxmox (as tarefas de backup automático que a apanham e
 * os backups nos storages delas). A máquina é a da atualização ({{pegar.updateId}} → a app
 * ligada e o CT/VM dela) ou um VMID escrito.
 * - passou: há um backup recente;
 * - aguardaBackup: ainda não, mas uma tarefa de backup automático apanha a máquina — a
 *   atualização fica onde está (com uma nota) para a próxima volta;
 * - falhou: sem backup recente nem backup automático — com uma atualização, passa a
 *   Waiting for reply com a razão, como nas Validações.
 */
async function backupsCheck(account: ConnectedAccount, context: NodeContext) {
  const updateId = renderTemplate(
    configText(context, 'updateId'),
    context.outputs,
  ).trim();
  const written = renderTemplate(
    configText(context, 'vmid'),
    context.outputs,
  ).trim();
  if (!updateId && !written) {
    throw new Error(
      'Escolhe a atualização (ex.: {{pegar.updateId}}) ou escreve o VMID.',
    );
  }
  const update = updateId
    ? await context.deps.updateFlow.get(context.userId, updateId)
    : null;
  const maxAge =
    Number(context.node.config.maxAgeHours) > 0
      ? Number(context.node.config.maxAgeHours)
      : DEFAULT_MAX_AGE_HOURS;
  const vmid =
    written ||
    (update ? String(update.guestVmid ?? update.account?.guestVmid ?? '') : '');
  const label = update ? `${updateLabel(update)} ${update.toVersion}` : null;
  const real = context.runId !== 'teste';
  const fail = async (detail: string, extra: Record<string, unknown> = {}) => {
    if (update && real) {
      await context.deps.updateFlow.failChecks(update, [
        { name: 'Backup no PBS', ok: false, detail },
      ]);
    }
    return {
      output: { ok: false, vmid: vmid || null, label, text: detail, ...extra },
      port: 'falhou',
      summary: detail,
    };
  };
  if (update && !written && isHostUpdate(update)) {
    return fail(
      'É o próprio host do Proxmox: o PBS não guarda backups do host, decide tu.',
    );
  }
  if (!vmid || !/^\d+$/.test(vmid)) {
    return fail(
      'A app não está ligada a um CT/VM (Apps ligadas → a app → máquina): não sei que backup ver.',
    );
  }

  const pbs = await latestPbsBackups(clientFor(account)).catch(
    (error: unknown) => ({
      items: [] as PbsLatestBackup[],
      stores: 0,
      errors: [error instanceof Error ? error.message : String(error)],
    }),
  );
  const fromPbs = pbs.items.find(
    (item) => item.id === vmid && item.type !== 'host',
  );
  const proxmox = await proxmoxFor(
    context,
    update?.account?.serverConnectionId ?? update?.serverConnectionId ?? null,
  );
  const fromProxmox = proxmox
    ? await guestBackupJobs(proxmox, Number(vmid))
    : null;

  const kind = fromPbs?.type ?? fromProxmox?.type ?? null;
  const machine =
    kind === 'vm'
      ? `VM ${vmid}`
      : kind === 'ct'
        ? `CT ${vmid}`
        : `CT/VM ${vmid}`;
  const candidates = [
    fromPbs ? { at: fromPbs.at, where: `PBS ${fromPbs.store}` } : null,
    fromProxmox?.latest
      ? {
          at: fromProxmox.latest.at,
          where: `Proxmox, storage ${fromProxmox.latest.storage}`,
        }
      : null,
  ].filter((item): item is { at: Date; where: string } => Boolean(item));
  const newest = candidates.sort(
    (left, right) => right.at.getTime() - left.at.getTime(),
  )[0];
  const jobs = fromProxmox?.jobs ?? [];
  const jobText = jobs
    .map(
      (job) =>
        `«${job.id}» (${job.schedule ?? 'sem horário'} → ${job.storage ?? '?'}${job['next-run'] ? `, próxima ${lisbon(new Date(job['next-run'] * 1000))}` : ''})`,
    )
    .join(', ');
  const pbsBlind = !pbs.stores
    ? ' O token do PBS não vê nenhum datastore: dá-lhe o papel DatastoreAudit no datastore (ao próprio token, se tiver «Privilege Separation»).'
    : '';
  const base = {
    vmid,
    machine,
    label,
    at: newest?.at.toISOString() ?? null,
    ageHours: newest ? hoursSince(newest.at) : null,
    source: newest?.where ?? null,
    automatic: jobs.length > 0,
    jobs: jobs.map((job) => job.id),
    pbsDatastores: pbs.stores,
    errors: [...pbs.errors, ...(fromProxmox?.errors ?? [])],
  };

  if (newest && hoursSince(newest.at) <= maxAge) {
    const text = `Backup (${machine}) de ${lisbon(newest.at)} (há ${hoursSince(newest.at)} h) no ${newest.where}${jobs.length ? `; backup automático ${jobText}` : ''}.`;
    return {
      output: { ok: true, text, ...base },
      port: 'passou',
      summary: text,
    };
  }
  const last = newest
    ? `o último é de ${lisbon(newest.at)} (há ${hoursSince(newest.at)} h, no ${newest.where})`
    : 'não encontrei nenhum';
  if (jobs.length) {
    const text = `Sem backup (${machine}) com menos de ${maxAge} h (${last}), mas o backup automático ${jobText} apanha-o: fica onde está e tenta-se na próxima volta.${pbsBlind}`;
    if (update && real) {
      await context.deps.updateFlow.note(update, `⏳ ${text}`);
    }
    return {
      output: { ok: false, text, ...base },
      port: 'aguardaBackup',
      summary: text,
    };
  }
  return fail(
    `Sem backup (${machine}) com menos de ${maxAge} h (${last}) e nenhuma tarefa de backup automático do Proxmox o apanha.${pbsBlind}`,
    base,
  );
}

type Runner = (
  account: ConnectedAccount,
  context: NodeContext,
) => Promise<NodeResult>;

const RUNNERS: Record<PbsOperation, Runner> = {
  'status.get': statusGet,
  'datastores.list': datastoresList,
  'backups.check': backupsCheck,
  'updates.list': updatesList,
  'updates.open': updatesOpen,
};

/** "PBS": a operação escolhida no PBS escolhido. */
export const runPbs: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'status.get';
  if (!pbsOperation(operation)) {
    throw new Error(`Escolhe a operação do PBS ("${operation}" não existe).`);
  }
  const account = await target(context);
  return RUNNERS[operation as PbsOperation](account, context);
};
