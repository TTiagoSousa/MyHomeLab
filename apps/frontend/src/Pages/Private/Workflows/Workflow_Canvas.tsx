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
import type { WorkflowEdge, WorkflowNode, WorkflowStepStatus } from '../../../Hooks/Workflows/workflowTypes';
import Workflow_Node, { type Agent_Attachments, type Workflow_Flow_Node } from './Workflow_Node';
import { nodeKind, portLabel } from './nodeCatalog';
import './Workflow_Canvas.scss';

const NODE_TYPES = { step: Workflow_Node };
const FIT_OPTIONS = { padding: 0.25, maxZoom: 1 };
const FIT_DELAY_MS = 30;

const MINIMAP_COLORS: Record<string, string> = {
  trigger: 'var(--accent)',
  app: 'var(--agent-hue-4)',
  ai: 'var(--agent-hue-3)',
  agent: 'var(--text-soft)',
  flow: 'var(--agent-hue-1)',
  homelab: 'var(--agent-hue-2)',
};

export type Edge_State = 'done' | 'live' | 'skip';

interface Workflow_Canvas_Props {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  readOnly?: boolean;
  deleteEnabled?: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  subtitle: (node: WorkflowNode) => string;
  onChange?: (nodes: WorkflowNode[], edges: WorkflowEdge[]) => void;
  statuses?: Record<string, WorkflowStepStatus | 'PENDING' | 'PARENT'>;
  edgeStates?: Record<string, Edge_State>;
  agentOf?: (node: WorkflowNode) => { color?: number; name?: string; attachments?: Agent_Attachments };
  problemsOf?: (node: WorkflowNode) => string[];
  fitKey?: number;
  showMiniMap?: boolean;
}

const toFlowNodes = (
  nodes: WorkflowNode[],
  props: Pick<Workflow_Canvas_Props, 'selectedId' | 'subtitle' | 'statuses' | 'readOnly' | 'agentOf' | 'problemsOf'>,
  current: Workflow_Flow_Node[],
): Workflow_Flow_Node[] =>
  nodes.map((node) => {
    const previous = current.find((item) => item.id === node.id);
    return {
      ...previous,
      id: node.id,
      type: 'step',
      position: previous?.dragging ? previous.position : { x: node.x, y: node.y },
      selected: node.id === props.selectedId,
      deletable: !props.readOnly && node.type !== 'trigger',
      draggable: !props.readOnly,
      data: {
        node,
        subtitle: props.subtitle(node),
        status: props.statuses?.[node.id],
        readOnly: Boolean(props.readOnly),
        agentColor: props.agentOf?.(node).color,
        agentName: props.agentOf?.(node).name,
        attachments: props.agentOf?.(node).attachments,
        problems: props.problemsOf?.(node) ?? [],
      },
    };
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

const Workflow_Canvas = ({
  nodes,
  edges,
  readOnly,
  deleteEnabled = true,
  selectedId,
  onSelect,
  subtitle,
  onChange,
  statuses,
  edgeStates,
  agentOf,
  problemsOf,
  fitKey = 0,
  showMiniMap,
}: Workflow_Canvas_Props) => {
  const { t } = useTranslation('workflows');
  const [flowNodes, setFlowNodes] = useState<Workflow_Flow_Node[]>(() => toFlowNodes(nodes, { selectedId, subtitle, statuses, readOnly, agentOf, problemsOf }, []));
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);

  useEffect(() => {
    setFlowNodes((current) => toFlowNodes(nodes, { selectedId, subtitle, statuses, readOnly, agentOf, problemsOf }, current));
  }, [nodes, selectedId, statuses, readOnly, subtitle, agentOf, problemsOf]);

  const flowEdges: Edge[] = edges.map((edge) => ({
    id: edge.id,
    source: edge.from,
    sourceHandle: edge.port,
    target: edge.to,
    targetHandle: 'in',
    label: edge.port !== 'out' ? portLabel(nodes.find((node) => node.id === edge.from) ?? { type: 'if', config: {} }, edge.port, t) : undefined,
    className: [`port-${edge.port}`, edgeStates?.[edge.id] ?? ''].join(' ').trim(),
    selected: edge.id === selectedEdge,
    deletable: !readOnly,
    animated: edgeStates?.[edge.id] === 'live',
  }));

  const handleNodesChange = (changes: NodeChange<Workflow_Flow_Node>[]) => {
    const trigger = nodes.find((node) => node.type === 'trigger')?.id;
    const allowed = changes.filter((change) => !(change.type === 'remove' && change.id === trigger));
    setFlowNodes((current) => applyNodeChanges(allowed, current));
    if (!onChange) return;
    const removed = allowed.flatMap((change) => (change.type === 'remove' ? [change.id] : []));
    const moved = allowed.flatMap((change) => (change.type === 'position' && change.position && !change.dragging ? [change] : []));
    if (!removed.length && !moved.length) return;
    const nextNodes = nodes
      .filter((node) => !removed.includes(node.id))
      .map((node) => {
        const move = moved.find((change) => change.id === node.id);
        return move?.position ? { ...node, x: Math.round(move.position.x), y: Math.round(move.position.y) } : node;
      });
    const nextEdges = edges.filter((edge) => !removed.includes(edge.from) && !removed.includes(edge.to));
    if (removed.includes(selectedId ?? '')) onSelect(null);
    onChange(nextNodes, nextEdges);
  };

  const handleEdgesChange = (changes: EdgeChange[]) => {
    const removed = changes.flatMap((change) => (change.type === 'remove' ? [change.id] : []));
    if (removed.length && onChange) onChange(nodes, edges.filter((edge) => !removed.includes(edge.id)));
  };

  const handleConnect = (connection: Connection) => {
    if (!onChange || !connection.source || !connection.target || connection.source === connection.target) return;
    const target = nodes.find((node) => node.id === connection.target);
    if (!target || target.type === 'trigger') return;
    const port = connection.sourceHandle ?? 'out';
    if (edges.some((edge) => edge.from === connection.source && edge.port === port && edge.to === connection.target)) return;
    onChange(nodes, [...edges, { id: `${connection.source}-${port}-${connection.target}`, from: connection.source, port, to: connection.target }]);
  };

  return (
    <div className={`Workflow_Canvas${readOnly ? ' readonly' : ''}`}>
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={NODE_TYPES}
        onNodesChange={handleNodesChange}
        onEdgesChange={handleEdgesChange}
        onConnect={handleConnect}
        onNodeClick={(_, node) => {
          setSelectedEdge(null);
          onSelect(node.id);
        }}
        onEdgeClick={(_, edge) => setSelectedEdge(readOnly ? null : edge.id)}
        onPaneClick={() => {
          setSelectedEdge(null);
          onSelect(null);
        }}
        nodesConnectable={!readOnly}
        deleteKeyCode={readOnly || !deleteEnabled ? null : ['Backspace', 'Delete']}
        isValidConnection={(connection) => connection.source !== connection.target && nodeKind(nodes.find((node) => node.id === connection.target)?.type ?? 'trigger') !== 'trigger'}
        fitView
        fitViewOptions={FIT_OPTIONS}
        minZoom={0.3}
        maxZoom={1.6}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color='var(--hud-line-strong)' />
        <Controls showInteractive={false} />
        {showMiniMap && (
          <MiniMap
            pannable
            zoomable
            ariaLabel={t('toolbar.minimap')}
            nodeBorderRadius={6}
            nodeColor={(node) => MINIMAP_COLORS[nodeKind((node as Workflow_Flow_Node).data.node.type)] ?? 'var(--hud-line-strong)'}
          />
        )}
        <Fit_On_Change fitKey={fitKey} />
      </ReactFlow>
    </div>
  );
};

export default Workflow_Canvas;
