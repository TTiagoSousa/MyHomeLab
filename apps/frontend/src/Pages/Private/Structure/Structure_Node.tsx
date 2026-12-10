import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import type { Diagram_Node, Diagram_Node_Kind } from '../../../Hooks/Structure/useStructure';
import * as Icon from '../../../Imports/icons';

export interface Structure_Node_Data extends Record<string, unknown> {
  node: Diagram_Node;
}

export interface Structure_Room_Data extends Record<string, unknown> {
  name: string;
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
  device: Icon.HomeLab,
  custom: Icon.Spark,
};

export const Structure_Node = ({ data, selected }: NodeProps<Structure_Flow_Node>) => {
  const { t } = useTranslation('structure');
  const { node } = data;
  const KindIcon = KIND_ICONS[node.kind] ?? Icon.Spark;

  return (
    <div className={`Structure_Node kind-${node.kind}${selected ? ' selected' : ''}${node.manual ? ' manual' : ''}`} title={t(`kinds.${node.kind}`)}>
      <Handle type='target' position={Position.Top} id='in' />
      <span className='Structure_Node_icon' aria-hidden='true'>
        <KindIcon />
      </span>
      <span className='Structure_Node_text'>
        <span className='Structure_Node_label'>{node.label}</span>
        <span className='Structure_Node_detail'>{node.detail || t(`kinds.${node.kind}`)}</span>
      </span>
      {node.manual && <span className='Structure_Node_manual'>{t('canvas.manual')}</span>}
      <Handle type='source' position={Position.Bottom} id='out' />
    </div>
  );
};

export const Structure_Room = ({ data }: NodeProps<Structure_Room_Node>) => (
  <div className='Structure_Room'>
    <span className='Structure_Room_name'>{data.name}</span>
  </div>
);
