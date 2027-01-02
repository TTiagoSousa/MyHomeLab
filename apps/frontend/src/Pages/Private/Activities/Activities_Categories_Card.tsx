import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Activity, ActivityCategory, ActivitySession } from '../../../Hooks/Activities/activityTypes';
import Activities_Activity_Row from './Activities_Activity_Row';
import { formatMinutes } from './activitiesFormat';

interface Activities_Categories_Card_Props {
  categories: ActivityCategory[];
  running: ActivitySession[];
  today: string;
  onAddCategory: () => void;
  onEditCategory: (category: ActivityCategory) => void;
  onRemoveCategory: (id: string) => void;
  onAddActivity: (categoryId: string) => void;
  onEditActivity: (activity: Activity) => void;
  onStart: (activityId: string) => void;
  onStop: (sessionId: string) => void;
  onRegister: (activityId: string) => void;
  onGoal: (activityId: string) => void;
}

const Activities_Categories_Card = ({
  categories,
  running,
  today,
  onAddCategory,
  onEditCategory,
  onRemoveCategory,
  onAddActivity,
  onEditActivity,
  onStart,
  onStop,
  onRegister,
  onGoal,
}: Activities_Categories_Card_Props) => {
  const { t } = useTranslation('activities');
  const [closed, setClosed] = useState<string[]>([]);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const toggle = (id: string) => setClosed(closed.includes(id) ? closed.filter((item) => item !== id) : [...closed, id]);
  const handleRemove = (id: string) => {
    if (confirmId !== id) return setConfirmId(id);
    setConfirmId(null);
    onRemoveCategory(id);
  };

  return (
    <section className='Health_card'>
      <div className='Health_card_head'>
        <div>
          <span className='Health_card_title'>{t('list.title')}</span>
          <p className='Health_card_description'>{t('list.description')}</p>
        </div>
        <button type='button' className='Health_see_all' onClick={onAddCategory}>
          {t('list.addCategory')}
        </button>
      </div>

      {categories.length === 0 && (
        <div className='Activities_Empty'>
          <p>{t('list.empty')}</p>
          <button type='button' className='Activities_Start' onClick={onAddCategory}>
            {t('list.addCategory')}
          </button>
        </div>
      )}

      {categories.map((category) => {
        const open = !closed.includes(category.id);
        const sessions = category.activities.reduce((sum, activity) => sum + activity.week.sessions, 0);
        const minutes = category.activities.reduce((sum, activity) => sum + activity.week.minutes, 0);
        return (
          <div key={category.id} className='Activities_Category' style={{ ['--category' as string]: category.color ?? 'var(--accent)' }}>
            <div className='Activities_Category_Head'>
              <button type='button' className='Activities_Category_Toggle' aria-expanded={open} onClick={() => toggle(category.id)}>
                <span aria-hidden='true'>{open ? '▾' : '▸'}</span>
                <strong>{category.name}</strong>
                <small>{sessions ? t('list.week', { count: sessions, time: formatMinutes(minutes) }) : t('list.weekNone')}</small>
              </button>
              <div className='Activities_Row_Actions'>
                <button type='button' className='Health_see_all' onClick={() => onAddActivity(category.id)}>
                  {t('list.addActivity')}
                </button>
                <button type='button' className='Health_see_all' onClick={() => onEditCategory(category)}>
                  {t('actions.edit')}
                </button>
                <button
                  type='button'
                  className={`Health_see_all danger${confirmId === category.id ? ' confirm' : ''}`}
                  title={t('list.removeCategoryHint')}
                  onClick={() => handleRemove(category.id)}
                >
                  {confirmId === category.id ? t('actions.confirmRemove') : t('actions.remove')}
                </button>
              </div>
            </div>

            {open && (
              <div className='Activities_Category_Rows'>
                {category.activities.length === 0 && <p className='Activities_Empty'>{t('list.noActivities')}</p>}
                {category.activities.map((activity) => (
                  <Activities_Activity_Row
                    key={activity.id}
                    activity={activity}
                    running={running.find((session) => session.activityId === activity.id) ?? null}
                    today={today}
                    onStart={() => onStart(activity.id)}
                    onStop={onStop}
                    onRegister={() => onRegister(activity.id)}
                    onGoal={() => onGoal(activity.id)}
                    onEdit={() => onEditActivity(activity)}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
};

export default Activities_Categories_Card;
