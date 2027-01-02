import { HA_REQUIRED, haOperation } from './homeAssistantCatalog';
import { OPENGYM_REQUIRED, openGymOperation } from './openGymCatalog';
import { trekOperation } from './trekCatalog';
import { adguardOperation } from './adguardCatalog';
import { nextcloudOperation } from './nextcloudCatalog';
import { forgejoOperation } from './forgejoCatalog';
import { dispatcharrOperation } from './dispatcharrCatalog';
import { gameTrackerOperation } from './gametrackerCatalog';
import { immichOperation } from './immichCatalog';
import { stirlingOperation } from './stirlingCatalog';
import { clickhouseOperation } from './clickhouseCatalog';
import { nginxOperation } from './nginxCatalog';
import { pbsOperation } from './pbsCatalog';
import { frigateOperation } from './frigateCatalog';
import { zigbeeDongleOperation } from './zigbeeDongleCatalog';
import { netbirdOperation } from './netbirdCatalog';
import { jellyfinOperation } from './jellyfinCatalog';
import { mediaAppOperation } from './mediaAppCatalog';
import { giteaMirrorOperation } from './giteaMirrorCatalog';
import { GITHUB_TRIGGER_OUTPUTS, githubOperation } from './githubCatalog';
import { coolifyOperation } from './coolifyCatalog';
import type { WorkflowEdge, WorkflowNode, WorkflowNodeConfig, WorkflowNodeType } from '../../../Hooks/Workflows/workflowTypes';
import type { Workflow_Options } from '../../../Hooks/Workflows/useWorkflowOptions';

export type NodeKind = 'trigger' | 'app' | 'ai' | 'agent' | 'flow' | 'homelab';

export const ERROR_PORT = 'erro';
export const OTHER_PORT = 'outro';
export const REPLIED_PORT = 'respondeu';
export const NO_REPLY_PORT = 'semResposta';
export const RESERVED_PORTS = ['out', ERROR_PORT, OTHER_PORT, 'item', 'vazio', 'sim', 'nao', REPLIED_PORT, NO_REPLY_PORT];

export const NODE_KIND: Record<string, NodeKind> = {
  trigger: 'trigger',
  gmail: 'app',
  ai: 'ai',
  agent: 'agent',
  if: 'flow',
  wait: 'flow',
  forEach: 'flow',
  filter: 'flow',
  switch: 'flow',
  stop: 'flow',
  set: 'flow',
  merge: 'flow',
  subworkflow: 'flow',
  notify: 'homelab',
  chat: 'homelab',
  todo: 'homelab',
  calendar: 'homelab',
  board: 'homelab',
  proxmox: 'app',
  homeassistant: 'app',
  opengym: 'app',
  trek: 'app',
  adguard: 'app',
  nextcloud: 'app',
  forgejo: 'app',
  dispatcharr: 'app',
  gametracker: 'app',
  immich: 'app',
  stirling: 'app',
  clickhouse: 'app',
  nginx: 'app',
  coolify: 'app',
  pbs: 'app',
  frigate: 'app',
  jellyfin: 'app',
  mediaapp: 'app',
  giteamirror: 'app',
  github: 'app',
  zigbeedongle: 'app',
  netbird: 'app',
  ping: 'homelab',
  doc: 'homelab',
  update: 'homelab',
};

export const nodeKind = (type: string): NodeKind => NODE_KIND[type] ?? 'flow';

export type Gmail_Field = 'accounts' | 'account' | 'scope' | 'query' | 'max' | 'full' | 'messages' | 'label' | 'to' | 'cc' | 'subject' | 'text' | 'drafts' | 'waitHours';

interface Gmail_Operation {
  op: string;
  group: 'messages' | 'threads' | 'drafts' | 'labels' | 'rules';
  write: boolean;
  fields: Gmail_Field[];
  outputs: string[];
}

export const GMAIL_OPERATIONS: Gmail_Operation[] = [
  { op: 'message.getMany', group: 'messages', write: false, fields: ['accounts', 'scope', 'query', 'max', 'full'], outputs: ['count', 'emails', 'text'] },
  { op: 'message.get', group: 'messages', write: false, fields: ['messages'], outputs: ['from', 'subject', 'text', 'date'] },
  { op: 'message.send', group: 'messages', write: true, fields: ['account', 'to', 'cc', 'subject', 'text'], outputs: ['id', 'to'] },
  { op: 'message.sendAndWait', group: 'messages', write: true, fields: ['account', 'to', 'cc', 'subject', 'text', 'waitHours'], outputs: ['replied', 'reply', 'email', 'id', 'to'] },
  { op: 'message.reply', group: 'messages', write: true, fields: ['messages', 'text'], outputs: ['id', 'to'] },
  { op: 'message.addLabel', group: 'messages', write: true, fields: ['messages', 'label'], outputs: ['changed'] },
  { op: 'message.removeLabel', group: 'messages', write: true, fields: ['messages', 'label'], outputs: ['changed'] },
  { op: 'message.markRead', group: 'messages', write: true, fields: ['messages'], outputs: ['changed'] },
  { op: 'message.markUnread', group: 'messages', write: true, fields: ['messages'], outputs: ['changed'] },
  { op: 'message.star', group: 'messages', write: true, fields: ['messages'], outputs: ['changed'] },
  { op: 'message.archive', group: 'messages', write: true, fields: ['messages'], outputs: ['changed'] },
  { op: 'message.trash', group: 'messages', write: true, fields: ['messages'], outputs: ['changed'] },
  { op: 'thread.getMany', group: 'threads', write: false, fields: ['accounts', 'scope', 'query', 'max'], outputs: ['count', 'threads', 'text'] },
  { op: 'thread.get', group: 'threads', write: false, fields: ['messages'], outputs: ['subject', 'from', 'count', 'messages', 'text'] },
  { op: 'thread.reply', group: 'threads', write: true, fields: ['messages', 'text'], outputs: ['id', 'to'] },
  { op: 'thread.addLabel', group: 'threads', write: true, fields: ['messages', 'label'], outputs: ['changed'] },
  { op: 'thread.removeLabel', group: 'threads', write: true, fields: ['messages', 'label'], outputs: ['changed'] },
  { op: 'thread.trash', group: 'threads', write: true, fields: ['messages'], outputs: ['changed'] },
  { op: 'thread.untrash', group: 'threads', write: true, fields: ['messages'], outputs: ['changed'] },
  { op: 'draft.create', group: 'drafts', write: true, fields: ['account', 'to', 'cc', 'subject', 'text'], outputs: ['draftId', 'to'] },
  { op: 'draft.getMany', group: 'drafts', write: false, fields: ['accounts', 'max'], outputs: ['count', 'drafts', 'text'] },
  { op: 'draft.get', group: 'drafts', write: false, fields: ['account', 'drafts'], outputs: ['to', 'subject', 'text'] },
  { op: 'draft.delete', group: 'drafts', write: true, fields: ['account', 'drafts'], outputs: ['changed'] },
  { op: 'label.getMany', group: 'labels', write: false, fields: ['accounts'], outputs: ['count', 'labels', 'text'] },
  { op: 'label.get', group: 'labels', write: false, fields: ['accounts', 'label'], outputs: ['messagesTotal', 'messagesUnread', 'labels'] },
  { op: 'label.create', group: 'labels', write: true, fields: ['accounts', 'label'], outputs: ['label'] },
  { op: 'label.delete', group: 'labels', write: true, fields: ['accounts', 'label'], outputs: ['deleted'] },
  { op: 'rules.run', group: 'rules', write: true, fields: ['accounts'], outputs: ['changed'] },
  { op: 'rules.doc', group: 'rules', write: true, fields: ['accounts'], outputs: ['written'] },
];

export type Proxmox_Field = 'servers' | 'server' | 'guest' | 'search' | 'status' | 'snapshot' | 'description' | 'storage' | 'vmids' | 'disk' | 'growGb' | 'kinds' | 'notify';

export type Proxmox_Group = 'nodes' | 'guests' | 'snapshots' | 'storage' | 'disks' | 'updates';

interface Proxmox_Operation {
  op: string;
  group: Proxmox_Group;
  write: boolean;
  fields: Proxmox_Field[];
  outputs: string[];
}

export const PROXMOX_GROUPS: Proxmox_Group[] = ['nodes', 'guests', 'snapshots', 'storage', 'disks', 'updates'];

export const PROXMOX_UPDATE_KINDS = ['version', 'packages'] as const;

export const PROXMOX_GUEST_STATUSES = ['', 'running', 'stopped'] as const;

export const PROXMOX_OPERATIONS: Proxmox_Operation[] = [
  { op: 'nodes.list', group: 'nodes', write: false, fields: ['server'], outputs: ['count', 'nodes', 'text'] },
  { op: 'version.get', group: 'nodes', write: false, fields: ['server'], outputs: ['version', 'release'] },
  { op: 'tasks.list', group: 'nodes', write: false, fields: ['server'], outputs: ['count', 'tasks', 'backupRunning', 'text'] },
  { op: 'guests.list', group: 'guests', write: false, fields: ['server', 'search', 'status'], outputs: ['count', 'running', 'guests', 'text'] },
  { op: 'guest.status', group: 'guests', write: false, fields: ['server', 'guest'], outputs: ['vmid', 'name', 'status', 'running', 'cpu', 'memGb'] },
  { op: 'guest.config', group: 'guests', write: false, fields: ['server', 'guest'], outputs: ['config', 'text'] },
  { op: 'guest.manualStop', group: 'guests', write: false, fields: ['server', 'guest'], outputs: ['manual', 'reason', 'user', 'when', 'status'] },
  { op: 'guest.start', group: 'guests', write: true, fields: ['server', 'guest'], outputs: ['vmid', 'name', 'result'] },
  { op: 'guest.shutdown', group: 'guests', write: true, fields: ['server', 'guest'], outputs: ['vmid', 'name', 'result'] },
  { op: 'guest.reboot', group: 'guests', write: true, fields: ['server', 'guest'], outputs: ['vmid', 'name', 'result'] },
  { op: 'guest.stop', group: 'guests', write: true, fields: ['server', 'guest'], outputs: ['vmid', 'name', 'result'] },
  { op: 'snapshots.list', group: 'snapshots', write: false, fields: ['server', 'guest'], outputs: ['count', 'snapshots', 'latest', 'text'] },
  { op: 'snapshot.create', group: 'snapshots', write: true, fields: ['server', 'guest', 'snapshot', 'description'], outputs: ['vmid', 'name', 'snapshot'] },
  { op: 'snapshot.delete', group: 'snapshots', write: true, fields: ['server', 'guest', 'snapshot'], outputs: ['vmid', 'name', 'snapshot'] },
  { op: 'guest.backup', group: 'snapshots', write: true, fields: ['server', 'guest', 'storage'], outputs: ['vmid', 'name', 'storage', 'result'] },
  { op: 'storage.list', group: 'storage', write: false, fields: ['server'], outputs: ['count', 'storages', 'maxUsage', 'text'] },
  { op: 'disks.list', group: 'disks', write: false, fields: ['servers', 'vmids'], outputs: ['disks', 'maxUsage', 'count', 'text'] },
  { op: 'disk.grow', group: 'disks', write: true, fields: ['disk', 'growGb'], outputs: ['grown', 'disk', 'storage', 'storageFreeGb'] },
  { op: 'physicalDisks.list', group: 'disks', write: false, fields: ['server'], outputs: ['count', 'failing', 'disks', 'text'] },
  { op: 'zfs.list', group: 'disks', write: false, fields: ['server'], outputs: ['count', 'degraded', 'pools', 'text'] },
  { op: 'disks.check', group: 'disks', write: false, fields: ['servers', 'notify'], outputs: ['count', 'problems', 'warnings', 'alerts', 'failed', 'text'] },
  { op: 'updates.list', group: 'updates', write: false, fields: ['servers', 'kinds'], outputs: ['count', 'pending', 'servers', 'text'] },
  { op: 'updates.open', group: 'updates', write: true, fields: ['servers', 'kinds'], outputs: ['opened', 'tasks', 'updates'] },
];

export const UPDATE_OPERATIONS = [
  { op: 'update.open', ports: ['out'], outputs: ['opened', 'tasks', 'updates', 'text'] },
  { op: 'update.next', ports: ['estudar', 'decidir', 'validar', 'nada'], outputs: ['updateId', 'taskId', 'label', 'task', 'status', 'phase', 'approved', 'question', 'recommendation'] },
  { op: 'update.fromColumn', ports: ['encontrou', 'nada'], outputs: ['updateId', 'taskId', 'label', 'task', 'status'] },
  { op: 'update.hasMore', ports: ['sim', 'nao'], outputs: ['count', 'more'] },
  { op: 'update.study', ports: ['feito', 'maisTarde', 'cancelada', 'falhou'], outputs: ['status', 'risk', 'recommendation'] },
  { op: 'update.ask', ports: ['aprovou', 'recusou', 'maisTarde', 'semResposta', 'outro'], outputs: ['status', 'approved'] },
  { op: 'update.checks', ports: ['passou', 'falhou'], outputs: ['checks', 'failed', 'text'] },
  { op: 'update.install', ports: ['feito', 'falhou', 'precisaDeTi'], outputs: ['status'] },
] as const;

export const updateOperation = (op: unknown) => UPDATE_OPERATIONS.find((item) => item.op === op) ?? UPDATE_OPERATIONS[1];

export const UPDATE_PARTS = ['app', 'system', 'addons', 'hacs', 'firmware', 'other', 'apps'] as const;

export const UPDATE_PROVIDERS = ['', 'HOME_ASSISTANT', 'NEXTCLOUD', 'FORGEJO', 'DISPATCHARR', 'GAMETRACKER', 'FRIGATE', 'JELLYFIN', 'RADARR', 'SONARR', 'PROWLARR', 'BAZARR', 'QBITTORRENT', 'GITEA_MIRROR'] as const;

export const proxmoxOperation = (op: unknown) => PROXMOX_OPERATIONS.find((item) => item.op === op) ?? PROXMOX_OPERATIONS.find((item) => item.op === 'disks.list')!;

export const GMAIL_GROUPS: Gmail_Operation['group'][] = ['messages', 'threads', 'drafts', 'labels', 'rules'];

export const gmailOperation = (op: unknown) => GMAIL_OPERATIONS.find((item) => item.op === op) ?? GMAIL_OPERATIONS[0];

export const AI_TASKS = ['text', 'classify', 'extract'] as const;

export const CONDITION_OPS = ['equals', 'not_equals', 'contains', 'not_contains', 'gt', 'gte', 'lt', 'lte', 'empty', 'not_empty'];

export const NO_COMPARE_OPS = ['empty', 'not_empty'];

const slugPort = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .slice(0, 30) || 'categoria';

export const categoryPort = (name: string) => {
  const port = slugPort(name);
  return RESERVED_PORTS.includes(port) ? `c-${port}` : port;
};

export const newEntryPort = (taken: string[]) => {
  let port = '';
  while (!port || taken.includes(port) || RESERVED_PORTS.includes(port)) port = `c${Math.random().toString(36).slice(2, 6)}`;
  return port;
};

export interface Named_Entry {
  port: string;
  name: string;
  description: string;
}

export interface Case_Entry {
  port: string;
  name: string;
  op: string;
  compare: string;
}

const entryRecords = (config: WorkflowNodeConfig, key: string): Record<string, unknown>[] => {
  const value = config[key];
  if (!Array.isArray(value)) return [];
  return value.map((entry) => (typeof entry === 'object' && entry !== null ? (entry as Record<string, unknown>) : { name: String(entry) }));
};

const recordText = (record: Record<string, unknown>, key: string) => (typeof record[key] === 'string' ? (record[key] as string) : '');

export interface Value_Entry {
  name: string;
  value: string;
}

export const namedValues = (config: WorkflowNodeConfig): Value_Entry[] =>
  entryRecords(config, 'fields').map((entry) => ({ name: recordText(entry, 'name'), value: recordText(entry, 'value') }));

export const namedEntries = (config: WorkflowNodeConfig, key: string): Named_Entry[] =>
  entryRecords(config, key).map((entry) => ({ port: recordText(entry, 'port'), name: recordText(entry, 'name'), description: recordText(entry, 'description') }));

export const caseEntries = (config: WorkflowNodeConfig): Case_Entry[] =>
  entryRecords(config, 'cases').map((entry) => ({ port: recordText(entry, 'port'), name: recordText(entry, 'name'), op: recordText(entry, 'op') || 'equals', compare: recordText(entry, 'compare') }));

export const withEntryPorts = <T extends { port: string; name: string }>(entries: T[]): T[] => {
  const taken: string[] = [];
  return entries.map((entry) => {
    const legacy = entry.name.trim() ? categoryPort(entry.name) : '';
    const wanted = entry.port || legacy;
    const port = wanted && !taken.includes(wanted) && !RESERVED_PORTS.includes(wanted) ? wanted : newEntryPort([...taken, ...entries.map((item) => item.port)]);
    taken.push(port);
    return port === entry.port ? entry : { ...entry, port };
  });
};

export const withConfigPorts = (config: WorkflowNodeConfig, type?: WorkflowNodeType): WorkflowNodeConfig => {
  const next = { ...config };
  if (Array.isArray(config.categories)) next.categories = withEntryPorts(namedEntries(config, 'categories'));
  if (Array.isArray(config.fields) && type !== 'set') next.fields = withEntryPorts(namedEntries(config, 'fields'));
  if (Array.isArray(config.cases)) next.cases = withEntryPorts(caseEntries(config));
  return next;
};

export const withNodePorts = (nodes: WorkflowNode[]) => nodes.map((node) => ({ ...node, config: withConfigPorts(node.config, node.type) }));

const entryPort = (entry: { port: string; name: string }) => entry.port || categoryPort(entry.name);

const routedEntries = (node: Pick<WorkflowNode, 'type' | 'config'>): { port: string; name: string }[] => {
  if (node.type === 'ai' && node.config.task === 'classify') return namedEntries(node.config, 'categories');
  if (node.type === 'switch') return caseEntries(node.config);
  return [];
};

export const nodePorts = (node: Pick<WorkflowNode, 'type' | 'config'>): string[] => {
  switch (node.type) {
    case 'if':
      return ['sim', 'nao'];
    case 'forEach':
      return ['item', 'out'];
    case 'filter':
      return ['out', 'vazio'];
    case 'stop':
      return [];
    case 'gmail':
      return node.config.operation === 'message.sendAndWait' ? [REPLIED_PORT, NO_REPLY_PORT] : ['out'];
    case 'update':
      return node.config.operation === 'update.checks' && node.config.outsideWindow === 'stop' ? [...updateOperation(node.config.operation).ports, 'foraDaJanela'] : [...updateOperation(node.config.operation).ports];
    case 'proxmox':
      return node.config.operation === 'guest.manualStop' ? ['sim', 'nao'] : ['out'];
    case 'pbs':
      return node.config.operation === 'backups.check' ? ['passou', 'aguardaBackup', 'falhou'] : ['out'];
    case 'switch':
      return [...routedEntries(node).filter((entry) => entry.port || entry.name.trim()).map(entryPort), OTHER_PORT];
    case 'ai':
      if (node.config.task === 'classify') return [...routedEntries(node).filter((entry) => entry.port || entry.name.trim()).map(entryPort), OTHER_PORT];
      return ['out'];
    default:
      return ['out'];
  }
};

export const portLabel = (node: Pick<WorkflowNode, 'type' | 'config'>, port: string, translate: (key: string) => string) => {
  const entry = routedEntries(node).find((item) => entryPort(item) === port);
  if (entry && port !== OTHER_PORT) return entry.name.trim() || translate('ports.unnamed');
  return translate(`ports.${port}`);
};

export const nodeOutputs = (node: Pick<WorkflowNode, 'type' | 'config'>): string[] => {
  switch (node.type) {
    case 'trigger':
      if (node.config.mode === 'column') return ['taskId', 'projectId', 'stateId', 'date', 'time'];
      if (node.config.mode === 'github') return [...GITHUB_TRIGGER_OUTPUTS];
      if (node.config.mode !== 'gmail') return ['date', 'time'];
      return node.config.batch === true ? ['emails', 'count', 'text'] : ['email', 'from', 'subject', 'snippet', 'text', 'date', 'time'];
    case 'gmail':
      return gmailOperation(node.config.operation).outputs;
    case 'ai':
      if (node.config.task === 'classify') return ['category'];
      if (node.config.task === 'extract') return [...namedEntries(node.config, 'fields').map((entry) => entry.name).filter(Boolean), 'data'];
      return ['text', 'decision'];
    case 'agent':
      return ['text', 'decision'];
    case 'if':
      return ['result'];
    case 'wait':
      return ['until'];
    case 'forEach':
      return ['item', 'index', 'count', 'results', 'failed'];
    case 'set':
      return namedValues(node.config).map((entry) => entry.name).filter(Boolean);
    case 'merge':
      return ['inputs', 'arrived'];
    case 'subworkflow':
      return ['result', 'runId'];
    case 'ping':
      return ['total', 'downCount', 'newCount', 'backCount', 'down', 'newDown', 'back', 'ok', 'text'];
    case 'filter':
      return ['items', 'count', 'text'];
    case 'switch':
      return ['case', 'value'];
    case 'stop':
      return [];
    case 'board':
      if (node.config.operation === 'task.timer') return ['taskId', 'at', 'to'];
      return node.config.operation === 'task.move' ? ['taskId', 'from', 'to'] : ['taskId', 'title', 'number'];
    case 'proxmox':
      return [...proxmoxOperation(node.config.operation).outputs];
    case 'homeassistant':
      return [...haOperation(node.config.operation).outputs];
    case 'opengym':
      return [...openGymOperation(node.config.operation).outputs];
    case 'trek':
      return [...trekOperation(node.config.operation).outputs];
    case 'adguard':
      return [...adguardOperation(node.config.operation).outputs];
    case 'nextcloud':
      return [...nextcloudOperation(node.config.operation).outputs];
    case 'forgejo':
      return [...forgejoOperation(node.config.operation).outputs];
    case 'dispatcharr':
      return [...dispatcharrOperation(node.config.operation).outputs];
    case 'gametracker':
      return [...gameTrackerOperation(node.config.operation).outputs];
    case 'immich':
      return [...immichOperation(node.config.operation).outputs];
    case 'stirling':
      return [...stirlingOperation(node.config.operation).outputs];
    case 'clickhouse':
      return [...clickhouseOperation(node.config.operation).outputs];
    case 'nginx':
      return [...nginxOperation(node.config.operation).outputs];
    case 'coolify':
      return [...coolifyOperation(node.config.operation).outputs];
    case 'pbs':
      return [...pbsOperation(node.config.operation).outputs];
    case 'frigate':
      return [...frigateOperation(node.config.operation).outputs];
    case 'jellyfin':
      return [...jellyfinOperation(node.config.operation).outputs];
    case 'mediaapp':
      return [...mediaAppOperation(node.config.operation).outputs];
    case 'giteamirror':
      return [...giteaMirrorOperation(node.config.operation).outputs];
    case 'github':
      return [...githubOperation(node.config.operation).outputs];
    case 'zigbeedongle':
      return [...zigbeeDongleOperation(node.config.operation).outputs];
    case 'netbird':
      return [...netbirdOperation(node.config.operation).outputs];
    case 'doc':
      return ['docId', 'title'];
    case 'update':
      return [...updateOperation(node.config.operation).outputs];
    default:
      return ['title'];
  }
};

export const isWriteNode = (node: Pick<WorkflowNode, 'type' | 'config'>) =>
  (node.type === 'gmail' && gmailOperation(node.config.operation).write) ||
  (node.type === 'proxmox' && proxmoxOperation(node.config.operation).write) ||
  (node.type === 'homeassistant' && haOperation(node.config.operation).write) ||
  (node.type === 'opengym' && openGymOperation(node.config.operation).write) ||
  (node.type === 'trek' && trekOperation(node.config.operation).write) ||
  (node.type === 'adguard' && adguardOperation(node.config.operation).write) ||
  (node.type === 'nextcloud' && nextcloudOperation(node.config.operation).write) ||
  (node.type === 'forgejo' && forgejoOperation(node.config.operation).write) ||
  (node.type === 'dispatcharr' && dispatcharrOperation(node.config.operation).write) ||
  (node.type === 'gametracker' && gameTrackerOperation(node.config.operation).write) ||
  (node.type === 'immich' && immichOperation(node.config.operation).write) ||
  (node.type === 'stirling' && stirlingOperation(node.config.operation).write) ||
  (node.type === 'clickhouse' && clickhouseOperation(node.config.operation).write) ||
  (node.type === 'nginx' && nginxOperation(node.config.operation).write) ||
  (node.type === 'coolify' && coolifyOperation(node.config.operation).write) ||
  (node.type === 'pbs' && pbsOperation(node.config.operation).write) ||
  (node.type === 'frigate' && frigateOperation(node.config.operation).write) ||
  (node.type === 'jellyfin' && jellyfinOperation(node.config.operation).write) ||
  (node.type === 'mediaapp' && mediaAppOperation(node.config.operation).write) ||
  (node.type === 'giteamirror' && giteaMirrorOperation(node.config.operation).write) ||
  (node.type === 'github' && githubOperation(node.config.operation).write) ||
  (node.type === 'zigbeedongle' && zigbeeDongleOperation(node.config.operation).write) ||
  (node.type === 'netbird' && netbirdOperation(node.config.operation).write) ||
  (node.type === 'ping' && (node.config.notify !== false || node.config.todo !== false)) ||
  (node.type === 'proxmox' && node.config.operation === 'disks.check' && node.config.notify !== false) ||
  (node.type === 'update' && node.config.operation !== 'update.hasMore') ||
  (node.type === 'calendar' && node.config.operation !== 'events.list') ||
  ['notify', 'chat', 'todo', 'board', 'agent', 'subworkflow', 'doc'].includes(node.type);

export const defaultTimeout = (type: WorkflowNodeType, operation?: unknown) =>
  type === 'agent' ? 15 : type === 'gmail' && operation === 'rules.run' ? 30 : 5;

const ID_BASE: Record<string, string> = {
  trigger: 'quando',
  gmail: 'gmail',
  ai: 'ia',
  agent: 'agente',
  if: 'se',
  wait: 'esperar',
  forEach: 'paracada',
  filter: 'filtrar',
  switch: 'escolher',
  stop: 'parar',
  set: 'definir',
  merge: 'juntar',
  subworkflow: 'correr',
  notify: 'aviso',
  chat: 'chat',
  todo: 'tarefa',
  calendar: 'calendario',
  board: 'quadro',
  update: 'atualizacao',
  proxmox: 'proxmox',
  homeassistant: 'ha',
  opengym: 'opengym',
  trek: 'trek',
  adguard: 'adguard',
  nextcloud: 'nextcloud',
  forgejo: 'forgejo',
  dispatcharr: 'dispatcharr',
  gametracker: 'gametracker',
  immich: 'immich',
  stirling: 'stirling',
  clickhouse: 'clickhouse',
  nginx: 'nginx',
  coolify: 'coolify',
  pbs: 'pbs',
  frigate: 'frigate',
  jellyfin: 'jellyfin',
  mediaapp: 'media',
  giteamirror: 'giteaMirror',
  github: 'github',
  zigbeedongle: 'dongle',
  netbird: 'netbird',
  ping: 'ping',
};

export const nextNodeId = (type: WorkflowNodeType, nodes: WorkflowNode[], reserved: string[] = []) => {
  const base = ID_BASE[type] ?? 'passo';
  const used = (id: string) => nodes.some((node) => node.id === id) || reserved.includes(id);
  if (!used(base)) return base;
  let index = 2;
  while (used(`${base}${index}`)) index += 1;
  return `${base}${index}`;
};

export const configString = (config: WorkflowNodeConfig, key: string) => {
  const value = config[key];
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
};

export const configList = (config: WorkflowNodeConfig, key: string) => {
  const value = config[key];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
};

export const reachableFrom = (startId: string | undefined, edges: WorkflowEdge[]) => {
  const found = new Set<string>();
  if (!startId) return found;
  const queue = [startId];
  found.add(startId);
  while (queue.length) {
    const current = queue.shift()!;
    for (const edge of edges) {
      if (edge.from !== current || found.has(edge.to)) continue;
      found.add(edge.to);
      queue.push(edge.to);
    }
  }
  return found;
};

export interface Problems_Context {
  reachable: Set<string>;
  workflowAgent: string | null;
  edges: WorkflowEdge[];
  ids: Set<string>;
  inBothBranches: Set<string>;
  known: Record<string, Set<string>>;
}

export const knownIds = (options: Workflow_Options, allWorkflowIds: string[]): Record<string, Set<string>> => ({
  accountIds: new Set([...options.gmailAccounts.map((account) => account.id), ...options.apps.map((app) => app.id)]),
  serverIds: new Set(options.servers.map((server) => server.id)),
  serverId: new Set(options.servers.map((server) => server.id)),
  docIds: new Set(options.docs.map((doc) => doc.id)),
  listId: new Set(options.todoLists.map((list) => list.id)),
  projectId: new Set(options.projects.map((project) => project.id)),
  stateId: new Set(options.projects.flatMap((project) => project.states.map((state) => state.id))),
  workflowId: new Set(allWorkflowIds),
});

const linkKeysInUse = (node: WorkflowNode) => {
  if (node.type === 'trigger') return node.config.mode === 'column' ? ['stateId'] : node.config.mode === 'gmail' ? ['accountIds'] : [];
  if (node.type === 'todo' && node.config.listMode === 'name') return ['projectId', 'docIds'];
  return null;
};

const hasLostLink = (node: WorkflowNode, known: Record<string, Set<string>>) =>
  Object.entries(known).some(([key, ids]) => {
    const config = node.config;
    const inUse = linkKeysInUse(node);
    if (!ids.size || (inUse && !inUse.includes(key))) return false;
    const values = Array.isArray(config[key]) ? configList(config, key) : [configString(config, key)];
    return values.some((value) => value.trim() !== '' && !value.includes('{{') && !ids.has(value));
  });

export const WARNING_PREFIX = 'warnings.';

export const TOKEN_PATTERN = /\{\{\s*([\w-]+)\.([\w.]+)[^}]*\}\}/g;

const portTargets = (edges: WorkflowEdge[], from: string, port: string) => edges.filter((edge) => edge.from === from && edge.port === port).map((edge) => edge.to);

const reachableFromMany = (starts: string[], edges: WorkflowEdge[]) => {
  const found = new Set<string>();
  for (const start of starts) reachableFrom(start, edges).forEach((id) => found.add(id));
  return found;
};

const bothBranches = (nodes: WorkflowNode[], edges: WorkflowEdge[]) => {
  const found = new Set<string>();
  for (const node of nodes.filter((item) => item.type === 'forEach')) {
    const inside = reachableFromMany(portTargets(edges, node.id, 'item'), edges);
    const after = reachableFromMany(portTargets(edges, node.id, 'out'), edges);
    inside.forEach((id) => {
      if (after.has(id)) found.add(id);
    });
  }
  return found;
};

export const ancestorIds = (nodeId: string, edges: WorkflowEdge[]) => {
  const found = new Set<string>();
  const queue = [nodeId];
  while (queue.length) {
    const current = queue.shift()!;
    for (const edge of edges) {
      if (edge.to !== current || found.has(edge.from)) continue;
      found.add(edge.from);
      queue.push(edge.from);
    }
  }
  return found;
};

const configTexts = (value: unknown): string[] => {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(configTexts);
  if (typeof value === 'object' && value !== null) return Object.values(value).flatMap(configTexts);
  return [];
};

export const problemsContext = (nodes: WorkflowNode[], edges: WorkflowEdge[], workflowAgent: string | null, known: Record<string, Set<string>> = {}): Problems_Context => ({
  known,
  reachable: reachableFrom(nodes.find((node) => node.type === 'trigger')?.id, edges),
  workflowAgent,
  edges,
  ids: new Set(nodes.map((node) => node.id)),
  inBothBranches: bothBranches(nodes, edges),
});

export const isWarning = (key: string) => key.startsWith(WARNING_PREFIX);

const LABEL_OPERATIONS = ['message.addLabel', 'message.removeLabel', 'thread.addLabel', 'thread.removeLabel', 'label.get', 'label.create', 'label.delete'];

export const nodeProblems = (node: WorkflowNode, context: Problems_Context): string[] => {
  const config = node.config;
  const blank = (key: string) => !configString(config, key).trim();
  const problems: string[] = [];
  switch (node.type) {
    case 'trigger':
      if (config.mode === 'schedule' && config.repeat === 'ONCE' && blank('runAt')) problems.push('problems.runAt');
      if (config.mode === 'schedule' && config.repeat === 'ONCE' && !blank('runAt') && new Date(configString(config, 'runAt')).getTime() < Date.now()) problems.push(`${WARNING_PREFIX}runAtPast`);
      if (config.mode === 'schedule' && config.repeat !== 'ONCE' && blank('time')) problems.push('problems.time');
      if (config.mode === 'column' && blank('stateId')) problems.push('problems.stateId');
      if (config.mode === 'github' && blank('repo')) problems.push('problems.githubRepo');
      break;
    case 'github': {
      const fields = githubOperation(config.operation).fields;
      if (blank('repo')) problems.push('problems.githubRepo');
      if (fields.includes('number') && blank('number')) problems.push('problems.githubNumber');
      if (fields.includes('title') && blank('title')) problems.push('problems.githubTitle');
      if (config.operation === 'issue.comment' && blank('body')) problems.push('problems.githubBody');
      break;
    }
    case 'gmail': {
      const fields = gmailOperation(config.operation).fields;
      if (fields.includes('messages') && blank('messages')) problems.push('problems.messages');
      if (fields.includes('drafts') && blank('drafts')) problems.push('problems.drafts');
      if (fields.includes('to') && blank('to')) problems.push('problems.to');
      if (fields.includes('text') && blank('text')) problems.push('problems.text');
      if (LABEL_OPERATIONS.includes(gmailOperation(config.operation).op) && blank('label')) problems.push('problems.label');
      break;
    }
    case 'set':
      if (!namedValues(config).some((entry) => entry.name.trim())) problems.push('problems.setFields');
      break;
    case 'subworkflow':
      if (blank('workflowId')) problems.push('problems.workflowId');
      break;
    case 'calendar':
      if ((config.operation || 'event.create') === 'event.create' && blank('date')) problems.push('problems.calendarDate');
      if (config.operation === 'event.delete' && blank('dedupeKey')) problems.push('problems.calendarKey');
      break;
    case 'todo':
      if (config.listMode === 'name' ? blank('listName') : blank('listId')) problems.push(config.listMode === 'name' ? 'problems.listName' : 'problems.listId');
      break;
    case 'board':
      if (blank('projectId')) problems.push('problems.projectId');
      if ((config.operation === 'task.move' || config.operation === 'task.timer') && blank('stateId')) problems.push('problems.stateId');
      if ((config.operation === 'task.move' || config.operation === 'task.timer') && blank('taskId')) problems.push('problems.taskId');
      break;
    case 'homeassistant':
      haOperation(config.operation).fields.forEach((item) => {
        const key = HA_REQUIRED[item];
        if (key && blank(key)) problems.push(`problems.ha.${key}`);
      });
      break;
    case 'opengym':
      openGymOperation(config.operation).fields.forEach((item) => {
        const key = OPENGYM_REQUIRED[item];
        if (key && blank(key)) problems.push(`problems.opengym.${key}`);
      });
      if (config.operation === 'week.schedule' && blank('weekDays')) problems.push('problems.opengym.weekDays');
      break;
    case 'trek':
      if (config.operation === 'tool.read' && blank('tool')) problems.push('problems.trek.tool');
      break;
    case 'proxmox': {
      const fields = proxmoxOperation(config.operation).fields;
      if (fields.includes('disk') && blank('target')) problems.push('problems.diskTarget');
      if (fields.includes('guest') && blank('target')) problems.push('problems.guestTarget');
      if (fields.includes('snapshot') && blank('snapshot')) problems.push('problems.snapshot');
      break;
    }
    case 'update':
      if (!['update.next', 'update.fromColumn', 'update.hasMore', 'update.open'].includes(String(config.operation)) && blank('updateId')) problems.push('problems.updateId');
      if (['update.fromColumn', 'update.hasMore'].includes(String(config.operation)) && blank('stateId')) problems.push('problems.stateId');
      break;
    case 'doc':
      if (blank('title')) problems.push('problems.docTitle');
      if (blank('content')) problems.push('problems.docContent');
      break;
    case 'agent':
      if (blank('agentKey') && !context.workflowAgent) problems.push('problems.agent');
      break;
    case 'ai':
      if (config.task === 'classify' && !namedEntries(config, 'categories').some((entry) => entry.name.trim())) problems.push('problems.categories');
      if (config.task === 'extract' && !namedEntries(config, 'fields').some((entry) => entry.name.trim())) problems.push('problems.fields');
      break;
    case 'if':
    case 'switch':
      if (blank('value')) problems.push('problems.value');
      break;
    case 'filter':
      if (blank('items')) problems.push('problems.items');
      break;
    case 'forEach':
      if (blank('items')) problems.push('problems.items');
      if (!portTargets(context.edges, node.id, 'item').length) problems.push('problems.noItemBranch');
      break;
  }
  if (node.type !== 'trigger' && !context.reachable.has(node.id)) problems.push('problems.unreachable');
  if (context.inBothBranches.has(node.id)) problems.push('problems.bothBranches');
  if (hasLostLink(node, context.known)) problems.push(`${WARNING_PREFIX}lostLink`);
  const upstream = ancestorIds(node.id, context.edges);
  const references = new Set<string>();
  for (const text of configTexts(config)) {
    for (const match of text.matchAll(TOKEN_PATTERN)) {
      if (!upstream.has(match[1])) references.add(match[1]);
    }
  }
  if ([...references].some((id) => context.ids.has(id))) problems.push(`${WARNING_PREFIX}notUpstream`);
  if ([...references].some((id) => !context.ids.has(id))) problems.push(`${WARNING_PREFIX}unknownStep`);
  return problems;
};

export interface Picker_Entry {
  key: string;
  type: WorkflowNodeType;
  config: WorkflowNodeConfig;
  nameKey: string;
  nameValues?: Record<string, string>;
  agentColor?: number;
}
