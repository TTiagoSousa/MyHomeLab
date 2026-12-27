import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  applyNodeChanges,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type NodeChange,
} from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import type { Diagram_Edge, Diagram_Node } from '../../../Hooks/Structure/useStructure';
import type { House_Room } from '../../../Hooks/Settings/useHouses';
import { Structure_Node, Structure_Room, type Structure_Flow_Node, type Structure_Room_Node } from './Structure_Node';
import { NODE_HEIGHT, NODE_WIDTH, isServiceEdge } from './structureLayout';
import type { Structure_Status } from '../../../Hooks/Structure/useStructureStatus';
import { edgeFlowState, nodeFlowStates, type Flow_State } from './structureStatus';
import { statusText } from './structureStatusText';

const NODE_TYPES = { item: Structure_Node, room: Structure_Room };
const FIT_OPTIONS = { padding: 0.2, maxZoom: 1 };
const FIT_DELAY_MS = 30;
const ROOM_PADDING = 28;
const ROOM_LABEL_SPACE = 22;
const ROOM_PREFIX = 'room:';
const HOUSE_FRAME_ID = `${ROOM_PREFIX}house`;
const EMPTY_ROOM_GAP = 40;
const EMPTY_ROOM_HEIGHT = NODE_HEIGHT + 2 * ROOM_PADDING + ROOM_LABEL_SPACE;
const EMPTY_ROOM_WIDTH = NODE_WIDTH + 2 * ROOM_PADDING;
const OUTSIDE_KINDS = new Set(['internet']);
const EDGE_TYPE = 'smoothstep';
const EDGE_PATH = { borderRadius: 10, offset: 18 };

const MINIMAP_COLORS: Record<string, string> = {
  internet: 'var(--accent)',
  router: 'var(--agent-hue-2)',
  extender: 'var(--agent-hue-2)',
  switch: 'var(--agent-hue-1)',
  server: 'var(--agent-hue-4)',
  guest: 'var(--agent-hue-3)',
  app: 'var(--text-soft)',
};

interface Structure_Canvas_Props {
  nodes: Diagram_Node[];
  edges: Diagram_Edge[];
  rooms: House_Room[];
  houseName: string;
  fitKey: number;
  status: Structure_Status | null;
  onChange: (nodes: Diagram_Node[], edges: Diagram_Edge[]) => void;
}

interface Node_Flow {
  flow: Flow_State;
  text: string;
}

const toFlowNodes = (nodes: Diagram_Node[], current: Structure_Flow_Node[], flows: Map<string, Node_Flow>): Structure_Flow_Node[] =>
  nodes.map((node) => {
    const previous = current.find((item) => item.id === node.id);
    return {
      ...previous,
      id: node.id,
      type: 'item',
      position: previous?.dragging ? previous.position : { x: node.x ?? 0, y: node.y ?? 0 },
      deletable: Boolean(node.manual),
      data: { node, flow: flows.get(node.id)?.flow, flowText: flows.get(node.id)?.text },
    };
  });

interface Frame_Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const boxOf = (items: Structure_Flow_Node[]): Frame_Box => ({
  left: Math.min(...items.map((item) => item.position.x)) - ROOM_PADDING,
  top: Math.min(...items.map((item) => item.position.y)) - ROOM_PADDING - ROOM_LABEL_SPACE,
  right: Math.max(...items.map((item) => item.position.x + (item.measured?.width ?? NODE_WIDTH))) + ROOM_PADDING,
  bottom: Math.max(...items.map((item) => item.position.y + (item.measured?.height ?? NODE_HEIGHT))) + ROOM_PADDING,
});

const frameNode = (id: string, box: Frame_Box, data: Structure_Room_Node['data'], zIndex: number): Structure_Room_Node => ({
  id,
  type: 'room',
  position: { x: box.left, y: box.top },
  data,
  draggable: false,
  selectable: false,
  deletable: false,
  connectable: false,
  focusable: false,
  zIndex,
  width: box.right - box.left,
  height: box.bottom - box.top,
  measured: { width: box.right - box.left, height: box.bottom - box.top },
  style: { width: box.right - box.left, height: box.bottom - box.top },
});

const frameNodes = (flowNodes: Structure_Flow_Node[], rooms: House_Room[], houseName: string): Structure_Room_Node[] => {
  const inside = flowNodes.filter((item) => !OUTSIDE_KINDS.has(item.data.node.kind) || item.data.node.roomId);
  const roomBoxes = rooms.flatMap((room) => {
    const members = inside.filter((item) => item.data.node.roomId === room.id);
    return members.length ? [{ room, box: boxOf(members) }] : [];
  });
  const emptyRooms = rooms.filter((room) => !roomBoxes.some((item) => item.room.id === room.id));
  const anchor = roomBoxes.length
    ? { left: Math.max(...roomBoxes.map((item) => item.box.right)) + EMPTY_ROOM_GAP, top: Math.min(...roomBoxes.map((item) => item.box.top)) }
    : inside.length
      ? { left: boxOf(inside).left, top: boxOf(inside).top - EMPTY_ROOM_HEIGHT - EMPTY_ROOM_GAP }
      : { left: 0, top: 0 };
  const emptyBoxes = emptyRooms.map((room, index) => {
    const left = anchor.left + index * (EMPTY_ROOM_WIDTH + EMPTY_ROOM_GAP);
    return { room, box: { left, top: anchor.top, right: left + EMPTY_ROOM_WIDTH, bottom: anchor.top + EMPTY_ROOM_HEIGHT } };
  });
  const allRooms = [...roomBoxes, ...emptyBoxes];
  const boxes = [...(inside.length ? [boxOf(inside)] : []), ...allRooms.map((item) => item.box)];
  const houseFrame = boxes.length
    ? [
        frameNode(
          HOUSE_FRAME_ID,
          {
            left: Math.min(...boxes.map((box) => box.left)) - ROOM_PADDING,
            top: Math.min(...boxes.map((box) => box.top)) - ROOM_PADDING - ROOM_LABEL_SPACE,
            right: Math.max(...boxes.map((box) => box.right)) + ROOM_PADDING,
            bottom: Math.max(...boxes.map((box) => box.bottom)) + ROOM_PADDING,
          },
          { name: houseName, variant: 'house' },
          -2,
        ),
      ]
    : [];
  return [
    ...houseFrame,
    ...allRooms.map(({ room, box }) => frameNode(`${ROOM_PREFIX}${room.id}`, box, { name: room.name, variant: 'room', empty: emptyRooms.includes(room) }, -1)),
  ];
};

const Fit_On_Change = ({ fitKey }: { fitKey: number }) => {
  const { fitView } = useReactFlow();

  useEffect(() => {
    if (!fitKey) return;
    const timer = setTimeout(() => fitView({ ...FIT_OPTIONS, duration: 300 }), FIT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [fitKey, fitView]);

  return null;
};

const Structure_Canvas = ({ nodes, edges, rooms, houseName, fitKey, status, onChange }: Structure_Canvas_Props) => {
  const { t } = useTranslation('structure');
  const states = nodeFlowStates(nodes, edges, status);
  const flows = new Map<string, Node_Flow>([...states].map(([id, flow]) => [id, { flow, text: statusText(flow, status?.nodes[id], t) }]));
  const flowKey = [...flows].map(([id, item]) => `${id}=${item.text}`).join('|');
  const [flowNodes, setFlowNodes] = useState<Structure_Flow_Node[]>(() => toFlowNodes(nodes, [], flows));
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);

  useEffect(() => {
    setFlowNodes((current) => toFlowNodes(nodes, current, flows));
  }, [nodes, flowKey]);

  const kindOf = new Map(nodes.map((node) => [node.id, node.kind as string]));
  const xOf = new Map(nodes.map((node) => [node.id, node.x ?? 0]));
  const flowEdges: Edge[] = edges.map((edge) => {
    const flow = edgeFlowState(edge, states);
    const service = isServiceEdge(edge, kindOf);
    const sourceIsLeft = (xOf.get(edge.source) ?? 0) <= (xOf.get(edge.target) ?? 0);
    return {
      id: edge.id,
      type: EDGE_TYPE,
      pathOptions: EDGE_PATH,
      source: edge.source,
      sourceHandle: service ? (sourceIsLeft ? 'right-out' : 'left-out') : 'out',
      target: edge.target,
      targetHandle: service ? (sourceIsLeft ? 'left-in' : 'right-in') : 'in',
      label: edge.label,
      className: `kind-${edge.kind ?? 'lan'}${service ? ' service' : ''}${edge.manual ? ' manual' : ''}${flow ? ` flow-${flow}` : ''}`,
      selected: edge.id === selectedEdge,
      deletable: Boolean(edge.manual),
    };
  });

  const handleNodesChange = (changes: NodeChange[]) => {
    const itemChanges = changes.filter((change) => !('id' in change) || !String(change.id).startsWith(ROOM_PREFIX)) as NodeChange<Structure_Flow_Node>[];
    const manualIds = new Set(nodes.filter((node) => node.manual).map((node) => node.id));
    const allowed = itemChanges.filter((change) => change.type !== 'remove' || manualIds.has(change.id));
    setFlowNodes((current) => applyNodeChanges(allowed, current));
    const removed = allowed.flatMap((change) => (change.type === 'remove' ? [change.id] : []));
    const moved = allowed.flatMap((change) => (change.type === 'position' && change.position && !change.dragging ? [change] : []));
    if (!removed.length && !moved.length) return;
    const nextNodes = nodes
      .filter((node) => !removed.includes(node.id))
      .map((node) => {
        const move = moved.find((change) => change.id === node.id);
        return move?.position ? { ...node, x: Math.round(move.position.x), y: Math.round(move.position.y) } : node;
      });
    const nextEdges = edges.filter((edge) => !removed.includes(edge.source) && !removed.includes(edge.target));
    onChange(nextNodes, nextEdges);
  };

  const handleEdgesChange = (changes: EdgeChange[]) => {
    const manualIds = new Set(edges.filter((edge) => edge.manual).map((edge) => edge.id));
    const removed = changes.flatMap((change) => (change.type === 'remove' && manualIds.has(change.id) ? [change.id] : []));
    if (removed.length) onChange(nodes, edges.filter((edge) => !removed.includes(edge.id)));
  };

  const handleConnect = (connection: Connection) => {
    if (!connection.source || !connection.target || connection.source === connection.target) return;
    if (connection.source.startsWith(ROOM_PREFIX) || connection.target.startsWith(ROOM_PREFIX)) return;
    if (edges.some((edge) => edge.source === connection.source && edge.target === connection.target)) return;
    onChange(nodes, [...edges, { id: `manual-${connection.source}-${connection.target}`, source: connection.source, target: connection.target, kind: 'lan', manual: true }]);
  };

  return (
    <div className='Structure_Canvas'>
      <ReactFlow
        nodes={[...frameNodes(flowNodes, rooms, houseName), ...flowNodes]}
        edges={flowEdges}
        nodeTypes={NODE_TYPES}
        onNodesChange={handleNodesChange}
        onEdgesChange={handleEdgesChange}
        onConnect={handleConnect}
        onEdgeClick={(_, edge) => setSelectedEdge(edge.id)}
        onPaneClick={() => setSelectedEdge(null)}
        deleteKeyCode={['Backspace', 'Delete']}
        isValidConnection={(connection) => connection.source !== connection.target}
        fitView
        fitViewOptions={FIT_OPTIONS}
        minZoom={0.2}
        maxZoom={1.6}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color='var(--hud-line-strong)' />
        <Controls showInteractive={false} />
        <MiniMap
          pannable
          zoomable
          ariaLabel={t('canvas.minimap')}
          nodeBorderRadius={6}
          nodeColor={(node) => (node.type === 'room' ? 'transparent' : MINIMAP_COLORS[(node as Structure_Flow_Node).data.node.kind] ?? 'var(--hud-line-strong)')}
        />
        <Fit_On_Change fitKey={fitKey} />
      </ReactFlow>
    </div>
  );
};

export default Structure_Canvas;
