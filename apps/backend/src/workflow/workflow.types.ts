import { haOperation } from './homeAssistantOperations';
import { openGymOperation } from './openGymOperations';
import { trekOperation } from './trekOperations';
import { adguardOperation } from './adguardOperations';
import { nextcloudOperation } from './nextcloudOperations';
import { forgejoOperation } from './forgejoOperations';
import { dispatcharrOperation } from './dispatcharrOperations';
import { frigateOperation } from './frigateOperations';
import { zigbeeDongleOperation } from './zigbeeDongleOperations';
import { netbirdOperation } from './netbirdOperations';
import { jellyfinOperation } from './jellyfinOperations';
import { mediaAppOperation } from './mediaAppOperations';
import { giteaMirrorOperation } from './giteaMirrorOperations';
import { githubOperation } from './githubOperations';
import { gameTrackerOperation } from './gametrackerOperations';
import { immichOperation } from './immichOperations';
import { stirlingOperation } from './stirlingOperations';
import { clickhouseOperation } from './clickhouseOperations';
import { nginxOperation } from './nginxOperations';
import { coolifyOperation } from './coolifyOperations';
import { pbsOperation } from './pbsOperations';
import { proxmoxOperation } from './proxmoxOperations';

/**
 * Os tipos de nó dos workflows e as saídas de cada um. O desenho (nós e ligações) fica em
 * JSON no Workflow; isto é o que o código aceita nesse JSON e o que o motor sabe correr.
 * As apps (por agora o Gmail) têm um só tipo de nó com a operação na config, como no n8n.
 */
export const NODE_TYPES = [
  'trigger',
  'gmail',
  'ai',
  'agent',
  'if',
  'wait',
  'notify',
  'chat',
  'todo',
  'calendar',
  'board',
  'forEach',
  'filter',
  'switch',
  'stop',
  'set',
  'merge',
  'subworkflow',
  'proxmox',
  'homeassistant',
  'opengym',
  'trek',
  'adguard',
  'nextcloud',
  'forgejo',
  'dispatcharr',
  'gametracker',
  'immich',
  'stirling',
  'clickhouse',
  'nginx',
  'coolify',
  'pbs',
  'frigate',
  'jellyfin',
  'mediaapp',
  'giteamirror',
  'github',
  'zigbeedongle',
  'netbird',
  'ping',
  'doc',
  'update',
] as const;

export type NodeType = (typeof NODE_TYPES)[number];

/** As operações do nó Gmail; as "write" mudam a caixa de correio ou enviam. */
export const GMAIL_OPERATIONS = {
  'message.getMany': { label: 'Ler emails', write: false },
  'message.get': { label: 'Ler um email', write: false },
  'message.send': { label: 'Enviar um email', write: true },
  'message.sendAndWait': {
    label: 'Enviar e esperar pela resposta',
    write: true,
  },
  'message.reply': { label: 'Responder a um email', write: true },
  'message.addLabel': { label: 'Pôr uma etiqueta', write: true },
  'message.removeLabel': { label: 'Tirar uma etiqueta', write: true },
  'message.markRead': { label: 'Marcar como lido', write: true },
  'message.markUnread': { label: 'Marcar como por ler', write: true },
  'message.archive': { label: 'Arquivar', write: true },
  'message.trash': { label: 'Mandar para o lixo', write: true },
  'message.star': { label: 'Pôr estrela', write: true },
  'thread.getMany': { label: 'Ler conversas', write: false },
  'thread.get': { label: 'Ler uma conversa', write: false },
  'thread.reply': { label: 'Responder a uma conversa', write: true },
  'thread.addLabel': { label: 'Pôr uma etiqueta na conversa', write: true },
  'thread.removeLabel': {
    label: 'Tirar uma etiqueta da conversa',
    write: true,
  },
  'thread.trash': { label: 'Mandar a conversa para o lixo', write: true },
  'thread.untrash': { label: 'Tirar a conversa do lixo', write: true },
  'draft.create': { label: 'Criar um rascunho', write: true },
  'draft.getMany': { label: 'Ver os rascunhos', write: false },
  'draft.get': { label: 'Ler um rascunho', write: false },
  'draft.delete': { label: 'Apagar um rascunho', write: true },
  'label.getMany': { label: 'Ver as etiquetas', write: false },
  'label.get': { label: 'Ver uma etiqueta', write: false },
  'label.create': { label: 'Criar uma etiqueta', write: true },
  'label.delete': { label: 'Apagar uma etiqueta', write: true },
  'rules.run': { label: 'Correr as regras', write: true },
  'rules.doc': { label: 'Escrever as regras num documento', write: true },
} as const;

export type GmailOperation = keyof typeof GMAIL_OPERATIONS;

/** As operações do Gmail que mandam um email (contam para o limite diário). */
export const GMAIL_SENDS: string[] = [
  'message.send',
  'message.sendAndWait',
  'message.reply',
  'thread.reply',
  'draft.create',
];

/** "Enviar e esperar pela resposta": as duas saídas. */
export const REPLIED_PORT = 'respondeu';
export const NO_REPLY_PORT = 'semResposta';

/**
 * O nó "Atualização": as fases de uma atualização (o estudo, a decisão dele, as validações
 * e a instalação), cada uma com as suas saídas. Todas mudam ou esperam: num teste simulam-se.
 */
export const UPDATE_OPERATIONS = {
  'update.open': { label: 'Ver e abrir as novas', ports: ['out'] },
  'update.next': {
    label: 'Pegar a próxima',
    ports: ['estudar', 'decidir', 'validar', 'nada'],
  },
  'update.fromColumn': {
    label: 'Pegar a próxima da coluna',
    ports: ['encontrou', 'nada'],
  },
  'update.hasMore': {
    label: 'Tem mais na coluna?',
    ports: ['sim', 'nao'],
  },
  'update.study': {
    label: 'Estudar',
    ports: ['feito', 'maisTarde', 'cancelada', 'falhou'],
  },
  'update.ask': {
    label: 'Pedir a tua decisão',
    ports: ['aprovou', 'recusou', 'maisTarde', 'semResposta', 'outro'],
  },
  'update.checks': { label: 'Validações', ports: ['passou', 'falhou'] },
  'update.install': {
    label: 'Instalar e verificar',
    ports: ['feito', 'falhou', 'precisaDeTi'],
  },
} as const;

export type UpdateOperation = keyof typeof UPDATE_OPERATIONS;

export const updateOperation = (operation: unknown) =>
  UPDATE_OPERATIONS[operation as UpdateOperation] ??
  UPDATE_OPERATIONS['update.next'];

/** As tarefas do nó de IA rápida (sem ferramentas). */
export const AI_TASKS = ['text', 'classify', 'extract'] as const;
export type AiTask = (typeof AI_TASKS)[number];

export const ERROR_PORT = 'erro';
export const OTHER_PORT = 'outro';
export const ITEM_PORT = 'item';
export const EMPTY_PORT = 'vazio';

/** Nomes de saída que uma categoria ou um caso não podem usar. */
const RESERVED_PORTS = [
  'out',
  ERROR_PORT,
  OTHER_PORT,
  ITEM_PORT,
  EMPTY_PORT,
  'sim',
  'nao',
  'respondeu',
  'semResposta',
];

export type NodeConfig = Record<string, unknown>;

export interface WorkflowNode {
  id: string;
  type: NodeType;
  name: string;
  note: string;
  x: number;
  y: number;
  config: NodeConfig;
}

export interface WorkflowEdge {
  id: string;
  from: string;
  port: string;
  to: string;
}

/** O que o workflow valia quando a execução começou (o prompt, o agente, os docs). */
export interface WorkflowSnapshot {
  prompt: string;
  agentKey: string | null;
  docIds: string[];
}

export interface WorkflowGraph {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  workflow?: WorkflowSnapshot;
}

/** O que acontece quando uma execução falha: avisar e/ou correr outro workflow. */
export interface WorkflowOnError {
  notify?: boolean;
  workflowId?: string;
}

/** As regras do workflow (coluna `settings`). */
export interface WorkflowSettings {
  maxSendsPerDay?: number;
  /** Teto de tokens de IA por dia (Lisboa) do workflow; sem valor ou 0 = sem teto. */
  maxTokensPerDay?: number;
  quietFrom?: string;
  quietTo?: string;
  retentionDays?: number;
  onError?: WorkflowOnError;
  /**
   * "Uma de cada vez, mesmo à espera": as execuções à espera (um "Esperar", um estudo, as
   * voltas) também ocupam a vez — a seguinte só começa quando a anterior acabar.
   */
  serial?: boolean;
}

/** Uma volta de um "Para cada" (fica dentro da execução-mãe e não aparece nas listas). */
export const FOR_EACH_TRIGGER = 'forEach';
/** Uma execução começada por um passo "Correr workflow" de outro workflow. */
export const SUBWORKFLOW_TRIGGER = 'subworkflow';
/** Uma execução do workflow de erro de outro (não volta a chamar o de erro). */
export const ERROR_TRIGGER = 'error';
/** Uma execução começada porque uma tarefa entrou na coluna do "Quando". */
export const COLUMN_TRIGGER = 'column';
/** Uma execução começada por um "Recomeçar o workflow" da anterior. */
export const RESTART_TRIGGER = 'restart';
/** "Recomeçar o workflow": no máximo tantas vezes seguidas (por omissão 50). */
export const restartLimit = (config: NodeConfig) =>
  Math.min(500, Math.max(1, Math.round(Number(config.maxRestarts) || 50)));
/** As execuções-filhas por que um passo espera (a mãe fica parada até acabarem). */
export const CHILD_TRIGGERS = [FOR_EACH_TRIGGER, SUBWORKFLOW_TRIGGER];
/** Quantos "Correr workflow" dentro de outros, no máximo. */
export const MAX_CALL_DEPTH = 3;
/** "Para cada": no máximo tantas voltas, e tantas ao mesmo tempo (por omissão 2). */
export const MAX_FOR_EACH_ITEMS = 100;
export const forEachConcurrency = (config: NodeConfig) =>
  Math.min(10, Math.max(1, Math.round(Number(config.concurrency) || 2)));

/** O que um nó devolve ao motor. */
export interface NodeResult {
  output: Record<string, unknown>;
  /** A saída por onde segue (por omissão "out"). */
  port?: string;
  /** A linha da linha do tempo. */
  summary: string;
  /** Um "Esperar": a execução pára até esta hora. */
  waitUntil?: Date;
  /** Um "Parar": acaba a execução assim (com `restart`, começa logo outra igual). */
  stop?: { status: 'done' | 'failed'; message: string; restart?: number };
  /** Um "Para cada": as execuções-filhas a criar (no máximo `concurrency` ao mesmo tempo). */
  children?: { items: unknown[]; concurrency: number };
  /** Um "Correr workflow": a execução a criar e se espera pelo resultado. */
  subworkflow?: {
    workflowId: string;
    data: Record<string, unknown>;
    wait: boolean;
  };
  tokensIn?: number;
  tokensOut?: number;
}

/** Um valor que veio do JSON como texto (objetos e listas ficam vazios). */
export const asText = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number' || typeof value === 'boolean'
      ? String(value)
      : '';

/** O id de uma categoria antiga (sem `port`), a partir do nome; nunca um nome reservado. */
export const categoryPort = (name: string) => {
  const port =
    name
      .normalize('NFD')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .slice(0, 30) || 'categoria';
  return RESERVED_PORTS.includes(port) ? `c-${port}` : port;
};

export interface NamedEntry {
  port: string;
  name: string;
  description: string;
  op?: string;
  compare?: string;
}

/**
 * As categorias do "Classificar" ou os casos do "Escolher caminho": cada uma com a sua saída
 * (`port`, que não muda quando o nome muda; as antigas sem `port` usam o nome).
 */
export const entriesOf = (config: NodeConfig, key: 'categories' | 'cases') => {
  const raw = Array.isArray(config[key]) ? (config[key] as unknown[]) : [];
  const seen = new Set<string>();
  const entries: NamedEntry[] = [];
  for (const value of raw) {
    const item = (
      typeof value === 'object' && value !== null ? value : { name: value }
    ) as Record<string, unknown>;
    const name = asText(item.name).trim();
    const given = asText(item.port).trim();
    // Sem nome e sem saída fixa não conta; com saída fixa conta (o editor mostra-a como "sem nome").
    if (!name && !given) continue;
    const port =
      given && !RESERVED_PORTS.includes(given)
        ? given.slice(0, 30)
        : categoryPort(name);
    if (seen.has(port)) continue;
    seen.add(port);
    entries.push({
      port,
      name,
      description: asText(item.description).trim(),
      op: asText(item.op) || undefined,
      compare: asText(item.compare),
    });
  }
  return entries;
};

export const categoriesOf = (config: NodeConfig) =>
  entriesOf(config, 'categories')
    .map((entry) => entry.name)
    .filter(Boolean);

/** As saídas normais de um nó; qualquer nó pode ainda ter a saída "erro". */
export function nodePorts(
  node: Pick<WorkflowNode, 'type' | 'config'>,
): string[] {
  switch (node.type) {
    case 'if':
      return ['sim', 'nao'];
    case 'ai':
      return node.config.task === 'classify'
        ? [
            ...entriesOf(node.config, 'categories').map((entry) => entry.port),
            OTHER_PORT,
          ]
        : ['out'];
    case 'switch':
      return [
        ...entriesOf(node.config, 'cases').map((entry) => entry.port),
        OTHER_PORT,
      ];
    case 'forEach':
      return [ITEM_PORT, 'out'];
    case 'filter':
      return ['out', EMPTY_PORT];
    case 'stop':
      return [];
    case 'gmail':
      return node.config.operation === 'message.sendAndWait'
        ? [REPLIED_PORT, NO_REPLY_PORT]
        : ['out'];
    case 'update':
      return node.config.operation === 'update.checks' &&
        node.config.outsideWindow === 'stop'
        ? [...updateOperation(node.config.operation).ports, 'foraDaJanela']
        : [...updateOperation(node.config.operation).ports];
    case 'proxmox':
      return node.config.operation === 'guest.manualStop'
        ? ['sim', 'nao']
        : ['out'];
    case 'pbs':
      return node.config.operation === 'backups.check'
        ? ['passou', 'aguardaBackup', 'falhou']
        : ['out'];
    default:
      return ['out'];
  }
}

/** Os nós que mudam alguma coisa lá fora (não correm a sério num "Testar passo" simulado). */
export function isWriteNode(node: Pick<WorkflowNode, 'type' | 'config'>) {
  if (node.type === 'gmail') {
    const operation = GMAIL_OPERATIONS[node.config.operation as GmailOperation];
    return !operation || operation.write;
  }
  if (node.type === 'proxmox') {
    // A "Saúde dos discos" só lê, mas com "Avisar" abre avisos (como o Ping).
    if (node.config.operation === 'disks.check')
      return node.config.notify !== false;
    return proxmoxOperation(node.config.operation)?.write !== false;
  }
  if (node.type === 'homeassistant')
    return haOperation(node.config.operation)?.write !== false;
  if (node.type === 'opengym')
    return openGymOperation(node.config.operation)?.write !== false;
  if (node.type === 'trek')
    return trekOperation(node.config.operation)?.write !== false;
  if (node.type === 'adguard')
    return adguardOperation(node.config.operation)?.write !== false;
  if (node.type === 'nextcloud')
    return nextcloudOperation(node.config.operation)?.write !== false;
  if (node.type === 'forgejo')
    return forgejoOperation(node.config.operation)?.write !== false;
  if (node.type === 'dispatcharr')
    return dispatcharrOperation(node.config.operation)?.write !== false;
  if (node.type === 'frigate')
    return frigateOperation(node.config.operation)?.write !== false;
  if (node.type === 'jellyfin')
    return jellyfinOperation(node.config.operation)?.write !== false;
  if (node.type === 'mediaapp')
    return mediaAppOperation(node.config.operation)?.write !== false;
  if (node.type === 'giteamirror')
    return giteaMirrorOperation(node.config.operation)?.write !== false;
  if (node.type === 'github')
    return githubOperation(node.config.operation)?.write !== false;
  if (node.type === 'zigbeedongle')
    return zigbeeDongleOperation(node.config.operation)?.write !== false;
  if (node.type === 'netbird')
    return netbirdOperation(node.config.operation)?.write !== false;
  if (node.type === 'ping')
    return node.config.notify !== false || node.config.todo !== false;
  if (node.type === 'gametracker')
    return gameTrackerOperation(node.config.operation)?.write !== false;
  if (node.type === 'immich')
    return immichOperation(node.config.operation)?.write !== false;
  if (node.type === 'stirling')
    return stirlingOperation(node.config.operation)?.write !== false;
  if (node.type === 'clickhouse')
    return clickhouseOperation(node.config.operation)?.write !== false;
  if (node.type === 'nginx')
    return nginxOperation(node.config.operation)?.write !== false;
  if (node.type === 'coolify')
    return coolifyOperation(node.config.operation)?.write !== false;
  if (node.type === 'pbs')
    return pbsOperation(node.config.operation)?.write !== false;
  if (node.type === 'update') return node.config.operation !== 'update.hasMore';
  if (node.type === 'doc') return true;
  if (node.type === 'calendar') return node.config.operation !== 'events.list';
  return ['notify', 'chat', 'todo', 'board', 'agent', 'subworkflow'].includes(
    node.type,
  );
}

/** Os nomes dos tipos, para as mensagens dos agentes e dos erros. */
export const NODE_LABELS: Record<NodeType, string> = {
  trigger: 'Quando',
  gmail: 'Gmail',
  ai: 'IA',
  agent: 'Agente',
  if: 'Se',
  wait: 'Esperar',
  notify: 'Notificar',
  chat: 'Pôr no chat',
  todo: 'Criar tarefa (Tarefas)',
  calendar: 'Calendário',
  board: 'Criar tarefa (quadro)',
  forEach: 'Para cada',
  filter: 'Filtrar',
  switch: 'Escolher caminho',
  stop: 'Parar',
  set: 'Definir valores',
  merge: 'Juntar',
  subworkflow: 'Correr workflow',
  proxmox: 'Proxmox',
  homeassistant: 'Home Assistant',
  opengym: 'openGym',
  trek: 'TREK',
  adguard: 'AdGuard',
  nextcloud: 'Nextcloud',
  forgejo: 'Forgejo',
  dispatcharr: 'Dispatcharr',
  gametracker: 'GamesTracker',
  immich: 'Immich',
  stirling: 'Stirling-PDF',
  clickhouse: 'ClickHouse',
  nginx: 'Nginx Proxy Manager',
  coolify: 'Coolify',
  pbs: 'PBS',
  frigate: 'Frigate',
  jellyfin: 'Jellyfin',
  mediaapp: 'Filmes e séries',
  giteamirror: 'Gitea Mirror',
  github: 'GitHub',
  zigbeedongle: 'SONOFF Dongle',
  netbird: 'NetBird',
  ping: 'Ping',
  doc: 'Escrever registo',
  update: 'Atualização',
};
