import {
  GuestKind,
  ProxmoxClient,
  ProxmoxGuestRef,
  createProxmoxClient,
} from 'src/proxmox/proxmox.client';
import { measureGuestDisks } from 'src/disk-alert/helpers/measureGuestDisks';
import { renderTemplate } from '../helpers/renderTemplate';
import { lastDiskGrowths } from '../helpers/lastDiskGrowths';
import { NodeResult, asText } from '../workflow.types';
import { NodeContext, NodeRunner, configList, configText } from './nodeContext';

/**
 * O nó "Proxmox", sem IA: ler o disco dos CTs e VMs (com o espaço livre no storage de
 * cada um), aumentar um disco, ver as atualizações do host e abri-las para estudo. As regras (a partir de que %, quanto aumentar) ficam nos
 * passos do workflow; aqui só ficam os travões que nenhum workflow pode passar.
 */

const GIB = 1024 ** 3;
/** Nunca mais do que isto de uma vez, diga o workflow o que disser. */
export const MAX_GROW_GB = 50;
/** O mesmo disco nunca se aumenta duas vezes dentro deste tempo (um workflow em ciclo). */
const GROW_FLOOR_MS = 60 * 60_000;
/** O storage tem de ficar com pelo menos isto livre depois de aumentar. */
const STORAGE_RESERVE_GB = 5;
const VM_DISKS = ['scsi0', 'virtio0', 'sata0', 'ide0'];

const round = (value: number) => Math.round(value * 10) / 10;
const hoursSince = (date: Date | undefined) =>
  date ? round((Date.now() - date.getTime()) / 3_600_000) : null;
const gib = (bytes: number) => round(bytes / GIB);

export interface DiskItem {
  serverId: string;
  server: string;
  node: string;
  kind: 'ct' | 'vm';
  vmid: number;
  name: string;
  /** O que se mediu: "rootfs" num CT, o ponto de montagem numa VM. */
  target: string;
  /** O disco virtual que se aumenta (rootfs, scsi0…). */
  disk: string;
  sizeGb: number;
  usedGb: number;
  freeGb: number;
  usage: number;
  storage: string;
  storageFreeGb: number | null;
  /** Há quantas horas um workflow aumentou este disco (vazio = não nos últimos 7 dias). */
  grownHoursAgo: number | null;
}

/** Os servidores Proxmox escolhidos (todos sem escolha), só os do utilizador. */
async function serversOf(context: NodeContext, chosen: string[]) {
  const rows = await context.deps.prisma.serverConnection.findMany({
    where: {
      userId: context.userId,
      ...(chosen.length ? { id: { in: chosen } } : {}),
    },
    select: { id: true, name: true },
    orderBy: { createdAt: 'asc' },
  });
  if (!rows.length) {
    throw new Error(
      'Não há nenhum servidor Proxmox ligado (ou o escolhido já não existe).',
    );
  }
  return rows;
}

async function clientFor(context: NodeContext, serverId: string) {
  const owned = await context.deps.prisma.serverConnection.findFirst({
    where: { id: serverId, userId: context.userId },
    select: { id: true },
  });
  if (!owned) throw new Error('Esse servidor não é teu (ou já não existe).');
  const conn = await context.deps.servers.connectionById(serverId);
  if (!conn) throw new Error('Esse servidor já não existe.');
  return createProxmoxClient(conn);
}

/** O disco virtual de uma máquina e o storage onde está (ex.: "local-lvm"). */
async function virtualDisk(client: ProxmoxClient, ref: ProxmoxGuestRef) {
  const config = await client.guestConfig(ref);
  const keys = ref.kind === 'lxc' ? ['rootfs'] : VM_DISKS;
  for (const key of keys) {
    const value = config[key];
    if (typeof value === 'string' && value.includes(':')) {
      return { disk: key, storage: value.split(':')[0] };
    }
  }
  return { disk: keys[0], storage: '' };
}

const vmidsOf = (context: NodeContext) =>
  renderTemplate(configText(context, 'vmids'), context.outputs)
    .split(/[\s,]+/)
    .map((value) => Number(value))
    .filter((value) => Number.isInteger(value) && value > 0);

async function readDisks(context: NodeContext): Promise<NodeResult> {
  const wanted = vmidsOf(context);
  const disks: DiskItem[] = [];
  const noAgent: string[] = [];
  const growths = await lastDiskGrowths(context.deps.prisma, context.userId);
  const oneServer = renderTemplate(
    configText(context, 'serverId'),
    context.outputs,
  ).trim();
  const chosen = oneServer ? [oneServer] : configList(context, 'serverIds');
  for (const server of await serversOf(context, chosen)) {
    const client = await clientFor(context, server.id);
    const reading = await measureGuestDisks(
      client,
      wanted.length ? wanted : 'all',
    );
    const storages = (await client.clusterResources()).filter(
      (entry) => entry.type === 'storage',
    );
    for (const guest of reading.noAgent) {
      noAgent.push(`${server.name} · VM ${guest.vmid} ${guest.name}`);
    }
    for (const found of reading.disks) {
      const ref: ProxmoxGuestRef = {
        node: found.node,
        kind: found.kind,
        guest: { vmid: found.vmid, name: found.name, status: 'running' },
      };
      const placed = await virtualDisk(client, ref).catch(() => ({
        disk: found.kind === 'lxc' ? 'rootfs' : 'scsi0',
        storage: '',
      }));
      const storage = storages.find(
        (entry) =>
          entry.storage === placed.storage && entry.node === found.node,
      );
      disks.push({
        serverId: server.id,
        server: server.name,
        node: found.node,
        kind: found.kind === 'lxc' ? 'ct' : 'vm',
        vmid: found.vmid,
        name: found.name,
        target: found.target,
        disk: placed.disk,
        sizeGb: gib(found.totalBytes),
        usedGb: gib(found.usedBytes),
        freeGb: gib(found.totalBytes - found.usedBytes),
        usage: found.percent,
        storage: placed.storage,
        storageFreeGb: storage
          ? gib(Math.max(0, (storage.maxdisk ?? 0) - (storage.disk ?? 0)))
          : null,
        grownHoursAgo: hoursSince(growths.get(`${server.id}:${found.vmid}`)),
      });
    }
  }
  disks.sort((a, b) => b.usage - a.usage);
  return {
    output: {
      count: disks.length,
      disks,
      maxUsage: disks[0]?.usage ?? 0,
      noAgent,
      text: disks
        .map(
          (disk) =>
            `${disk.server} · ${disk.kind.toUpperCase()} ${disk.vmid} ${disk.name} (${disk.target}): ${disk.usage}% de ${disk.sizeGb} GB, ${disk.freeGb} GB livres; storage ${disk.storage || '?'} com ${disk.storageFreeGb ?? '?'} GB livres`,
        )
        .join('\n'),
    },
    summary: `${disks.length} discos${noAgent.length ? ` (${noAgent.length} VMs sem guest agent)` : ''}`,
  };
}

/** O disco escolhido no campo "Disco": um item do "Ler discos" (ex.: {{cada.item}}). */
function diskTarget(context: NodeContext) {
  const raw = renderTemplate(configText(context, 'target'), context.outputs);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  const item = (
    typeof parsed === 'object' && parsed !== null ? parsed : {}
  ) as Record<string, unknown>;
  const vmid = Number(item.vmid);
  const serverId = asText(item.serverId);
  const node = asText(item.node);
  if (!serverId || !node || !Number.isInteger(vmid)) {
    throw new Error(
      'Escolhe no campo "Disco" um disco de um "Ler discos" (ex.: o item de um "Para cada").',
    );
  }
  const kind: GuestKind = item.kind === 'vm' ? 'qemu' : 'lxc';
  return {
    serverId,
    node,
    vmid,
    kind,
    name: asText(item.name) || String(vmid),
    server: asText(item.server),
  };
}

async function growDisk(context: NodeContext): Promise<NodeResult> {
  const growGb = Math.round(Number(context.node.config.growGb) || 20);
  if (growGb < 1 || growGb > MAX_GROW_GB) {
    throw new Error(`Aumenta entre 1 e ${MAX_GROW_GB} GB de cada vez.`);
  }
  const target = diskTarget(context);
  const last = (
    await lastDiskGrowths(context.deps.prisma, context.userId, 1)
  ).get(`${target.serverId}:${target.vmid}`);
  if (last && Date.now() - last.getTime() < GROW_FLOOR_MS) {
    const minutes = Math.round((Date.now() - last.getTime()) / 60_000);
    throw new Error(
      `Este disco foi aumentado há ${minutes} min: espera pelo menos uma hora antes de o aumentar outra vez. Não aumentei.`,
    );
  }
  const client = await clientFor(context, target.serverId);
  const ref: ProxmoxGuestRef = {
    node: target.node,
    kind: target.kind,
    guest: { vmid: target.vmid, name: target.name, status: 'running' },
  };
  const placed = await virtualDisk(client, ref);
  const storage = (await client.clusterResources()).find(
    (entry) =>
      entry.type === 'storage' &&
      entry.storage === placed.storage &&
      entry.node === target.node,
  );
  const freeGb = storage
    ? gib(Math.max(0, (storage.maxdisk ?? 0) - (storage.disk ?? 0)))
    : null;
  if (freeGb === null) {
    throw new Error(
      `Não sei quanto espaço tem o storage "${placed.storage || '?'}": não aumentei.`,
    );
  }
  if (freeGb < growGb + STORAGE_RESERVE_GB) {
    throw new Error(
      `O storage "${placed.storage}" só tem ${freeGb} GB livres: aumentar ${growGb} GB deixava menos de ${STORAGE_RESERVE_GB} GB. Não aumentei.`,
    );
  }
  const upid = await client.resizeDisk(ref, placed.disk, `+${growGb}G`);
  const status = await client.waitTask(target.node, String(upid));
  if (status !== 'OK') {
    throw new Error(`O Proxmox não aumentou o disco: ${status}`);
  }
  const label = `${target.kind === 'lxc' ? 'CT' : 'VM'} ${target.vmid} ${target.name}`;
  return {
    output: {
      grown: growGb,
      serverId: target.serverId,
      vmid: target.vmid,
      name: target.name,
      server: target.server,
      kind: target.kind === 'lxc' ? 'ct' : 'vm',
      disk: placed.disk,
      storage: placed.storage,
      storageFreeGb: round(freeGb - growGb),
      partitionPending: target.kind === 'qemu',
    },
    summary: `${label}: disco ${placed.disk} +${growGb} GB${target.kind === 'qemu' ? ' (falta alargar a partição na VM)' : ''}`,
  };
}

/** Os servidores do campo "Servidores", com a ligação completa (para ler as atualizações). */
async function connectionsOf(context: NodeContext) {
  const rows = await serversOf(context, configList(context, 'serverIds'));
  return context.deps.prisma.serverConnection.findMany({
    where: { id: { in: rows.map((row) => row.id) }, userId: context.userId },
    orderBy: { createdAt: 'asc' },
  });
}

/**
 * Só o host (o próprio Proxmox: pacotes do sistema e versão nova do PVE), não as apps.
 * `pending` conta os servidores com atualizações ainda por abrir no projeto.
 */
async function readUpdates(context: NodeContext): Promise<NodeResult> {
  const servers: Record<string, unknown>[] = [];
  const lines: string[] = [];
  let count = 0;
  let pending = 0;
  for (const server of await connectionsOf(context)) {
    const { result, open } = await context.deps.updates.checkHostNow(server);
    count += result.total;
    if (open?.available) pending++;
    const pve = result.pve ? `${result.pve.from} → ${result.pve.to}` : null;
    servers.push({
      serverId: server.id,
      server: server.name,
      packages: result.total,
      pve,
      status: open?.statusName ?? null,
      task: open?.task ?? null,
      available: open?.available ?? false,
      list: result.packages,
    });
    lines.push(
      result.total
        ? `${server.name}: ${result.total} pacotes${pve ? ` (Proxmox VE ${pve})` : ''}${open ? `, ${open.available ? 'por abrir' : `${open.statusName}${open.task ? ` (${open.task})` : ''}`}` : ''}\n` +
            result.packages
              .map((item) => `- ${item.name} ${item.from ?? '—'} → ${item.to}`)
              .join('\n')
        : `${server.name}: em dia`,
    );
  }
  return {
    output: { count, pending, servers, text: lines.join('\n\n') },
    summary: count
      ? `${count} pacotes por atualizar${pending ? `, ${pending} por abrir` : ', já no projeto'}`
      : 'Tudo em dia',
  };
}

/** Abre a atualização do host de cada servidor (todos os pacotes numa só tarefa) para estudo. */
async function openUpdates(context: NodeContext): Promise<NodeResult> {
  const opened: {
    serverId: string;
    server: string;
    task: string | null;
    packages: number | null | undefined;
    version: string | undefined;
  }[] = [];
  for (const server of await connectionsOf(context)) {
    const update = await context.deps.updates.openHostForStudy(
      server.id,
      `Pelo workflow "${context.workflow.name}".`,
    );
    if (update) {
      opened.push({
        serverId: server.id,
        server: server.name,
        task: update.task,
        packages: update.hostPackages,
        version: update.toVersion,
      });
    }
  }
  return {
    output: {
      opened: opened.length,
      updates: opened,
      tasks: opened.map((item) => item.task).filter(Boolean),
    },
    summary: opened.length
      ? `Em Espera por estudo: ${opened.map((item) => `${item.server}${item.task ? ` (${item.task})` : ''}`).join(', ')}`
      : 'Nada por abrir',
  };
}

/** "Proxmox": a operação escolhida. */
export const runProxmox: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'disks.list';
  if (operation === 'disks.list') return readDisks(context);
  if (operation === 'disk.grow') return growDisk(context);
  if (operation === 'updates.list') return readUpdates(context);
  if (operation === 'updates.open') return openUpdates(context);
  throw new Error(`Escolhe a operação do Proxmox ("${operation}" não existe).`);
};

export const PROXMOX_OPERATIONS = {
  'disks.list': { label: 'Ler discos', write: false },
  'disk.grow': { label: 'Aumentar disco', write: true },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;
