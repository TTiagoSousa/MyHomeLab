import { useTranslation } from 'react-i18next';
import type { BoardTimerItem } from '../../../Hooks/Board/boardTypes';
import { formatDateTime } from '../../../Components/Schedule_Card/scheduleFormat';
import './Schedules_Table.scss';

interface Schedules_Timers_Props {
  timers: BoardTimerItem[];
  agentName: (key: string) => string;
  onOpen: (timer: BoardTimerItem) => void;
}

const Schedules_Timers = ({ timers, agentName, onOpen }: Schedules_Timers_Props) => {
  const { t } = useTranslation('schedules');
  const who = (timer: BoardTimerItem) => {
    if (timer.source === 'column' || timer.by === 'coluna') return t('timers.byColumn');
    if (timer.by === 'user') return t('timers.byYou');
    return timer.by ? agentName(timer.by) : '—';
  };

  return (
    <div className='Schedules_Table_Scroll'>
      <table className='Schedules_Table'>
        <thead>
          <tr>
            <th>{t('timers.task')}</th>
            <th>{t('timers.move')}</th>
            <th>{t('timers.when')}</th>
            <th>{t('timers.by')}</th>
          </tr>
        </thead>
        <tbody>
          {timers.map((timer) => (
            <tr
              key={timer.taskId}
              tabIndex={0}
              onClick={() => onOpen(timer)}
              onKeyDown={(e) => e.target === e.currentTarget && e.key === 'Enter' && onOpen(timer)}
            >
              <td className='Schedules_Table_Name'>
                <span className='Schedules_Table_Title' title={timer.title}>
                  {timer.title}
                </span>
                <span className='Schedules_Table_Meta'>
                  <span className='link'>{timer.key}</span>
                  <span>{timer.projectName}</span>
                </span>
              </td>
              <td>{t('timers.fromTo', { from: timer.from, to: timer.to })}</td>
              <td>{formatDateTime(timer.at)}</td>
              <td>{who(timer)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default Schedules_Timers;
