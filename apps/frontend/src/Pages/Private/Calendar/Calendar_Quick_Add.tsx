import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as Icon from '../../../Imports/icons';
import { todayKey } from './calendarDates';

interface Calendar_Quick_Add_Props {
  placeholder: string;
  disabled: boolean;
  busy: boolean;
  onAdd: (title: string, day: string, time: string) => Promise<boolean>;
}

const Calendar_Quick_Add = ({ placeholder, disabled, busy, onAdd }: Calendar_Quick_Add_Props) => {
  const { t } = useTranslation('calendar');
  const [title, setTitle] = useState('');
  const [day, setDay] = useState(todayKey());
  const [time, setTime] = useState('');

  const add = async () => {
    if (!title.trim() || !day || busy) return;
    if (await onAdd(title.trim(), day, time)) {
      setTitle('');
      setTime('');
    }
  };

  return (
    <div className='Todos_quick_add Calendar_quick_add'>
      <Icon.Plus />
      <input
        value={title}
        maxLength={300}
        placeholder={placeholder}
        aria-label={placeholder}
        disabled={disabled}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && void add()}
      />
      <input type='date' className='Calendar_quick_when' value={day} aria-label={t('detail.startDate')} disabled={disabled} onChange={(e) => setDay(e.target.value)} />
      <input type='time' className='Calendar_quick_when' value={time} aria-label={t('detail.startTime')} disabled={disabled} onChange={(e) => setTime(e.target.value)} />
      <button type='button' onClick={() => void add()} disabled={disabled || busy || !title.trim() || !day}>
        {busy ? t('adding') : t('add')}
      </button>
    </div>
  );
};

export default Calendar_Quick_Add;
