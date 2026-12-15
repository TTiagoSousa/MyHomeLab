import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useCalendars } from '../../../Hooks/Calendar/useCalendars';
import { useCalendarEvents } from '../../../Hooks/Calendar/useCalendarEvents';
import { eventColor } from '../../../Hooks/Calendar/calendarTypes';
import * as Icon from '../../../Imports/icons';
import { addDays, dayStartIso, occurrenceKey, timeLabel, todayKey } from '../Calendar/calendarDates';

const CALENDAR_PAGE = '/MyHomeLab/Calendar';

const Today_Calendar = () => {
  const { t } = useTranslation('calendar');
  const today = todayKey();
  const { calendars } = useCalendars();
  const { events, loading, error } = useCalendarEvents(dayStartIso(today), dayStartIso(addDays(today, 1)));

  return (
    <section className='Today_Calendar' aria-labelledby='today-calendar-title'>
      <div className='Today_Shortcuts_Header'>
        <span id='today-calendar-title'>{t('todayBlock.title')}</span>
        <Link className='Today_Ghost_Button' to={CALENDAR_PAGE}>
          <Icon.Calendar />
          {t('todayBlock.open')}
        </Link>
      </div>

      {error && <p className='Today_Error' role='alert'>{error}</p>}

      {!loading && !error && !events.length && <p className='Today_Calendar_Empty'>{t('todayBlock.empty')}</p>}

      {events.length > 0 && (
        <ul className='Today_Calendar_List'>
          {events.map((event) => (
            <li key={occurrenceKey(event)}>
              <Link
                to={`${CALENDAR_PAGE}?view=day`}
                className='Today_Calendar_Item'
                style={{ '--event-color': eventColor(event, calendars.find((calendar) => calendar.id === event.calendarId)) } as CSSProperties}
              >
                <span className='Today_Calendar_Time'>{event.allDay ? t('allDay') : timeLabel(event.occurrenceStart)}</span>
                <span className='Today_Calendar_Dot' />
                <strong>{event.title}</strong>
                {event.location && <small>{event.location}</small>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default Today_Calendar;
