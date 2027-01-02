import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { GoalKey, HealthToday } from '../../../../Hooks/Health/todayTypes';
import { formatDuration } from '../Shared/healthFormat';

interface Health_Today_Goals_Props {
  today: HealthToday;
}

const ORDER: GoalKey[] = ['waterMl', 'steps', 'sleepMin', 'exerciseMinWeek', 'intensityMinWeek', 'workoutsWeek', 'kcal', 'proteinG', 'weightKg'];

const format = (key: GoalKey, value: number | null) => {
  if (value == null) return '—';
  if (key === 'sleepMin') return formatDuration(value);
  if (key === 'weightKg') return `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })} kg`;
  return value.toLocaleString();
};

const Health_Today_Goals = ({ today }: Health_Today_Goals_Props) => {
  const { t } = useTranslation('health');
  const navigate = useNavigate();
  const rows = ORDER.filter((key) => today.goals[key].goal != null);

  return (
    <section className='Health_Today_Card'>
      <div className='Health_Today_Card_Head'>
        <span className='Health_Today_Label'>{t('today.goals.title')}</span>
        <button type='button' className='Health_Today_Link' onClick={() => navigate('/MyHomeLab/Health/Settings')}>
          {t('today.goals.edit')}
        </button>
      </div>
      <ul className='Health_Today_Goals'>
        {rows.map((key) => {
          const { goal, value } = today.goals[key];
          const share = key === 'weightKg' ? null : goal ? Math.min(100, Math.round(((value ?? 0) / goal) * 100)) : 0;
          return (
            <li key={key}>
              <div className='Health_Today_Goal_Head'>
                <span>{t(`today.goals.${key}`)}</span>
                <span>
                  {key === 'weightKg'
                    ? t('today.goals.weightValue', { value: format(key, value), goal: format(key, goal) })
                    : `${format(key, value)} / ${format(key, goal)}`}
                </span>
              </div>
              {share != null && (
                <div className='Health_Today_Bar' role='progressbar' aria-valuenow={share} aria-valuemin={0} aria-valuemax={100} aria-label={t(`today.goals.${key}`)}>
                  <span style={{ width: `${share}%` }} className={share >= 100 ? 'done' : ''} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {rows.length <= 1 && <p className='Health_Today_Hint'>{t('today.goals.hint')}</p>}
      {(today.streaks.water > 1 || today.streaks.mood > 1) && (
        <p className='Health_Today_Streaks'>
          {[
            today.streaks.water > 1 ? t('today.streaks.water', { count: today.streaks.water }) : null,
            today.streaks.mood > 1 ? t('today.streaks.mood', { count: today.streaks.mood }) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
    </section>
  );
};

export default Health_Today_Goals;
