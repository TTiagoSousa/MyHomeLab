import { BadRequestException } from '@nestjs/common';
import {
  ERROR_PORT,
  ITEM_PORT,
  NODE_LABELS,
  nodePorts,
  NODE_TYPES,
  NodeType,
  WorkflowEdge,
  WorkflowGraph,
  WorkflowNode,
} from '../workflow.types';

const MAX_NODES = 100;
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

/**
 * Valida o desenho que chega do editor ou de um agente: tipos conhecidos, ids únicos, um
 * só "Quando", ligações entre nós que existem e pelas saídas que o nó tem. Sem posição,
 * o nó vai para uma coluna a seguir ao que o liga (o Jarvis não precisa de as dar).
 */
export function parseGraph(
  rawNodes: unknown,
  rawEdges: unknown,
): WorkflowGraph {
  if (!Array.isArray(rawNodes)) throw new BadRequestException('Faltam os nós.');
  if (rawNodes.length > MAX_NODES) {
    throw new BadRequestException(`No máximo ${MAX_NODES} nós por workflow.`);
  }
  const nodes: WorkflowNode[] = rawNodes.map((raw, index) => {
    if (!isObject(raw))
      throw new BadRequestException(`O nó ${index + 1} não é válido.`);
    const type = raw.type as NodeType;
    if (!NODE_TYPES.includes(type)) {
      throw new BadRequestException(
        `O tipo de nó "${String(raw.type)}" não existe.`,
      );
    }
    const id = cleanId(text(raw.id, 40)) || `n${index + 1}`;
    return {
      id,
      type,
      name: text(raw.name, 80) || NODE_LABELS[type],
      note: text(raw.note, 2000),
      x: Number.isFinite(Number(raw.x)) ? Number(raw.x) : Number.NaN,
      y: Number.isFinite(Number(raw.y)) ? Number(raw.y) : Number.NaN,
      config: isObject(raw.config) ? raw.config : {},
    };
  });
  const ids = new Set(nodes.map((node) => node.id));
  if (ids.size !== nodes.length)
    throw new BadRequestException('Há dois nós com o mesmo id.');
  const triggers = nodes.filter((node) => node.type === 'trigger');
  if (triggers.length !== 1) {
    throw new BadRequestException('Um workflow tem um nó "Quando", e só um.');
  }

  const edges: WorkflowEdge[] = (Array.isArray(rawEdges) ? rawEdges : []).map(
    (raw, index) => {
      if (!isObject(raw))
        throw new BadRequestException(`A ligação ${index + 1} não é válida.`);
      const from = cleanId(text(raw.from, 40));
      const to = cleanId(text(raw.to, 40));
      const source = nodes.find((node) => node.id === from);
      if (!source || !ids.has(to)) {
        throw new BadRequestException(
          `A ligação ${index + 1} liga a um nó que não existe.`,
        );
      }
      if (from === to)
        throw new BadRequestException('Um nó não se liga a si próprio.');
      if (to === triggers[0].id) {
        throw new BadRequestException(
          'Nada liga ao "Quando": é por onde o workflow começa.',
        );
      }
      const port = text(raw.port, 30) || nodePorts(source)[0];
      if (port !== ERROR_PORT && !nodePorts(source).includes(port)) {
        throw new BadRequestException(
          `"${source.name}" não tem a saída "${port}" (tem: ${[...nodePorts(source), ERROR_PORT].join(', ')}).`,
        );
      }
      return { id: text(raw.id, 60) || `e${index + 1}`, from, port, to };
    },
  );
  const unique = new Map(
    edges.map((edge) => [`${edge.from}|${edge.port}|${edge.to}`, edge]),
  );
  if (hasCycle([...unique.values()])) {
    throw new BadRequestException(
      'O desenho tem um ciclo (um passo volta a um anterior): para repetir passos usa o "Para cada" ou, no fim, o "Recomeçar o workflow".',
    );
  }
  checkForEach(nodes, [...unique.values()]);
  return {
    nodes: placeNodes(nodes, [...unique.values()], triggers[0].id),
    edges: [...unique.values()],
  };
}

/** Os passos a que se chega a partir destes (eles incluídos). */
function reachable(edges: WorkflowEdge[], starts: string[]) {
  const seen = new Set(starts);
  const queue = [...starts];
  while (queue.length) {
    const current = queue.shift()!;
    for (const edge of edges) {
      if (edge.from !== current || seen.has(edge.to)) continue;
      seen.add(edge.to);
      queue.push(edge.to);
    }
  }
  return seen;
}

/**
 * O "Para cada": os passos da saída "item" correm nas voltas (execuções-filhas) e os da
 * saída "segue" na execução-mãe, depois de as voltas acabarem — um passo não pode estar
 * nos dois lados. E não há "Para cada" dentro de outro (as voltas não têm voltas).
 */
function checkForEach(nodes: WorkflowNode[], edges: WorkflowEdge[]) {
  for (const node of nodes.filter((item) => item.type === 'forEach')) {
    const targets = (port: string) =>
      edges
        .filter((edge) => edge.from === node.id && edge.port === port)
        .map((edge) => edge.to);
    const inside = reachable(edges, targets(ITEM_PORT));
    const after = reachable(edges, targets('out'));
    const both = nodes.find(
      (item) => inside.has(item.id) && after.has(item.id),
    );
    if (both) {
      throw new BadRequestException(
        `«${both.name}» está ligado às duas saídas do «${node.name}» ("para cada" e "segue"): os passos de cada volta e os de depois têm de ser separados.`,
      );
    }
    const nested = nodes.find(
      (item) => item.type === 'forEach' && inside.has(item.id),
    );
    if (nested) {
      throw new BadRequestException(
        `«${nested.name}» está dentro das voltas do «${node.name}»: um "Para cada" dentro de outro não dá (usa um "Correr workflow" na volta).`,
      );
    }
  }
}

/** Só letras, números, "_" e "-" (sem acentos): é o que as fichas "{{passo.campo}}" aceitam. */
const cleanId = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[^\w-]/g, '')
    .slice(0, 40);

/** Um caminho que volta a um passo por onde já passou. */
function hasCycle(edges: WorkflowEdge[]) {
  const next = new Map<string, string[]>();
  for (const edge of edges)
    next.set(edge.from, [...(next.get(edge.from) ?? []), edge.to]);
  const state = new Map<string, 'open' | 'done'>();
  const visit = (id: string): boolean => {
    if (state.get(id) === 'open') return true;
    if (state.get(id) === 'done') return false;
    state.set(id, 'open');
    const found = (next.get(id) ?? []).some(visit);
    state.set(id, 'done');
    return found;
  };
  return [...next.keys()].some(visit);
}

const COLUMN_PX = 260;
const ROW_PX = 130;

/** Os nós sem posição ficam em colunas pela distância ao "Quando". */
function placeNodes(
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
  start: string,
) {
  if (nodes.every((node) => Number.isFinite(node.x) && Number.isFinite(node.y)))
    return nodes;
  const depth = new Map<string, number>([[start, 0]]);
  const queue = [start];
  while (queue.length) {
    const current = queue.shift()!;
    for (const edge of edges.filter((item) => item.from === current)) {
      if (depth.has(edge.to)) continue;
      depth.set(edge.to, (depth.get(current) ?? 0) + 1);
      queue.push(edge.to);
    }
  }
  const rows = new Map<number, number>();
  return nodes.map((node) => {
    if (Number.isFinite(node.x) && Number.isFinite(node.y)) return node;
    const column = depth.get(node.id) ?? Math.max(0, ...depth.values()) + 1;
    const row = rows.get(column) ?? 0;
    rows.set(column, row + 1);
    return { ...node, x: column * COLUMN_PX, y: row * ROW_PX };
  });
}
