import type { CSSProperties } from 'react';
import { eventLook, type CalendarEvent } from '../../../Hooks/Calendar/calendarTypes';
import { timeLabel } from './calendarDates';

interface Calendar_Chip_Props {
  event: CalendarEvent;
  color: string;
  selected: boolean;
  showTime?: boolean;
  onOpen: (event: CalendarEvent) => void;
}

const Calendar_Chip = ({ event, color, selected, showTime = true, onOpen }: Calendar_Chip_Props) => (
  <button
    type='button'
    className={`Calendar_chip${event.allDay ? ' all_day' : ''}${eventLook(event)}${selected ? ' selected' : ''}`}
    style={{ '--event-color': color } as CSSProperties}
    title={event.title}
    onClick={() => onOpen(event)}
  >
    {showTime && !event.allDay && <small>{timeLabel(event.occurrenceStart)}</small>}
    <span>{event.title}</span>
  </button>
);

export default Calendar_Chip;
