import type { Diagram_Edge, Diagram_Node } from '../../../Hooks/Structure/useStructure';

export const NODE_WIDTH = 220;
export const NODE_HEIGHT = 64;
const GAP_X = 36;
const GAP_Y = 80;
const COLUMN_GAP = 110;
const NEW_NODES_OFFSET = 160;

const isPlaced = (node: Diagram_Node) => typeof node.x === 'number' && typeof node.y === 'number';

const depthsOf = (nodes: Diagram_Node[], edges: Diagram_Edge[]) => {
  const ids = new Set(nodes.map((node) => node.id));
  const links = edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target));
  const incoming = new Set(links.map((edge) => edge.target));
  const depth = new Map<string, number>();
  const queue = nodes.filter((node) => !incoming.has(node.id)).map((node) => node.id);
  queue.forEach((id) => depth.set(id, 0));
  while (queue.length) {
    const id = queue.shift()!;
    for (const edge of links.filter((link) => link.source === id)) {
      if (depth.has(edge.target)) continue;
      depth.set(edge.target, (depth.get(id) ?? 0) + 1);
      queue.push(edge.target);
    }
  }
  return (id: string) => depth.get(id) ?? 0;
};

const columnsOf = (nodes: Diagram_Node[], roomOrder: string[]) => {
  const keys = [...roomOrder, ...new Set(nodes.map((node) => node.roomId ?? '').filter((id) => id && !roomOrder.includes(id))), ''];
  return keys
    .map((key) => nodes.filter((node) => (node.roomId ?? '') === key))
    .filter((column) => column.length > 0);
};

const gridLayout = (nodes: Diagram_Node[], edges: Diagram_Edge[], roomOrder: string[]) => {
  const depthOf = depthsOf(nodes, edges);
  const positions = new Map<string, { x: number; y: number }>();
  let offsetX = 0;
  for (const column of columnsOf(nodes, roomOrder)) {
    const rows = new Map<number, Diagram_Node[]>();
    column.forEach((node) => rows.set(depthOf(node.id), [...(rows.get(depthOf(node.id)) ?? []), node]));
    const sortedRows = [...rows.entries()].sort(([a], [b]) => a - b);
    const widest = Math.max(...sortedRows.map(([, row]) => row.length));
    sortedRows.forEach(([, row], rowIndex) => {
      const rowWidth = row.length * NODE_WIDTH + (row.length - 1) * GAP_X;
      const columnWidth = widest * NODE_WIDTH + (widest - 1) * GAP_X;
      const start = offsetX + (columnWidth - rowWidth) / 2;
      row.forEach((node, index) => positions.set(node.id, { x: Math.round(start + index * (NODE_WIDTH + GAP_X)), y: rowIndex * (NODE_HEIGHT + GAP_Y) }));
    });
    offsetX += widest * NODE_WIDTH + (widest - 1) * GAP_X + COLUMN_GAP;
  }
  return positions;
};

export const layoutDiagram = (nodes: Diagram_Node[], edges: Diagram_Edge[], roomOrder: string[]): Diagram_Node[] => {
  const missing = nodes.filter((node) => !isPlaced(node));
  if (!missing.length) return nodes;
  const placed = nodes.filter(isPlaced);
  const layout = gridLayout(placed.length ? missing : nodes, edges, roomOrder);
  const shiftY = placed.length ? Math.max(...placed.map((node) => node.y!)) + NODE_HEIGHT + NEW_NODES_OFFSET : 0;
  const shiftX = placed.length ? Math.min(...placed.map((node) => node.x!)) : 0;
  return nodes.map((node) => {
    if (isPlaced(node)) return node;
    const position = layout.get(node.id) ?? { x: 0, y: 0 };
    return { ...node, x: position.x + shiftX, y: position.y + shiftY };
  });
};

export const nextBoxPosition = (nodes: Diagram_Node[]) => {
  const placed = nodes.filter(isPlaced);
  if (!placed.length) return { x: 0, y: 0 };
  return { x: Math.min(...placed.map((node) => node.x!)), y: Math.max(...placed.map((node) => node.y!)) + NODE_HEIGHT + GAP_Y };
};
