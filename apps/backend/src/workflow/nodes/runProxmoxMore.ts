import {
  GuestPowerAction,
  ProxmoxClient,
  ProxmoxGuestRef,
  createProxmoxClient,
} from 'src/proxmox/proxmox.client';
import { manualStop } from '../helpers/manualStop';
import { renderTemplate } from '../helpers/renderTemplate';
import { NodeResult } from '../workflow.types';
import { NodeContext, configList, configText } from './nodeContext';

/**
 * As operações do nó "Proxmox" sobre um servidor só: os nós, os CTs e VMs (estado,
 * configuração, ligar e desligar, snapshots, backup), o storage, as tarefas e os discos
 * físicos. O servidor vem de `serverId` (ou o único que houver); a máquina de `target`
 * (o número, ex.: 101, ou o nome).
 */

const GIB = 1024 ** 3;
const round = (value: number) => Math.round(value * 10) / 10;
const gib = (bytes: number | undefined) => round((bytes ?? 0) / GIB);
const hours = (seconds: number | undefined) => round((seconds ?? 0) / 3600);
const percent = (used: number | undefined, total: number | undefined) =>
  total ? Math.round(((used ?? 0) / total) * 100) : 0;
/** Um nome de snapshot que o Proxmox aceita (letra primeiro; letras, números, _ e -). */
const SNAPSHOT_NAME = /^[A-Za-z][A-Za-z0-9_-]{1,39}$/;

const render = (context: NodeContext, key: string) =>
  renderTemplate(configText(context, key), context.outputs).trim();

/** O servidor escolhido (ou o único que houver) e o cliente dele. */
async function serverOf(
  context: NodeContext,
): Promise<{ id: string; name: string; client: ProxmoxClient }> {
  const chosen = render(context, 'serverId');
  const rows = await context.deps.prisma.serverConnection.findMany({
    where: { userId: context.userId, ...(chosen ? { id: chosen } : {}) },
    select: { id: true, name: true },
    orderBy: { createdAt: 'asc' },
  });
  if (!rows.length) {
    throw new Error(
      chosen
        ? 'Esse servidor não é teu (ou já não existe).'
        : 'Não há nenhum servidor Proxmox ligado.',
    );
  }
  if (rows.length > 1) {
    throw new Error('Tens mais do que um servidor: escolhe qual no passo.');
  }
  const conn = await context.deps.servers.connectionById(rows[0].id);
  if (!conn) throw new Error('Esse servidor já não existe.');
  return { ...rows[0], client: createProxmoxClient(conn) };
}

/** O CT ou VM de `target`: pelo número (101) ou pelo nome. */
async function guestOf(
  context: NodeContext,
  client: ProxmoxClient,
): Promise<ProxmoxGuestRef> {
  const target = render(context, 'target');
  if (!target) throw new Error('Escreve o CT ou VM (o número ou o nome).');
  const vmid = Number(target);
  const guests = await client.listGuests();
  const found = Number.isInteger(vmid)
    ? guests.find((ref) => ref.guest.vmid === vmid)
    : await client.findGuest(target);
  if (!found) throw new Error(`Não há nenhum CT ou VM "${target}".`);
  return found;
}

const label = (ref: ProxmoxGuestRef) =>
  `${ref.kind === 'lxc' ? 'CT' : 'VM'} ${ref.guest.vmid} ${ref.guest.name ?? ''}`.trim();

const guestView = (ref: ProxmoxGuestRef) => ({
  vmid: ref.guest.vmid,
  name: ref.guest.name,
  kind: ref.kind === 'lxc' ? 'ct' : 'vm',
  node: ref.node,
});

async function listNodes(context: NodeContext): Promise<NodeResult> {
  const { name, client } = await serverOf(context);
  const nodes: {
    node: string;
    status: string;
    cpu: number | null;
    memUsedGb: number | null;
    memTotalGb: number | null;
    rootUsage: number | null;
    uptimeHours: number | null;
    pveVersion: string | null;
    kernel: string | null;
  }[] = [];
  for (const { node, status } of await client.listNodes()) {
    const info = await client.nodeStatus(node).catch(() => null);
    nodes.push({
      node,
      status: status ?? (info ? 'online' : 'offline'),
      cpu: info ? Math.round(info.cpu * 100) : null,
      memUsedGb: info ? gib(info.memory.used) : null,
      memTotalGb: info ? gib(info.memory.total) : null,
      rootUsage: info?.rootfs
        ? percent(info.rootfs.used, info.rootfs.total)
        : null,
      uptimeHours: info ? hours(info.uptime) : null,
      pveVersion: info?.pveversion ?? null,
      kernel: info?.kversion ?? null,
    });
  }
  return {
    output: {
      server: name,
      count: nodes.length,
      nodes,
      text: nodes
        .map(
          (node) =>
            `${node.node}: ${node.status}, CPU ${node.cpu ?? '?'}%, memória ${node.memUsedGb ?? '?'}/${node.memTotalGb ?? '?'} GB, disco do sistema ${node.rootUsage ?? '?'}%`,
        )
        .join('\n'),
    },
    summary: `${name}: ${nodes.length} nó(s)`,
  };
}

async function readVersion(context: NodeContext): Promise<NodeResult> {
  const { name, client } = await serverOf(context);
  const version = await client.version();
  return {
    output: {
      server: name,
      version: version.version,
      release: version.release,
    },
    summary: `${name}: Proxmox VE ${version.version}`,
  };
}

async function listGuests(context: NodeContext): Promise<NodeResult> {
  const { name, client } = await serverOf(context);
  const search = render(context, 'search').toLowerCase();
  const status = configText(context, 'status');
  const guests = (await client.clusterResources())
    .filter(
      (entry) =>
        (entry.type === 'lxc' || entry.type === 'qemu') && !entry.template,
    )
    .map((entry) => ({
      vmid: entry.vmid ?? 0,
      name: entry.name ?? '',
      kind: entry.type === 'lxc' ? 'ct' : 'vm',
      node: entry.node ?? '',
      status: entry.status ?? '',
      cpu: Math.round((entry.cpu ?? 0) * 100),
      memGb: gib(entry.mem),
      maxMemGb: gib(entry.maxmem),
      diskGb: gib(entry.disk),
      maxDiskGb: gib(entry.maxdisk),
      uptimeHours: hours(entry.uptime),
    }))
    .filter(
      (guest) =>
        (!search ||
          guest.name.toLowerCase().includes(search) ||
          String(guest.vmid) === search) &&
        (!status || guest.status === status),
    )
    .sort((a, b) => a.vmid - b.vmid);
  return {
    output: {
      server: name,
      count: guests.length,
      running: guests.filter((guest) => guest.status === 'running').length,
      guests,
      text: guests
        .map(
          (guest) =>
            `${guest.kind.toUpperCase()} ${guest.vmid} ${guest.name}: ${guest.status}, CPU ${guest.cpu}%, memória ${guest.memGb}/${guest.maxMemGb} GB`,
        )
        .join('\n'),
    },
    summary: `${name}: ${guests.length} CTs e VMs`,
  };
}

async function guestStatus(context: NodeContext): Promise<NodeResult> {
  const { client } = await serverOf(context);
  const ref = await guestOf(context, client);
  const status = await client.getGuestStatus(ref);
  return {
    output: {
      ...guestView(ref),
      status: status.status,
      cpu: Math.round(status.cpu * 100),
      memGb: gib(status.mem),
      maxMemGb: gib(status.maxmem),
      running: status.status === 'running',
    },
    summary: `${label(ref)}: ${status.status}`,
  };
}

/**
 * "Desligado manualmente?": segue por "sim" quando alguém desligou o CT ou VM no
 * Proxmox; por "nao" em tudo o resto (ligado, caiu, parado por um token, sem CT ou
 * sem conseguir ler o Proxmox), para a queda não passar despercebida.
 */
async function guestManualStop(context: NodeContext): Promise<NodeResult> {
  if (!render(context, 'target')) {
    return {
      port: 'nao',
      output: { manual: false, reason: 'sem CT ou VM associado' },
      summary: 'sem CT ou VM → não',
    };
  }
  try {
    const { client } = await serverOf(context);
    const ref = await guestOf(context, client);
    const status = await client.getGuestStatus(ref);
    const tasks =
      status.status === 'stopped' ? await client.guestTasks(ref) : [];
    const result = manualStop(status.status, tasks);
    return {
      port: result.manual ? 'sim' : 'nao',
      output: { ...guestView(ref), status: status.status, ...result },
      summary: `${label(ref)}: ${result.reason} → ${result.manual ? 'sim' : 'não'}`,
    };
  } catch (error) {
    const reason = `não deu para ver: ${(error as Error).message}`;
    return {
      port: 'nao',
      output: { manual: false, reason },
      summary: `${reason} → não`,
    };
  }
}

async function guestConfig(context: NodeContext): Promise<NodeResult> {
  const { client } = await serverOf(context);
  const ref = await guestOf(context, client);
  const config = await client.guestConfig(ref);
  return {
    output: {
      ...guestView(ref),
      config,
      text: Object.entries(config)
        .filter(([key]) => key !== 'digest')
        .map(([key, value]) => `${key}: ${String(value)}`)
        .join('\n'),
    },
    summary: `${label(ref)}: ${Object.keys(config).length} campos`,
  };
}

const POWER: Record<string, { action: GuestPowerAction; done: string }> = {
  'guest.start': { action: 'start', done: 'ligado' },
  'guest.shutdown': { action: 'shutdown', done: 'desligado' },
  'guest.stop': { action: 'stop', done: 'parado à força' },
  'guest.reboot': { action: 'reboot', done: 'reiniciado' },
};

async function guestPower(
  context: NodeContext,
  operation: string,
): Promise<NodeResult> {
  const { client } = await serverOf(context);
  const ref = await guestOf(context, client);
  const { action, done } = POWER[operation];
  const upid = await client.guestPower(ref, action);
  const result = await client.waitTask(ref.node, String(upid), 180_000);
  if (result !== 'OK' && result !== 'a correr') {
    throw new Error(`O Proxmox não fez o pedido: ${result}`);
  }
  return {
    output: { ...guestView(ref), action, result },
    summary: `${label(ref)}: ${result === 'OK' ? done : `${action} ainda a correr`}`,
  };
}

async function listSnapshots(context: NodeContext): Promise<NodeResult> {
  const { client } = await serverOf(context);
  const ref = await guestOf(context, client);
  const snapshots = (await client.listSnapshots(ref))
    .filter((snapshot) => snapshot.name !== 'current')
    .map((snapshot) => ({
      name: snapshot.name,
      description: snapshot.description ?? '',
      at: snapshot.snaptime
        ? new Date(snapshot.snaptime * 1000).toISOString()
        : null,
    }));
  return {
    output: {
      ...guestView(ref),
      count: snapshots.length,
      snapshots,
      latest: snapshots[snapshots.length - 1] ?? null,
      text: snapshots
        .map((snapshot) => `${snapshot.name} (${snapshot.at ?? '?'})`)
        .join('\n'),
    },
    summary: `${label(ref)}: ${snapshots.length} snapshot(s)`,
  };
}

async function createSnapshot(context: NodeContext): Promise<NodeResult> {
  const { client } = await serverOf(context);
  const ref = await guestOf(context, client);
  const name = render(context, 'snapshot');
  if (!SNAPSHOT_NAME.test(name)) {
    throw new Error(
      'O nome do snapshot começa por uma letra e só leva letras, números, "_" e "-" (2 a 40).',
    );
  }
  const upid = await client.createSnapshot(
    ref,
    name,
    render(context, 'description') ||
      `Pelo workflow «${context.workflow.name}»`,
  );
  const result = await client.waitTask(ref.node, String(upid), 300_000);
  if (result !== 'OK') throw new Error(`O snapshot não ficou feito: ${result}`);
  return {
    output: { ...guestView(ref), snapshot: name },
    summary: `${label(ref)}: snapshot ${name}`,
  };
}

async function deleteSnapshot(context: NodeContext): Promise<NodeResult> {
  const { client } = await serverOf(context);
  const ref = await guestOf(context, client);
  const name = render(context, 'snapshot');
  if (!name) throw new Error('Escreve o nome do snapshot a apagar.');
  const upid = await client.deleteSnapshot(ref, name);
  const result = await client.waitTask(ref.node, String(upid), 300_000);
  if (result !== 'OK') throw new Error(`O snapshot não foi apagado: ${result}`);
  return {
    output: { ...guestView(ref), snapshot: name },
    summary: `${label(ref)}: apagou o snapshot ${name}`,
  };
}

async function backupGuest(context: NodeContext): Promise<NodeResult> {
  const { client } = await serverOf(context);
  const ref = await guestOf(context, client);
  const storage = render(context, 'storage') || undefined;
  const upid = await client.backupNow(ref, storage);
  const result = await client.waitTask(ref.node, String(upid), 600_000);
  if (result !== 'OK' && result !== 'a correr') {
    throw new Error(`O backup falhou: ${result}`);
  }
  return {
    output: { ...guestView(ref), storage: storage ?? null, result },
    summary: `${label(ref)}: backup ${result === 'OK' ? 'feito' : 'ainda a correr'}${storage ? ` em ${storage}` : ''}`,
  };
}

async function listStorage(context: NodeContext): Promise<NodeResult> {
  const { name, client } = await serverOf(context);
  const storages = (await client.clusterResources())
    .filter((entry) => entry.type === 'storage')
    .map((entry) => ({
      storage: entry.storage ?? '',
      node: entry.node ?? '',
      type: entry.plugintype ?? '',
      content: entry.content ?? '',
      status: entry.status ?? '',
      usedGb: gib(entry.disk),
      totalGb: gib(entry.maxdisk),
      freeGb: gib(Math.max(0, (entry.maxdisk ?? 0) - (entry.disk ?? 0))),
      usage: percent(entry.disk, entry.maxdisk),
    }))
    .sort((a, b) => b.usage - a.usage);
  return {
    output: {
      server: name,
      count: storages.length,
      storages,
      maxUsage: storages[0]?.usage ?? 0,
      text: storages
        .map(
          (item) =>
            `${item.storage} (${item.node}): ${item.usage}% de ${item.totalGb} GB, ${item.freeGb} GB livres`,
        )
        .join('\n'),
    },
    summary: `${name}: ${storages.length} storage(s)`,
  };
}

async function listTasks(context: NodeContext): Promise<NodeResult> {
  const { name, client } = await serverOf(context);
  const tasks: {
    node: string;
    type: string;
    id: string | null;
    upid: string;
  }[] = [];
  for (const { node } of await client.listNodes()) {
    for (const task of await client.runningTasks(node)) {
      tasks.push({
        node,
        type: task.type,
        id: task.id ?? null,
        upid: task.upid,
      });
    }
  }
  return {
    output: {
      server: name,
      count: tasks.length,
      tasks,
      backupRunning: tasks.some((task) => task.type === 'vzdump'),
      text: tasks
        .map((task) => `${task.node}: ${task.type} ${task.id ?? ''}`.trim())
        .join('\n'),
    },
    summary: tasks.length
      ? `${name}: ${tasks.length} tarefa(s) a correr`
      : `${name}: nada a correr`,
  };
}

/**
 * "Saúde dos discos": o SMART dos discos físicos, as pools ZFS e o storage quase
 * cheio de cada servidor. Com "Avisar" (por omissão) abre um aviso por problema —
 * "Homelab: disco … em pve" / "17 setores pendentes." —, que fecha sozinho quando
 * passa. Sem este passo ligado num workflow, os problemas dos discos não avisam.
 */
async function diskHealth(context: NodeContext): Promise<NodeResult> {
  const result = await context.deps.diskHealth.checkForWorkflow(
    context.userId,
    configList(context, 'serverIds'),
    {
      workflowId: context.workflow.id,
      notify: context.node.config.notify !== false,
    },
  );
  const problems = result.alerts.filter((alert) => alert.level === 'problem');
  return {
    output: {
      count: result.alerts.length,
      problems: problems.length,
      warnings: result.alerts.length - problems.length,
      alerts: result.alerts,
      failed: result.failed,
      text: result.alerts
        .map((alert) => `${alert.title}: ${alert.message}`)
        .join('\n'),
    },
    summary: result.alerts.length
      ? `${result.alerts.length} problema(s): ${result.alerts
          .map((alert) => alert.title)
          .join(', ')
          .slice(0, 200)}`
      : `Discos bem em ${result.servers} servidor(es)${result.failed.length ? ` (${result.failed.length} sem resposta)` : ''}`,
  };
}

async function listPhysicalDisks(context: NodeContext): Promise<NodeResult> {
  const { name, client } = await serverOf(context);
  const disks: {
    node: string;
    devpath: string;
    model: string;
    type: string;
    sizeGb: number;
    health: string;
    wearout: number | string | null;
    used: string;
  }[] = [];
  for (const { node } of await client.listNodes()) {
    for (const disk of await client.listDisks(node)) {
      const smart = await client
        .diskSmart(node, disk.devpath)
        .catch(() => null);
      disks.push({
        node,
        devpath: disk.devpath,
        model: disk.model ?? '',
        type: disk.type ?? '',
        sizeGb: gib(disk.size),
        health: smart?.health ?? disk.health ?? '',
        wearout: disk.wearout ?? null,
        used: disk.used ?? '',
      });
    }
  }
  const failing = disks.filter(
    (disk) => disk.health && !['PASSED', 'OK'].includes(disk.health),
  );
  return {
    output: {
      server: name,
      count: disks.length,
      failing: failing.length,
      disks,
      text: disks
        .map(
          (disk) =>
            `${disk.node} ${disk.devpath} ${disk.model}: ${disk.sizeGb} GB, saúde ${disk.health || '?'}`,
        )
        .join('\n'),
    },
    summary: `${name}: ${disks.length} disco(s)${failing.length ? `, ${failing.length} com problemas` : ''}`,
  };
}

async function listZfs(context: NodeContext): Promise<NodeResult> {
  const { name, client } = await serverOf(context);
  const pools: {
    node: string;
    name: string;
    health: string;
    sizeGb: number;
    freeGb: number;
    usage: number;
    frag: number | null;
  }[] = [];
  for (const { node } of await client.listNodes()) {
    for (const pool of await client.listZfsPools(node).catch(() => [])) {
      pools.push({
        node,
        name: pool.name,
        health: pool.health,
        sizeGb: gib(pool.size),
        freeGb: gib(pool.free),
        usage: percent(pool.alloc, pool.size),
        frag: pool.frag ?? null,
      });
    }
  }
  return {
    output: {
      server: name,
      count: pools.length,
      degraded: pools.filter((pool) => pool.health !== 'ONLINE').length,
      pools,
      text: pools
        .map(
          (pool) =>
            `${pool.node} ${pool.name}: ${pool.health}, ${pool.usage}% usado`,
        )
        .join('\n'),
    },
    summary: `${name}: ${pools.length} pool(s) ZFS`,
  };
}

/** As operações deste ficheiro (as dos discos dos CTs e das atualizações ficam no runProxmox). */
export function runProxmoxMore(
  context: NodeContext,
  operation: string,
): Promise<NodeResult> | null {
  switch (operation) {
    case 'nodes.list':
      return listNodes(context);
    case 'version.get':
      return readVersion(context);
    case 'guests.list':
      return listGuests(context);
    case 'guest.status':
      return guestStatus(context);
    case 'guest.config':
      return guestConfig(context);
    case 'guest.manualStop':
      return guestManualStop(context);
    case 'guest.start':
    case 'guest.shutdown':
    case 'guest.stop':
    case 'guest.reboot':
      return guestPower(context, operation);
    case 'snapshots.list':
      return listSnapshots(context);
    case 'snapshot.create':
      return createSnapshot(context);
    case 'snapshot.delete':
      return deleteSnapshot(context);
    case 'guest.backup':
      return backupGuest(context);
    case 'storage.list':
      return listStorage(context);
    case 'tasks.list':
      return listTasks(context);
    case 'physicalDisks.list':
      return listPhysicalDisks(context);
    case 'disks.check':
      return diskHealth(context);
    case 'zfs.list':
      return listZfs(context);
    default:
      return null;
  }
}
