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
  'board',
  'forEach',
  'filter',
  'switch',
  'stop',
] as const;

export type NodeType = (typeof NODE_TYPES)[number];

/** As operações do nó Gmail; as "write" mudam a caixa de correio ou enviam. */
export const GMAIL_OPERATIONS = {
  'message.getMany': { label: 'Ler emails', write: false },
  'message.get': { label: 'Ler um email', write: false },
  'message.send': { label: 'Enviar um email', write: true },
  'message.reply': { label: 'Responder a um email', write: true },
  'message.addLabel': { label: 'Pôr uma etiqueta', write: true },
  'message.removeLabel': { label: 'Tirar uma etiqueta', write: true },
  'message.markRead': { label: 'Marcar como lido', write: true },
  'message.markUnread': { label: 'Marcar como por ler', write: true },
  'message.archive': { label: 'Arquivar', write: true },
  'message.trash': { label: 'Mandar para o lixo', write: true },
  'message.star': { label: 'Pôr estrela', write: true },
  'draft.create': { label: 'Criar um rascunho', write: true },
  'label.getMany': { label: 'Ver as etiquetas', write: false },
  'label.create': { label: 'Criar uma etiqueta', write: true },
  'rules.run': { label: 'Correr as regras', write: true },
} as const;

export type GmailOperation = keyof typeof GMAIL_OPERATIONS;

/** As operações do Gmail que mandam um email (contam para o limite diário). */
export const GMAIL_SENDS: string[] = [
  'message.send',
  'message.reply',
  'draft.create',
];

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

/** As regras do workflow (coluna `settings`). */
export interface WorkflowSettings {
  maxSendsPerDay?: number;
  quietFrom?: string;
  quietTo?: string;
  retentionDays?: number;
}

/** Uma volta de um "Para cada": a execução-filha a começar, com o item. */
export interface ForEachChild {
  item: unknown;
  index: number;
  pending: string[];
}

/** O que um nó devolve ao motor. */
export interface NodeResult {
  output: Record<string, unknown>;
  /** A saída por onde segue (por omissão "out"). */
  port?: string;
  /** A linha da linha do tempo. */
  summary: string;
  /** Um "Esperar": a execução pára até esta hora. */
  waitUntil?: Date;
  /** Um "Parar": acaba a execução assim. */
  stop?: { status: 'done' | 'failed'; message: string };
  /** Um "Para cada": as execuções-filhas a criar. */
  children?: { items: unknown[] };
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
  return ['notify', 'chat', 'todo', 'board', 'agent'].includes(node.type);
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
  board: 'Criar tarefa (quadro)',
  forEach: 'Para cada',
  filter: 'Filtrar',
  switch: 'Escolher caminho',
  stop: 'Parar',
};
