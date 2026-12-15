import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { eventLook, type CalendarEvent } from '../../../Hooks/Calendar/calendarTypes';
import Calendar_Chip from './Calendar_Chip';
import { HOUR_HEIGHT, addDays, dayDate, hourLabel, minutesIntoDay, occurrenceKey, occursOn, timeLabel, weekdayNames } from './calendarDates';

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const MINUTE = 60000;
const MIN_LENGTH = 20 * MINUTE;
const FIRST_VISIBLE_HOUR = 7;

interface Calendar_Time_Grid_Props {
  days: string[];
  today: string;
  events: CalendarEvent[];
  selectedKey: string;
  colorOf: (event: CalendarEvent) => string;
  onOpen: (event: CalendarEvent) => void;
  onCreate: (day: string, hour?: number) => void;
  onShowDay: (day: string) => void;
}

interface Placed {
  event: CalendarEvent;
  start: number;
  end: number;
  column: number;
  columns: number;
}

const layoutDay = (events: CalendarEvent[], day: string): Placed[] => {
  const dayStart = dayDate(day).getTime();
  const dayEnd = dayDate(addDays(day, 1)).getTime();
  const segments = events
    .map((event) => {
      const start = Math.max(new Date(event.occurrenceStart).getTime(), dayStart);
      const end = Math.min(Math.max(new Date(event.occurrenceEnd).getTime(), start + MIN_LENGTH), dayEnd);
      return { event, start, end: Math.max(end, start + MIN_LENGTH / 2) };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const placed: Placed[] = [];
  let cluster: Omit<Placed, 'columns'>[] = [];
  let clusterEnd = 0;
  const flush = () => {
    const columns = Math.max(...cluster.map((segment) => segment.column)) + 1;
    cluster.forEach((segment) => placed.push({ ...segment, columns }));
    cluster = [];
    clusterEnd = 0;
  };
  for (const segment of segments) {
    if (cluster.length && segment.start >= clusterEnd) flush();
    const used = new Set(cluster.filter((other) => other.end > segment.start).map((other) => other.column));
    let column = 0;
    while (used.has(column)) column += 1;
    cluster.push({ ...segment, column });
    clusterEnd = Math.max(clusterEnd, segment.end);
  }
  if (cluster.length) flush();
  return placed.map((item) => ({ ...item, start: (item.start - dayStart) / MINUTE, end: (item.end - dayStart) / MINUTE }));
};

const Calendar_Time_Grid = ({ days, today, events, selectedKey, colorOf, onOpen, onCreate, onShowDay }: Calendar_Time_Grid_Props) => {
  const { t } = useTranslation('calendar');
  const scrollRef = useRef<HTMLDivElement>(null);
  const [nowMinutes] = useState(() => minutesIntoDay(new Date()));
  const allDay = events.filter((event) => event.allDay);
  const timed = events.filter((event) => !event.allDay);
  const gridStyle = { '--days': days.length } as CSSProperties;
  const weekdays = weekdayNames();

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = FIRST_VISIBLE_HOUR * HOUR_HEIGHT;
  }, []);

  const createAt = (day: string, e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const offset = e.clientY - e.currentTarget.getBoundingClientRect().top;
    onCreate(day, Math.min(23, Math.max(0, Math.floor(offset / HOUR_HEIGHT))));
  };

  return (
    <div className={`Calendar_time${days.length === 1 ? ' single' : ''}`} style={gridStyle}>
      <div className='Calendar_time_row Calendar_time_head'>
        <span />
        {days.map((day) => (
          <button key={day} type='button' className={`Calendar_time_day${day === today ? ' today' : ''}`} onClick={() => onShowDay(day)}>
            <small>{weekdays[(dayDate(day).getDay() + 6) % 7]}</small>
            <strong>{dayDate(day).getDate()}</strong>
          </button>
        ))}
      </div>

      <div className='Calendar_time_row Calendar_time_allday'>
        <span className='Calendar_time_label'>{t('allDay')}</span>
        {days.map((day) => (
          <div key={day} className='Calendar_time_allday_cell' onClick={(e) => e.target === e.currentTarget && onCreate(day)}>
            {allDay
              .filter((event) => occursOn(event, day))
              .map((event) => (
                <Calendar_Chip key={occurrenceKey(event)} event={event} color={colorOf(event)} selected={occurrenceKey(event) === selectedKey} onOpen={onOpen} />
              ))}
          </div>
        ))}
      </div>

      <div className='Calendar_time_scroll' ref={scrollRef}>
        <div className='Calendar_time_row Calendar_time_body' style={{ height: 24 * HOUR_HEIGHT }}>
          <div className='Calendar_time_gutter'>
            {HOURS.map((hour) => (
              <span key={hour} style={{ top: hour * HOUR_HEIGHT }}>
                {hour > 0 && hourLabel(hour)}
              </span>
            ))}
          </div>
          {days.map((day) => (
            <div key={day} className='Calendar_time_column' onClick={(e) => createAt(day, e)}>
              {layoutDay(timed.filter((event) => occursOn(event, day)), day).map(({ event, start, end, column, columns }) => (
                <button
                  key={occurrenceKey(event)}
                  type='button'
                  className={`Calendar_time_event${eventLook(event)}${occurrenceKey(event) === selectedKey ? ' selected' : ''}`}
                  style={
                    {
                      '--event-color': colorOf(event),
                      top: (start / 60) * HOUR_HEIGHT,
                      height: ((end - start) / 60) * HOUR_HEIGHT - 2,
                      left: `calc(${(column / columns) * 100}% + 2px)`,
                      width: `calc(${100 / columns}% - 4px)`,
                    } as CSSProperties
                  }
                  title={event.title}
                  onClick={() => onOpen(event)}
                >
                  <strong>{event.title}</strong>
                  <small>
                    {timeLabel(event.occurrenceStart)} – {timeLabel(event.occurrenceEnd)}
                    {event.location && ` · ${event.location}`}
                  </small>
                </button>
              ))}
              {day === today && <span className='Calendar_time_now' style={{ top: (nowMinutes / 60) * HOUR_HEIGHT }} />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default Calendar_Time_Grid;
