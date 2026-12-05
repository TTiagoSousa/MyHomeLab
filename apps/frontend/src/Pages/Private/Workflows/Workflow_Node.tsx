import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { WorkflowNode, WorkflowStepStatus } from '../../../Hooks/Workflows/workflowTypes';
import * as Icon from '../../../Imports/icons';
import { ERROR_PORT, isWriteNode, nodeKind, nodePorts, portLabel } from './nodeCatalog';
import Node_Icon from './Node_Icon';

export interface Agent_Attachments {
  docs: string[];
  tools: number | null;
  totalTools: number;
  model: string;
}

export interface Workflow_Node_Data extends Record<string, unknown> {
  node: WorkflowNode;
  subtitle: string;
  status?: WorkflowStepStatus | 'PENDING' | 'PARENT';
  readOnly: boolean;
  agentColor?: number;
  agentName?: string;
  attachments?: Agent_Attachments;
  problems: string[];
}

export type Workflow_Flow_Node = Node<Workflow_Node_Data, 'step'>;

const Workflow_Node = ({ data, selected }: NodeProps<Workflow_Flow_Node>) => {
  const { t } = useTranslation('workflows');
  const { node, subtitle, status, readOnly, agentColor, agentName, attachments, problems } = data;
  const ports = nodePorts(node);
  const kind = nodeKind(node.type);
  const writes = isWriteNode(node);

  return (
    <div
      className={`Workflow_Node kind-${kind}${selected ? ' selected' : ''}${status ? ` status-${status.toLowerCase()}` : ''}${problems.length ? ' has-problems' : ''}${ports.length > 2 ? ' many-ports' : ''}`}
      style={ports.length > 2 ? ({ '--ports': ports.length } as CSSProperties) : undefined}
    >
      {node.type !== 'trigger' && <Handle type='target' position={Position.Left} id='in' isConnectable={!readOnly} />}
      <Node_Icon node={node} agentColor={agentColor} agentName={agentName} />
      <span className='Workflow_Node_text'>
        <span className='Workflow_Node_name'>{node.name}</span>
        {subtitle && <span className='Workflow_Node_sub'>{subtitle}</span>}
      </span>
      {(writes || problems.length > 0) && (
        <span className='Workflow_Node_badges'>
          {writes && (
            <span className='Workflow_Node_badge writes' role='img' aria-label={t('badges.writes')} title={t('badges.writes')}>
              <Icon.Pencil />
            </span>
          )}
          {problems.length > 0 && (
            <span className='Workflow_Node_badge problems' role='img' aria-label={t('badges.problems')} title={`${t('badges.problems')}:\n${problems.join('\n')}`}>
              !
            </span>
          )}
        </span>
      )}
      {status && status !== 'PENDING' && <span className='Workflow_Node_status' role='img' aria-label={t(`stepStatus.${status}`)} />}
      {ports.map((port, index) => (
        <Handle
          key={port}
          type='source'
          position={Position.Right}
          id={port}
          style={{ top: `${((index + 1) / (ports.length + 1)) * 100}%` }}
          isConnectable={!readOnly}
          className={`port-${port}`}
        >
          {port !== 'out' && <span className='Workflow_Node_port'>{portLabel(node, port, t)}</span>}
        </Handle>
      ))}
      {node.type !== 'trigger' && (
        <Handle type='source' position={Position.Bottom} id={ERROR_PORT} isConnectable={!readOnly} className='port-erro' title={t('ports.erro')} style={attachments ? { left: '94%' } : undefined} />
      )}
      {attachments && (
        <span className='Workflow_Node_attachments'>
          <span className='Workflow_Node_attachment' title={attachments.docs.join(', ')}>
            <em>{t('attachments.docs')}</em>
            <b>{attachments.docs.length ? attachments.docs.join(', ') : t('attachments.noDocs')}</b>
          </span>
          <span className='Workflow_Node_attachment'>
            <em>{t('attachments.tools')}</em>
            <b>{attachments.tools === null ? t('attachments.allTools', { count: attachments.totalTools }) : t('attachments.someTools', { count: attachments.tools })}</b>
          </span>
          <span className='Workflow_Node_attachment'>
            <em>{t('attachments.model')}</em>
            <b>{t(`panel.agent.models.${attachments.model || 'agent'}`)}</b>
          </span>
        </span>
      )}
    </div>
  );
};

export default Workflow_Node;
