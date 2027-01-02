import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../../Components/Inputs/Global_Input/Global_Input';
import type { HealthDay } from '../../../../Hooks/Health/dayTypes';

interface Day_Habits_Card_Props {
  habits: HealthDay['habits'];
  busy: string | null;
  onCheck: (id: string, done: boolean) => void;
  onAdd: (name: string) => Promise<string | null>;
}

const Day_Habits_Card = ({ habits, busy, onCheck, onAdd }: Day_Habits_Card_Props) => {
  const { t } = useTranslation('health');
  const [name, setName] = useState('');
  const done = habits.filter((habit) => habit.done).length;

  const handleAdd = async () => {
    if (!name.trim()) return;
    const failure = await onAdd(name.trim());
    if (!failure) setName('');
  };

  return (
    <section className='Health_card Day_Habits'>
      <div className='Day_Habits_Head'>
        <span className='Health_card_title'>{t('day.habits.title')}</span>
        {habits.length > 0 && <span>{t('day.habits.progress', { done, count: habits.length })}</span>}
      </div>
      {habits.length > 0 ? (
        <ul>
          {habits.map((habit) => (
            <li key={habit.id}>
              <label>
                <input
                  type='checkbox'
                  checked={habit.done}
                  disabled={busy === `habit|${habit.id}`}
                  onChange={(e) => onCheck(habit.id, e.target.checked)}
                />
                <span>{habit.name}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <p className='Health_card_description'>{t('day.habits.empty')}</p>
      )}
      <div className='Day_Habits_Add'>
        <Global_Input
          id='day-habit-name'
          value={name}
          maxLength={80}
          placeholder={t('day.habits.placeholder')}
          ariaLabel={t('day.habits.placeholder')}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleAdd();
          }}
        />
        <button type='button' className='Health_see_all' disabled={!name.trim() || busy === 'habit|new'} onClick={() => void handleAdd()}>
          {t('day.habits.add')}
        </button>
      </div>
    </section>
  );
};

export default Day_Habits_Card;
