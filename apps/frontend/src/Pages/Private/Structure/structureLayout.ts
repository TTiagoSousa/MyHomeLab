import type { Diagram_Edge, Diagram_Node } from '../../../Hooks/Structure/useStructure';

export const NODE_WIDTH = 220;
export const NODE_HEIGHT = 64;
const GAP_X = 36;
const GAP_Y = 80;
const STACK_GAP = 40;
const SPINE_STEP = 240;
const BRANCH_OFFSET = 140;
const BRANCH_GAP = 110;
const BRANCH_DROP = 240;
const NEW_NODES_OFFSET = 160;
const SIDE_DEVICE_X = -(NODE_WIDTH + 2 * GAP_X);

const SPINE_KINDS = new Set(['internet', 'router', 'extender', 'switch']);
const STACKED_KINDS = new Set(['app', 'database', 'device']);
const SERVICE_KINDS = new Set(['app', 'database']);

export const isServiceEdge = (edge: Diagram_Edge, kindOf: Map<string, string>) => {
  const source = kindOf.get(edge.source) ?? '';
  const target = kindOf.get(edge.target) ?? '';
  return (SERVICE_KINDS.has(source) && target === 'device') || (source === 'device' && SERVICE_KINDS.has(target));
};

interface Tree_Node {
  id: string;
  stacked: string[];
  spread: Tree_Node[];
  width: number;
  height: number;
}

type Positions = Map<string, { x: number; y: number }>;

const isPlaced = (node: Diagram_Node) => typeof node.x === 'number' && typeof node.y === 'number';

const childrenMap = (nodes: Diagram_Node[], edges: Diagram_Edge[], kindOf: Map<string, string>) => {
  const ids = new Set(nodes.map((node) => node.id));
  const children = new Map<string, string[]>();
  const incoming = new Set<string>();
  for (const edge of edges) {
    if (!ids.has(edge.source) || !ids.has(edge.target) || edge.source === edge.target || isServiceEdge(edge, kindOf)) continue;
    children.set(edge.source, [...(children.get(edge.source) ?? []), edge.target]);
    incoming.add(edge.target);
  }
  return { children, incoming };
};

const spreadWidth = (spread: Tree_Node[]) => spread.reduce((sum, child) => sum + child.width, 0) + Math.max(spread.length - 1, 0) * GAP_X;

const buildTree = (id: string, children: Map<string, string[]>, kindOf: Map<string, string>, visited: Set<string>): Tree_Node => {
  visited.add(id);
  const kids = (children.get(id) ?? []).filter((kid) => !visited.has(kid));
  kids.forEach((kid) => visited.add(kid));
  const isLeaf = (kid: string) => !(children.get(kid) ?? []).some((grandKid) => !visited.has(grandKid));
  const stacked = kids.filter((kid) => STACKED_KINDS.has(kindOf.get(kid) ?? '') && isLeaf(kid));
  const spread = kids.filter((kid) => !stacked.includes(kid)).map((kid) => buildTree(kid, children, kindOf, visited));
  const stackHeight = stacked.length * (NODE_HEIGHT + STACK_GAP);
  const spreadHeight = spread.length ? GAP_Y + Math.max(...spread.map((child) => child.height)) : 0;
  return { id, stacked, spread, width: Math.max(NODE_WIDTH, spreadWidth(spread)), height: NODE_HEIGHT + stackHeight + spreadHeight };
};

const placeTree = (tree: Tree_Node, left: number, top: number, positions: Positions, childTop?: number) => {
  const x = Math.round(left + (tree.width - NODE_WIDTH) / 2);
  positions.set(tree.id, { x, y: top });
  tree.stacked.forEach((id, index) => positions.set(id, { x, y: top + (index + 1) * (NODE_HEIGHT + STACK_GAP) }));
  let childLeft = left + (tree.width - spreadWidth(tree.spread)) / 2;
  const rowTop = childTop ?? top + NODE_HEIGHT + tree.stacked.length * (NODE_HEIGHT + STACK_GAP) + GAP_Y;
  for (const child of tree.spread) {
    placeTree(child, childLeft, rowTop, positions);
    childLeft += child.width + GAP_X;
  }
};

const descendantsOf = (id: string, children: Map<string, string[]>) => {
  const found = new Set<string>([id]);
  const queue = [id];
  while (queue.length) {
    for (const kid of children.get(queue.shift()!) ?? []) {
      if (found.has(kid)) continue;
      found.add(kid);
      queue.push(kid);
    }
  }
  return found;
};

const appsOfDevices = (edges: Diagram_Edge[], kindOf: Map<string, string>) => {
  const linkedApps = new Map<string, string[]>();
  for (const edge of edges.filter((item) => isServiceEdge(item, kindOf))) {
    const [device, app] = kindOf.get(edge.source) === 'device' ? [edge.source, edge.target] : [edge.target, edge.source];
    linkedApps.set(device, [...(linkedApps.get(device) ?? []), app]);
  }
  return linkedApps;
};

const besideTheirApps = (branches: { id: string; top: number }[], linkedApps: Map<string, string[]>, children: Map<string, string[]>) => {
  const moving = branches.filter((branch) => linkedApps.has(branch.id));
  const ordered = branches.filter((branch) => !linkedApps.has(branch.id));
  for (const device of moving) {
    const apps = linkedApps.get(device.id) ?? [];
    const hostIndex = ordered.findIndex((branch) => apps.some((app) => descendantsOf(branch.id, children).has(app)));
    if (hostIndex === -1) ordered.push(device);
    else ordered.splice(hostIndex + 1, 0, device);
  }
  return ordered;
};

const houseLayout = (nodes: Diagram_Node[], edges: Diagram_Edge[]): Positions => {
  const kindOf = new Map(nodes.map((node) => [node.id, node.kind as string]));
  const { children, incoming } = childrenMap(nodes, edges, kindOf);
  const linkedApps = appsOfDevices(edges, kindOf);
  const isSpine = (id: string) => SPINE_KINDS.has(kindOf.get(id) ?? '');
  const isLooseDevice = (id: string) => kindOf.get(id) === 'device' && !linkedApps.has(id) && !(children.get(id) ?? []).length;
  const positions: Positions = new Map();
  const visited = new Set<string>();
  const branches: { id: string; top: number }[] = [];
  let spineIndex = 0;
  let sideBottom = -Infinity;

  const walkSpine = (id: string) => {
    visited.add(id);
    const top = spineIndex * SPINE_STEP;
    positions.set(id, { x: 0, y: top });
    spineIndex += 1;
    const kids = (children.get(id) ?? []).filter((kid) => !visited.has(kid));
    kids.filter(isLooseDevice).forEach((kid) => {
      visited.add(kid);
      const sideTop = Math.max(top + SPINE_STEP / 2, sideBottom + STACK_GAP);
      positions.set(kid, { x: SIDE_DEVICE_X, y: sideTop });
      sideBottom = sideTop + NODE_HEIGHT;
    });
    kids.filter((kid) => !isSpine(kid) && !isLooseDevice(kid)).forEach((kid) => branches.push({ id: kid, top: top + SPINE_STEP }));
    kids.filter(isSpine).forEach((kid) => {
      if (!visited.has(kid)) walkSpine(kid);
    });
  };

  const roots = nodes.filter((node) => !incoming.has(node.id));
  roots.filter((node) => isSpine(node.id)).forEach((node) => walkSpine(node.id));
  nodes.filter((node) => isSpine(node.id) && !visited.has(node.id)).forEach((node) => walkSpine(node.id));
  roots.filter((node) => !isSpine(node.id)).forEach((node) => branches.push({ id: node.id, top: 0 }));

  const spineBottom = Math.max(0, ...[...positions.entries()].filter(([id]) => isSpine(id)).map(([, position]) => position.y));
  let previousRight: number | null = null;
  for (const branch of besideTheirApps(branches, linkedApps, children)) {
    if (visited.has(branch.id)) continue;
    const tree = buildTree(branch.id, children, kindOf, visited);
    const branchX = NODE_WIDTH + BRANCH_OFFSET;
    const left: number = previousRight === null ? branchX - (tree.width - NODE_WIDTH) / 2 : previousRight + BRANCH_GAP;
    const childTop = Math.max(branch.top, spineBottom) + NODE_HEIGHT + BRANCH_DROP;
    placeTree(tree, left, branch.top, positions, tree.stacked.length ? undefined : childTop);
    previousRight = left + tree.width;
  }

  nodes.filter((node) => !positions.has(node.id)).forEach((node, index) => positions.set(node.id, { x: index * (NODE_WIDTH + GAP_X), y: spineBottom + 2 * SPINE_STEP }));
  return positions;
};

export const layoutDiagram = (nodes: Diagram_Node[], edges: Diagram_Edge[]): Diagram_Node[] => {
  const missing = nodes.filter((node) => !isPlaced(node));
  if (!missing.length) return nodes;
  const placed = nodes.filter(isPlaced);
  const layout = houseLayout(placed.length ? missing : nodes, edges);
  const shiftY = placed.length ? Math.max(...placed.map((node) => node.y!)) + NODE_HEIGHT + NEW_NODES_OFFSET : 0;
  const shiftX = placed.length ? Math.min(...placed.map((node) => node.x!)) : 0;
  return nodes.map((node) => {
    if (isPlaced(node)) return node;
    const position = layout.get(node.id) ?? { x: 0, y: 0 };
    return { ...node, x: position.x + shiftX, y: position.y + shiftY };
  });
};

export const arrangeDiagram = (nodes: Diagram_Node[], edges: Diagram_Edge[]): Diagram_Node[] =>
  layoutDiagram(
    nodes.map((node) => ({ ...node, x: undefined, y: undefined })),
    edges,
  );

export const nextBoxPosition = (nodes: Diagram_Node[]) => {
  const placed = nodes.filter(isPlaced);
  if (!placed.length) return { x: 0, y: 0 };
  return { x: Math.min(...placed.map((node) => node.x!)), y: Math.max(...placed.map((node) => node.y!)) + NODE_HEIGHT + GAP_Y };
};
