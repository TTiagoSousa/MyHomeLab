import { useTranslation } from 'react-i18next';
import type { ActivityGoal } from '../../../Hooks/Activities/activityTypes';
import { formatDay } from '../Health/Shared/healthFormat';
import { daysLeft, goalAmount } from './activitiesFormat';

interface Activities_Goal_Row_Props {
  goal: ActivityGoal;
  today: string;
  confirming: boolean;
  onEdit: () => void;
  onRemove: () => void;
}

const Activities_Goal_Row = ({ goal, today, confirming, onEdit, onRemove }: Activities_Goal_Row_Props) => {
  const { t } = useTranslation('activities');
  const { current } = goal;
  const percent = Math.min(100, (current.value / goal.target) * 100);
  const left = daysLeft(current.end, today);

  const status = !current.required
    ? t('goals.notToday')
    : current.met
      ? t('goals.met')
      : goal.period === 'DAY'
        ? t('goals.missingToday', { value: goalAmount(t, goal.unit, goal.remaining) })
        : t('goals.missing', { value: goalAmount(t, goal.unit, goal.remaining), count: left });

  const cellTitle = (index: number) => {
    const item = goal.history[index];
    const when = goal.period === 'DAY' ? formatDay(item.start) : t(`goals.periodOf.${goal.period}`, { day: formatDay(item.start, false) });
    if (!item.required) return `${when} · ${t('goals.notCounted')}`;
    return `${when} · ${goalAmount(t, goal.unit, item.value)} / ${goalAmount(t, goal.unit, goal.target)}`;
  };

  return (
    <div className={`Activities_Goal${current.met ? ' met' : ''}`}>
      <div className='Activities_Goal_Head'>
        <strong>{goal.activityName}</strong>
        <span className='Activities_Goal_Target'>
          {t(`goals.every.${goal.period}`, { value: goalAmount(t, goal.unit, goal.target) })}
        </span>
        <div className='Activities_Goal_Actions'>
          <button type='button' className='Health_see_all' onClick={onEdit}>
            {t('actions.edit')}
          </button>
          <button type='button' className={`Health_see_all danger${confirming ? ' confirm' : ''}`} onClick={onRemove}>
            {confirming ? t('actions.confirmRemove') : t('actions.remove')}
          </button>
        </div>
      </div>

      <div className='Activities_Goal_Progress'>
        <div className='Activities_Goal_Track'>
          <span style={{ width: `${percent}%` }} />
        </div>
        <span className='Activities_Goal_Value'>
          {goalAmount(t, goal.unit, current.value)} / {goalAmount(t, goal.unit, goal.target)}
        </span>
      </div>
      <span className={`Activities_Goal_Status${current.met ? ' ok' : current.required ? ' due' : ''}`}>{status}</span>

      <div className='Activities_Goal_History' aria-label={t('goals.history')}>
        {goal.history.map((item, index) => (
          <span
            key={item.start}
            title={cellTitle(index)}
            className={`Activities_Goal_Cell${item.current ? ' current' : ''}${!item.required ? ' off' : item.met ? ' ok' : item.current ? '' : ' miss'}`}
          />
        ))}
        <span className='Activities_Goal_Summary'>
          {goal.rate != null ? t('goals.rate', { value: goal.rate }) : t('goals.noHistory')}
          {goal.streak > 0 && ` · ${t(`goals.streak.${goal.period}`, { count: goal.streak })}`}
        </span>
      </div>
    </div>
  );
};

export default Activities_Goal_Row;
