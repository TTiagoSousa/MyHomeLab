import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ActivityGoal } from '../../../Hooks/Activities/activityTypes';
import Activities_Goal_Row from './Activities_Goal_Row';

interface Activities_Goals_Card_Props {
  goals: ActivityGoal[];
  today: string;
  canAdd: boolean;
  onAdd: () => void;
  onEdit: (goal: ActivityGoal) => void;
  onRemove: (id: string) => void;
}

const Activities_Goals_Card = ({ goals, today, canAdd, onAdd, onEdit, onRemove }: Activities_Goals_Card_Props) => {
  const { t } = useTranslation('activities');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const due = goals.filter((goal) => goal.current.required);
  const met = due.filter((goal) => goal.current.met).length;

  const handleRemove = (id: string) => {
    if (confirmId !== id) return setConfirmId(id);
    setConfirmId(null);
    onRemove(id);
  };

  return (
    <section className='Health_card'>
      <div className='Health_card_head'>
        <div>
          <span className='Health_card_title'>{t('goals.title')}</span>
          <p className='Health_card_description'>
            {goals.length ? t('goals.summary', { met, total: due.length }) : t('goals.description')}
          </p>
        </div>
        {canAdd && (
          <button type='button' className='Health_see_all' onClick={onAdd}>
            {t('goals.add')}
          </button>
        )}
      </div>

      {goals.length === 0 && <p className='Activities_Empty'>{canAdd ? t('goals.empty') : t('goals.emptyNoActivity')}</p>}
      <div className='Activities_Goals'>
        {goals.map((goal) => (
          <Activities_Goal_Row
            key={goal.id}
            goal={goal}
            today={today}
            confirming={confirmId === goal.id}
            onEdit={() => onEdit(goal)}
            onRemove={() => handleRemove(goal.id)}
          />
        ))}
      </div>
    </section>
  );
};

export default Activities_Goals_Card;
