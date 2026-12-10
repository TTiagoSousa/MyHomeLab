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
import { NODE_HEIGHT, NODE_WIDTH } from './structureLayout';

const NODE_TYPES = { item: Structure_Node, room: Structure_Room };
const FIT_OPTIONS = { padding: 0.2, maxZoom: 1 };
const FIT_DELAY_MS = 30;
const ROOM_PADDING = 28;
const ROOM_LABEL_SPACE = 22;
const ROOM_PREFIX = 'room:';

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
  fitKey: number;
  onChange: (nodes: Diagram_Node[], edges: Diagram_Edge[]) => void;
}

const toFlowNodes = (nodes: Diagram_Node[], current: Structure_Flow_Node[]): Structure_Flow_Node[] =>
  nodes.map((node) => {
    const previous = current.find((item) => item.id === node.id);
    return {
      ...previous,
      id: node.id,
      type: 'item',
      position: previous?.dragging ? previous.position : { x: node.x ?? 0, y: node.y ?? 0 },
      deletable: Boolean(node.manual),
      data: { node },
    };
  });

const roomNodes = (flowNodes: Structure_Flow_Node[], rooms: House_Room[]): Structure_Room_Node[] =>
  rooms.flatMap((room) => {
    const members = flowNodes.filter((item) => item.data.node.roomId === room.id);
    if (!members.length) return [];
    const left = Math.min(...members.map((item) => item.position.x)) - ROOM_PADDING;
    const top = Math.min(...members.map((item) => item.position.y)) - ROOM_PADDING - ROOM_LABEL_SPACE;
    const right = Math.max(...members.map((item) => item.position.x + (item.measured?.width ?? NODE_WIDTH))) + ROOM_PADDING;
    const bottom = Math.max(...members.map((item) => item.position.y + (item.measured?.height ?? NODE_HEIGHT))) + ROOM_PADDING;
    return [
      {
        id: `${ROOM_PREFIX}${room.id}`,
        type: 'room',
        position: { x: left, y: top },
        data: { name: room.name },
        draggable: false,
        selectable: false,
        deletable: false,
        connectable: false,
        focusable: false,
        zIndex: -1,
        style: { width: right - left, height: bottom - top },
      },
    ];
  });

const Fit_On_Change = ({ fitKey }: { fitKey: number }) => {
  const { fitView } = useReactFlow();

  useEffect(() => {
    if (!fitKey) return;
    const timer = setTimeout(() => fitView({ ...FIT_OPTIONS, duration: 300 }), FIT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [fitKey, fitView]);

  return null;
};

const Structure_Canvas = ({ nodes, edges, rooms, fitKey, onChange }: Structure_Canvas_Props) => {
  const { t } = useTranslation('structure');
  const [flowNodes, setFlowNodes] = useState<Structure_Flow_Node[]>(() => toFlowNodes(nodes, []));
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);

  useEffect(() => {
    setFlowNodes((current) => toFlowNodes(nodes, current));
  }, [nodes]);

  const flowEdges: Edge[] = edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    sourceHandle: 'out',
    target: edge.target,
    targetHandle: 'in',
    label: edge.label,
    className: `kind-${edge.kind ?? 'lan'}${edge.manual ? ' manual' : ''}`,
    selected: edge.id === selectedEdge,
    deletable: Boolean(edge.manual),
  }));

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
        nodes={[...roomNodes(flowNodes, rooms), ...flowNodes]}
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
