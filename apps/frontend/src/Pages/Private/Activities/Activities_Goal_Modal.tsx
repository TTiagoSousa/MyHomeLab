import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import type { ActivityCategory, ActivityGoal, ActivityGoalPayload, GoalPeriod, GoalUnit } from '../../../Hooks/Activities/activityTypes';
import Activities_Modal_Frame from './Activities_Modal_Frame';
import { GOAL_PERIODS, GOAL_UNITS, WEEKDAYS } from './activitiesFormat';

interface Activities_Goal_Modal_Props {
  existing: ActivityGoal | null;
  categories: ActivityCategory[];
  activityId: string | null;
  saving: boolean;
  onSave: (payload: ActivityGoalPayload) => Promise<string | null>;
  onClose: () => void;
}

const Activities_Goal_Modal = ({ existing, categories, activityId, saving, onSave, onClose }: Activities_Goal_Modal_Props) => {
  const { t } = useTranslation('activities');
  const options = categories.flatMap((category) =>
    category.activities.map((activity) => ({ value: activity.id, label: `${category.name} › ${activity.name}` })),
  );
  const [activity, setActivity] = useState(existing?.activityId ?? activityId ?? options[0]?.value ?? '');
  const [period, setPeriod] = useState<GoalPeriod>(existing?.period ?? 'WEEK');
  const [unit, setUnit] = useState<GoalUnit>(existing?.unit ?? 'MINUTES');
  const [amount, setAmount] = useState(() => {
    if (!existing) return '';
    return String(existing.unit === 'MINUTES' && existing.target % 60 === 0 && existing.target >= 60 ? existing.target / 60 : existing.target);
  });
  const [inHours, setInHours] = useState(!existing || (existing.unit === 'MINUTES' && existing.target % 60 === 0 && existing.target >= 60));
  const [weekdays, setWeekdays] = useState<number[]>(existing?.weekdays ?? []);
  const [remind, setRemind] = useState(existing?.remind ?? true);
  const [error, setError] = useState('');

  const value = Number(amount.replace(',', '.'));
  const target = unit === 'MINUTES' && inHours ? Math.round(value * 60) : value;
  const canSave = Boolean(activity) && value > 0 && target >= 1;

  const toggleDay = (day: number) =>
    setWeekdays(weekdays.includes(day) ? weekdays.filter((item) => item !== day) : [...weekdays, day].sort());

  const handleSave = async () => {
    const failure = await onSave({ activityId: activity, period, unit, target, weekdays: period === 'DAY' ? weekdays : [], remind });
    if (failure) setError(failure);
    else onClose();
  };

  return (
    <Activities_Modal_Frame
      title={existing ? t('goal.editTitle') : t('goal.addTitle')}
      subtitle={t('goal.subtitle')}
      saving={saving}
      canSave={canSave}
      error={error}
      onSave={() => void handleSave()}
      onClose={onClose}
    >
      <div className='Activities_Modal_Field'>
        <label htmlFor='goal-activity'>{t('goal.activity')}</label>
        <Global_Dropdown id='goal-activity' value={activity} onChange={setActivity} options={options} searchable={options.length > 8} />
      </div>

      <div className='Activities_Modal_Field'>
        <span className='Activities_Modal_Label'>{t('goal.mustDo')}</span>
        <div className='Activities_Goal_Sentence'>
          <Global_Input
            id='goal-amount'
            type='number'
            min='0'
            value={amount}
            ariaLabel={t('goal.amount')}
            onChange={(event) => setAmount(event.target.value)}
          />
          <Global_Dropdown
            id='goal-unit'
            value={unit === 'MINUTES' ? (inHours ? 'HOURS' : 'MINUTES') : 'TIMES'}
            onChange={(next) => {
              setUnit(next === 'TIMES' ? 'TIMES' : 'MINUTES');
              setInHours(next === 'HOURS');
            }}
            options={[
              { value: 'HOURS', label: t('goal.units.HOURS') },
              ...GOAL_UNITS.map((option) => ({ value: option, label: t(`goal.units.${option}`) })),
            ]}
          />
          <span>{t('goal.per')}</span>
          <Global_Dropdown
            id='goal-period'
            value={period}
            onChange={(next) => setPeriod(next as GoalPeriod)}
            options={GOAL_PERIODS.map((option) => ({ value: option, label: t(`goal.periods.${option}`) }))}
          />
        </div>
      </div>

      {period === 'DAY' && (
        <div className='Activities_Modal_Field'>
          <span className='Activities_Modal_Label'>{t('goal.weekdays')}</span>
          <div className='Activities_Weekdays' role='group' aria-label={t('goal.weekdays')}>
            {WEEKDAYS.map((day) => (
              <button
                key={day}
                type='button'
                aria-pressed={weekdays.includes(day)}
                className={weekdays.includes(day) ? 'active' : ''}
                onClick={() => toggleDay(day)}
              >
                {t(`weekdays.${day}`)}
              </button>
            ))}
          </div>
          <small className='Activities_Modal_Hint'>{t('goal.weekdaysHint')}</small>
        </div>
      )}

      <label className='Activities_Modal_Check'>
        <input type='checkbox' checked={remind} onChange={(event) => setRemind(event.target.checked)} />
        {t(`goal.remind.${period}`)}
      </label>
    </Activities_Modal_Frame>
  );
};

export default Activities_Goal_Modal;
