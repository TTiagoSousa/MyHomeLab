import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import type { Diagram_Node, Diagram_Node_Kind } from '../../../Hooks/Structure/useStructure';
import * as Icon from '../../../Imports/icons';
import type { Flow_State } from './structureStatus';

export interface Structure_Node_Data extends Record<string, unknown> {
  node: Diagram_Node;
  flow?: Flow_State;
  flowText?: string;
}

export interface Structure_Room_Data extends Record<string, unknown> {
  name: string;
  variant: 'house' | 'room';
  empty?: boolean;
}

export type Structure_Flow_Node = Node<Structure_Node_Data, 'item'>;
export type Structure_Room_Node = Node<Structure_Room_Data, 'room'>;

const KIND_ICONS: Record<Diagram_Node_Kind, ComponentType<{ color?: string }>> = {
  internet: Icon.World,
  router: Icon.TplinkRouter,
  extender: Icon.TplinkRouter,
  switch: Icon.Branch,
  server: Icon.Proxmox,
  guest: Icon.Server,
  app: Icon.Grid,
  database: Icon.Database,
  device: Icon.HomeLab,
  custom: Icon.Spark,
};

export const Structure_Node = ({ data, selected }: NodeProps<Structure_Flow_Node>) => {
  const { t } = useTranslation('structure');
  const { node, flow, flowText } = data;
  const kindLabel = t(`kinds.${node.kind}`);
  const KindIcon = KIND_ICONS[node.kind] ?? Icon.Spark;

  return (
    <div className={`Structure_Node kind-${node.kind}${selected ? ' selected' : ''}${node.manual ? ' manual' : ''}${flow ? ` flow-${flow}` : ''}`} title={flowText ? `${kindLabel} · ${flowText}` : kindLabel}>
      <Handle type='target' position={Position.Top} id='in' />
      {flow && <span className={`Structure_Node_flow flow-${flow}`} aria-label={flowText} role='img' />}
      <span className='Structure_Node_icon' aria-hidden='true'>
        <KindIcon />
      </span>
      <span className='Structure_Node_text'>
        <span className='Structure_Node_label'>{node.label}</span>
        <span className='Structure_Node_detail'>{node.detail || kindLabel}</span>
      </span>
      {node.manual && <span className='Structure_Node_manual'>{t('canvas.manual')}</span>}
      <Handle type='source' position={Position.Bottom} id='out' />
      <Handle type='source' position={Position.Right} id='right-out' className='Structure_Node_side' isConnectable={false} />
      <Handle type='target' position={Position.Right} id='right-in' className='Structure_Node_side' isConnectable={false} />
      <Handle type='source' position={Position.Left} id='left-out' className='Structure_Node_side' isConnectable={false} />
      <Handle type='target' position={Position.Left} id='left-in' className='Structure_Node_side' isConnectable={false} />
    </div>
  );
};

export const Structure_Room = ({ data }: NodeProps<Structure_Room_Node>) => {
  const { t } = useTranslation('structure');

  return (
    <div className={`Structure_Room ${data.variant}${data.empty ? ' empty' : ''}`}>
      <span className='Structure_Room_name'>{data.name}</span>
      {data.empty && <span className='Structure_Room_empty'>{t('canvas.emptyRoom')}</span>}
    </div>
  );
};
