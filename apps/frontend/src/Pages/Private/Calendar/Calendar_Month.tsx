import { useTranslation } from 'react-i18next';
import type { CalendarEvent } from '../../../Hooks/Calendar/calendarTypes';
import Calendar_Chip from './Calendar_Chip';
import { dayDate, formatDayLong, occurrenceKey, occursOn, weekdayNames } from './calendarDates';

const MAX_CHIPS = 3;

interface Calendar_Month_Props {
  days: string[];
  anchor: string;
  today: string;
  events: CalendarEvent[];
  selectedKey: string;
  colorOf: (event: CalendarEvent) => string;
  onOpen: (event: CalendarEvent) => void;
  pickedDay: string;
  onPickDay: (day: string) => void;
  onShowDay: (day: string) => void;
}

const Calendar_Month = ({ days, anchor, today, events, selectedKey, colorOf, pickedDay, onOpen, onPickDay, onShowDay }: Calendar_Month_Props) => {
  const { t } = useTranslation('calendar');
  const month = anchor.slice(0, 7);

  return (
    <div className='Calendar_month'>
      <div className='Calendar_month_head'>
        {weekdayNames().map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      <div className='Calendar_month_grid'>
        {days.map((day) => {
          const dayEvents = events.filter((event) => occursOn(event, day));
          const hiddenCount = dayEvents.length - MAX_CHIPS;
          const shown = hiddenCount > 0 ? dayEvents.slice(0, MAX_CHIPS - 1) : dayEvents;
          return (
            <div
              key={day}
              className={`Calendar_month_cell${day.slice(0, 7) === month ? '' : ' outside'}${day === today ? ' today' : ''}${day === pickedDay ? ' picked' : ''}`}
              onClick={(e) => e.target === e.currentTarget && onPickDay(day)}
            >
              <button type='button' className='Calendar_month_day' onClick={() => onPickDay(day)} aria-label={formatDayLong(day)}>
                {dayDate(day).getDate()}
              </button>
              {shown.map((event) => (
                <Calendar_Chip key={occurrenceKey(event)} event={event} color={colorOf(event)} selected={occurrenceKey(event) === selectedKey} onOpen={onOpen} />
              ))}
              {hiddenCount > 0 && (
                <button type='button' className='Calendar_more' onClick={() => onShowDay(day)}>
                  {t('more', { count: hiddenCount + 1 })}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default Calendar_Month;
