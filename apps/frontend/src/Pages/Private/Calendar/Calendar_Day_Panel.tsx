import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { eventLook, type CalendarEvent } from '../../../Hooks/Calendar/calendarTypes';
import * as Icon from '../../../Imports/icons';
import { formatAllDayRange, formatDayLong, occurrenceKey, occursOn, timeLabel } from './calendarDates';

interface Calendar_Day_Panel_Props {
  day: string;
  events: CalendarEvent[];
  canCreate: boolean;
  colorOf: (event: CalendarEvent) => string;
  calendarName: (calendarId: string) => string;
  onOpen: (event: CalendarEvent) => void;
  onCreate: (day: string) => void;
  onClose: () => void;
}

const Calendar_Day_Panel = ({ day, events, canCreate, colorOf, calendarName, onOpen, onCreate, onClose }: Calendar_Day_Panel_Props) => {
  const { t } = useTranslation('calendar');
  const dayEvents = events.filter((event) => occursOn(event, day));

  return (
    <aside className='Todo_Detail Calendar_detail Calendar_day_panel'>
      <div className='Todo_Detail_Head'>
        <span className='Todo_Detail_Kicker'>{formatDayLong(day)}</span>
        <button type='button' className='Todo_Detail_Close' onClick={onClose} aria-label={t('detail.close')} title={t('detail.close')}>
          <Icon.Close />
        </button>
      </div>

      <div className='Todo_Detail_Body'>
        {dayEvents.length === 0 ? (
          <p className='Calendar_day_empty'>{t('dayPanel.empty')}</p>
        ) : (
          dayEvents.map((event) => (
            <button
              key={occurrenceKey(event)}
              type='button'
              className={`Calendar_list_item${eventLook(event)}`}
              style={{ '--event-color': colorOf(event) } as CSSProperties}
              onClick={() => onOpen(event)}
            >
              <span className='Calendar_list_time'>{event.allDay ? t('allDay') : timeLabel(event.occurrenceStart)}</span>
              <span className='Calendar_dot' />
              <span className='Calendar_list_text'>
                <strong>{event.title}</strong>
                <small>{[calendarName(event.calendarId), event.location, event.allDay ? formatAllDayRange(event) : ''].filter(Boolean).join(' · ')}</small>
              </span>
            </button>
          ))
        )}
      </div>

      <div className='Todo_Detail_Footer'>
        <span />
        <button type='button' className='primary' onClick={() => onCreate(day)} disabled={!canCreate}>
          {t('dayPanel.new')}
        </button>
      </div>
    </aside>
  );
};

export default Calendar_Day_Panel;
