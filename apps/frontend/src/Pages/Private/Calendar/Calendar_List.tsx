import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { eventLook, type CalendarEvent } from '../../../Hooks/Calendar/calendarTypes';
import { formatAllDayRange, formatDayLong, occurrenceKey, occursOn, timeLabel } from './calendarDates';

interface Calendar_List_Props {
  days: string[];
  today: string;
  events: CalendarEvent[];
  selectedKey: string;
  colorOf: (event: CalendarEvent) => string;
  calendarName: (calendarId: string) => string;
  onOpen: (event: CalendarEvent) => void;
}

const Calendar_List = ({ days, today, events, selectedKey, colorOf, calendarName, onOpen }: Calendar_List_Props) => {
  const { t } = useTranslation('calendar');
  const groups = days.map((day) => ({ day, items: events.filter((event) => occursOn(event, day)) })).filter(({ items }) => items.length > 0);

  if (!groups.length) return <p className='Todos_note'>{t('empty.list')}</p>;

  return (
    <div className='Calendar_list'>
      {groups.map(({ day, items }) => (
        <section key={day} className={`Calendar_list_day${day === today ? ' today' : ''}`}>
          <h3>
            {formatDayLong(day)}
            <span>{items.length}</span>
          </h3>
          {items.map((event) => (
            <button
              key={`${occurrenceKey(event)}|${day}`}
              type='button'
              className={`Calendar_list_item${eventLook(event)}${occurrenceKey(event) === selectedKey ? ' selected' : ''}`}
              style={{ '--event-color': colorOf(event) } as CSSProperties}
              onClick={() => onOpen(event)}
            >
              <span className='Calendar_list_time'>
                {event.allDay ? t('allDay') : `${timeLabel(event.occurrenceStart)} – ${timeLabel(event.occurrenceEnd)}`}
              </span>
              <span className='Calendar_dot' />
              <span className='Calendar_list_text'>
                <strong>{event.title}</strong>
                <small>
                  {[calendarName(event.calendarId), event.location, event.allDay ? formatAllDayRange(event) : ''].filter(Boolean).join(' · ')}
                </small>
                {event.categories.length > 0 && (
                  <span className='Calendar_list_tags'>
                    {event.categories.map((tag) => (
                      <span key={tag} className='Todo_Tag'>
                        {tag}
                      </span>
                    ))}
                  </span>
                )}
              </span>
            </button>
          ))}
        </section>
      ))}
    </div>
  );
};

export default Calendar_List;
