import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { calendarColor, type CalendarItem } from '../../../Hooks/Calendar/calendarTypes';

interface Calendar_Sidebar_Row_Props {
  calendar: CalendarItem;
  hidden: boolean;
  selected: boolean;
  onToggle: (id: string) => void;
  onSelect: (id: string) => void;
}

const Calendar_Sidebar_Row = ({ calendar, hidden, selected, onToggle, onSelect }: Calendar_Sidebar_Row_Props) => {
  const { t } = useTranslation('calendar');

  return (
    <div
      className={`Calendar_sidebar_row${calendar.parentId ? ' sub' : ''}${selected ? ' active' : ''}`}
      style={{ '--event-color': calendarColor(calendar) } as CSSProperties}
    >
      <input
        type='checkbox'
        checked={!hidden}
        aria-label={t('calendars.show', { name: calendar.name })}
        title={t('calendars.show', { name: calendar.name })}
        onChange={() => onToggle(calendar.id)}
      />
      <button type='button' className='Calendar_sidebar_name' onClick={() => onSelect(selected ? '' : calendar.id)} title={t('calendars.actions')}>
        <span>{calendar.name}</span>
        {calendar.fetchError && <span className='Calendar_sidebar_alert' title={calendar.fetchError}>!</span>}
        <span className='Todos_sidebar_count'>{calendar.eventCount}</span>
      </button>
    </div>
  );
};

export default Calendar_Sidebar_Row;
