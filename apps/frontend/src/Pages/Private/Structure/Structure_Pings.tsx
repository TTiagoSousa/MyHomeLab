import { useTranslation } from 'react-i18next';
import type { Diagram_Node } from '../../../Hooks/Structure/useStructure';
import type { Target_Status } from '../../../Hooks/Structure/useStructureStatus';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import { formatRelativeTime } from '../Apps/relativeTime';

interface Structure_Pings_Props {
  targets: Target_Status[];
  nodes: Diagram_Node[];
  disabled: boolean;
  onLink: (target: Target_Status, boxId: string) => void;
  onUnlink: (boxId: string) => void;
  onCreateBox: (target: Target_Status) => void;
}

const targetId = (target: Target_Status) => `${target.workflowId}|${target.nodeId}|${target.key}`;

const Structure_Pings = ({ targets, nodes, disabled, onLink, onUnlink, onCreateBox }: Structure_Pings_Props) => {
  const { t } = useTranslation('structure');
  const labels = new Map(nodes.map((node) => [node.id, node.label]));
  const boxOptions = [...nodes].sort((a, b) => a.label.localeCompare(b.label)).map((node) => ({ value: node.id, label: `${node.label} · ${t(`kinds.${node.kind}`)}` }));
  const ordered = [...targets].sort((a, b) => Number(Boolean(a.boxId)) - Number(Boolean(b.boxId)));

  if (!targets.length) {
    return <p className='Structure_pings_empty'>{t('pings.empty')}</p>;
  }

  return (
    <ul className='Structure_pings'>
      {ordered.map((target) => {
        const meta = [target.workflowName, target.state === 'up' && target.latencyMs !== null ? t('flow.ms', { ms: target.latencyMs }) : null, target.state === 'down' ? target.error : null, formatRelativeTime(target.checkedAt, t)].filter(Boolean).join(' · ');
        return (
          <li key={targetId(target)} className={target.boxId ? '' : 'unlinked'}>
            <span className={`Structure_pings_dot flow-${target.state}`} role='img' aria-label={t(`flow.${target.state}`)} />
            <span className='Structure_pings_text'>
              <span className='Structure_pings_name'>{target.name}</span>
              <span className='Structure_pings_meta'>{meta}</span>
            </span>
            {target.boxId ? (
              <span className='Structure_pings_box'>
                {t('pings.shownIn', { box: labels.get(target.boxId) ?? target.boxId })}
                <span className='Structure_pings_via'>{t(`pings.${target.via ?? 'auto'}`)}</span>
                {target.via === 'manual' && (
                  <button type='button' className='Structure_ghost' disabled={disabled} onClick={() => onUnlink(target.boxId as string)}>
                    {t('pings.unlink')}
                  </button>
                )}
              </span>
            ) : (
              <span className='Structure_pings_actions'>
                <Global_Dropdown value='' options={boxOptions} placeholder={t('pings.link')} disabled={disabled} onChange={(boxId) => boxId && onLink(target, boxId)} />
                <button type='button' className='Structure_ghost' disabled={disabled} onClick={() => onCreateBox(target)}>
                  {t('pings.createBox')}
                </button>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export default Structure_Pings;
