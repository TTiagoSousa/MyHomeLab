import { useTranslation } from 'react-i18next';
import type { Activity, ActivitySession } from '../../../Hooks/Activities/activityTypes';
import Activities_Timer from './Activities_Timer';
import { dayLabel, formatMinutes, sessionRange } from './activitiesFormat';

interface Activities_Activity_Row_Props {
  activity: Activity;
  running: ActivitySession | null;
  today: string;
  onStart: () => void;
  onStop: (sessionId: string) => void;
  onRegister: () => void;
  onGoal: () => void;
  onEdit: () => void;
}

const Activities_Activity_Row = ({ activity, running, today, onStart, onStop, onRegister, onGoal, onEdit }: Activities_Activity_Row_Props) => {
  const { t } = useTranslation('activities');
  const last = activity.last && !activity.last.running ? activity.last : null;

  return (
    <div className={`Activities_Row${running ? ' running' : ''}${activity.archived ? ' archived' : ''}`}>
      <div className='Activities_Row_Main'>
        <strong>{activity.name}</strong>
        <span className='Activities_Row_Meta'>
          {activity.week.sessions
            ? t('list.week', { count: activity.week.sessions, time: formatMinutes(activity.week.minutes) })
            : t('list.weekNone')}
          {last && ` · ${t('list.last', { when: `${dayLabel(t, last.day, today)} ${sessionRange(last, activity.mode)}`, time: formatMinutes(last.minutes) })}`}
        </span>
      </div>

      <div className='Activities_Row_Actions'>
        {running ? (
          <button type='button' className='Activities_Stop' onClick={() => onStop(running.id)}>
            <i aria-hidden='true' /> <Activities_Timer startAt={running.startAt} />
            <span>{t('timer.stop')}</span>
          </button>
        ) : (
          <button type='button' className='Activities_Start' onClick={onStart} disabled={activity.archived}>
            {t('timer.start')}
          </button>
        )}
        <button type='button' className='Health_see_all' onClick={onRegister}>
          {t('list.register')}
        </button>
        <button type='button' className='Health_see_all' onClick={onGoal}>
          {t('list.goal')}
        </button>
        <button type='button' className='Health_see_all' onClick={onEdit}>
          {t('actions.edit')}
        </button>
      </div>
    </div>
  );
};

export default Activities_Activity_Row;
