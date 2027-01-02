import { useTranslation } from 'react-i18next';
import type { Activity, ActivitySession } from '../../../Hooks/Activities/activityTypes';
import { dayLabel, formatMinutes, sessionRange } from './activitiesFormat';

interface Activities_Recent_Card_Props {
  sessions: ActivitySession[];
  activities: Map<string, Activity & { categoryName: string }>;
  today: string;
  onOpen: (session: ActivitySession) => void;
}

const Activities_Recent_Card = ({ sessions, activities, today, onOpen }: Activities_Recent_Card_Props) => {
  const { t } = useTranslation('activities');
  const done = sessions.filter((session) => !session.running);
  if (!done.length) return null;

  return (
    <section className='Health_card'>
      <div className='Health_card_head'>
        <div>
          <span className='Health_card_title'>{t('recent.title')}</span>
          <p className='Health_card_description'>{t('recent.description')}</p>
        </div>
      </div>

      <div className='Activities_Recent'>
        {done.map((session) => {
          const activity = activities.get(session.activityId);
          return (
            <button key={session.id} type='button' className='Activities_Recent_Row' onClick={() => onOpen(session)}>
              <span className='Activities_Recent_When'>
                {dayLabel(t, session.day, today)} {sessionRange(session, activity?.mode ?? 'RANGE')}
              </span>
              <span className='Activities_Recent_Name'>
                <strong>{activity?.name ?? '—'}</strong>
                {activity && <small>{activity.categoryName}</small>}
              </span>
              <span className='Activities_Recent_Time'>{formatMinutes(session.minutes)}</span>
              <span className='Activities_Recent_Heart'>
                {session.heart ? t('recent.heart', { avg: session.heart.avg, max: session.heart.max }) : t('recent.noHeart')}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};

export default Activities_Recent_Card;
