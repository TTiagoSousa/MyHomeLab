import {
  Diagram,
  DiagramEdge,
  DiagramNode,
  StructureInventory,
} from '../structure.types';
import { refExists } from './refExists';
import { refNodeId } from './refNodeId';

export interface MergeOptions {
  /** 'ai' = a IA refez o diagrama; 'user' = a página (ou o Jarvis a pedido dele) gravou-o tal como está. */
  from: 'ai' | 'user';
  /** Caixas manuais que ele pediu para tirar (só assim saem num 'ai'). */
  removeManual?: string[];
}

/**
 * Junta o diagrama novo ao que estava guardado:
 * - as caixas com `ref` ficam com o id fixo e só entram se isso existir mesmo na casa;
 * - a divisão tem de ser desta casa (senão fica sem divisão);
 * - quem não traz posição fica com a que tinha; num 'ai', quem já tinha posição fica nela;
 * - num 'ai', o que ele pôs à mão (manual) fica sempre, igual, e caixas novas da IA nunca
 *   são manuais; num 'user', o que é novo passa a manual;
 * - a origem do estado (statusFrom) fica a que havia, a não ser que venha outra ou null;
 * - num 'ai', caixas sem ref com o nome da casa ou de uma divisão saem: a página já as
 *   desenha como molduras;
 * - ligações sem uma das pontas, de uma caixa para si própria ou repetidas saem.
 */
const nameKey = (name: string) => name.trim().toLowerCase();

export function mergeDiagram(
  previous: Diagram,
  incoming: Diagram,
  inventory: StructureInventory,
  options: MergeOptions,
): Diagram {
  const before = new Map(previous.nodes.map((node) => [node.id, node]));
  const rooms = new Set(inventory.rooms.map((room) => room.id));
  const removed = new Set(options.removeManual ?? []);
  const idMap = new Map<string, string>();
  const nodes = new Map<string, DiagramNode>();
  const frameNames = new Set(
    [inventory.house.name, ...inventory.rooms.map((room) => room.name)].map(
      nameKey,
    ),
  );

  for (const node of incoming.nodes) {
    if (
      options.from === 'ai' &&
      !node.ref &&
      node.kind === 'custom' &&
      frameNames.has(nameKey(node.label))
    )
      continue;
    let id = node.id;
    if (node.ref) {
      const refId = refNodeId(node.ref.type, node.ref.id);
      // Um aparelho que já estava no diagrama e agora está desligado da rede continua a
      // ser da casa: só não aparece na lista do router neste momento.
      const knownDevice = node.ref.type === 'device' && before.has(refId);
      if (!refExists(inventory, node.ref) && !knownDevice) continue;
      id = refId;
    }
    idMap.set(node.id, id);
    if (nodes.has(id)) continue;
    const old = before.get(id);
    if (options.from === 'ai' && old?.manual) {
      if (!removed.has(id)) nodes.set(id, old);
      continue;
    }
    const oldPosition =
      old?.x !== undefined && old?.y !== undefined
        ? { x: old.x, y: old.y }
        : null;
    const newPosition =
      node.x !== undefined && node.y !== undefined
        ? { x: node.x, y: node.y }
        : null;
    // Quando a IA refaz o diagrama, as caixas que já existiam ficam fixas onde ele as
    // deixou; só a página (ou ele, pelo Jarvis) as muda de sítio.
    const position =
      (options.from === 'ai'
        ? (oldPosition ?? newPosition)
        : (newPosition ?? oldPosition)) ?? {};
    const manual =
      options.from === 'user' ? (old ? Boolean(old.manual) : true) : false;
    const statusFrom =
      node.statusFrom === undefined ? old?.statusFrom : node.statusFrom;
    const {
      x: _x,
      y: _y,
      manual: _manual,
      statusFrom: _statusFrom,
      ...rest
    } = node;
    nodes.set(id, {
      ...rest,
      id,
      roomId: node.roomId && rooms.has(node.roomId) ? node.roomId : null,
      ...position,
      ...(manual ? { manual: true } : {}),
      ...(statusFrom ? { statusFrom } : {}),
    });
  }

  if (options.from === 'ai') {
    for (const old of previous.nodes) {
      if (old.manual && !removed.has(old.id) && !nodes.has(old.id))
        nodes.set(old.id, old);
    }
  }

  const beforeEdges = new Map(previous.edges.map((edge) => [edge.id, edge]));
  const edges = new Map<string, DiagramEdge>();
  const seen = new Set<string>();
  const add = (edge: DiagramEdge) => {
    if (!nodes.has(edge.source) || !nodes.has(edge.target)) return;
    if (edge.source === edge.target) return;
    const key = `${edge.source}|${edge.target}|${edge.kind ?? ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    let id = edge.id;
    while (edges.has(id)) id = `${id}_`;
    edges.set(id, { ...edge, id });
  };

  for (const edge of incoming.edges) {
    const source = idMap.get(edge.source) ?? edge.source;
    const target = idMap.get(edge.target) ?? edge.target;
    const manual =
      options.from === 'user'
        ? beforeEdges.has(edge.id)
          ? Boolean(beforeEdges.get(edge.id)?.manual)
          : true
        : false;
    const { manual: _manual, ...rest } = edge;
    add({
      ...rest,
      source,
      target,
      ...(manual ? { manual: true } : {}),
    });
  }
  if (options.from === 'ai') {
    for (const old of previous.edges) {
      if (old.manual && !removed.has(old.id)) add(old);
    }
  }

  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}
