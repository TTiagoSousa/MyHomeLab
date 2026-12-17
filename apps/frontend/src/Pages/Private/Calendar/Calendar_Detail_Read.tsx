import { useTranslation } from 'react-i18next';
import type { CalendarEvent } from '../../../Hooks/Calendar/calendarTypes';
import * as Icon from '../../../Imports/icons';
import { linkLabel } from '../Todos/todoLinks';
import { firstDayKey, formatAllDayRange, formatDayLong, timeLabel } from './calendarDates';

interface Calendar_Detail_Read_Props {
  event: CalendarEvent;
  calendarName: string;
  onBack?: () => void;
  onClose: () => void;
}

const Calendar_Detail_Read = ({ event, calendarName, onBack, onClose }: Calendar_Detail_Read_Props) => {
  const { t } = useTranslation('calendar');
  const when = event.allDay
    ? `${formatAllDayRange(event)} · ${t('allDay')}`
    : `${formatDayLong(firstDayKey(event))}, ${timeLabel(event.occurrenceStart)} – ${timeLabel(event.occurrenceEnd)}`;

  return (
    <aside className='Todo_Detail Calendar_detail'>
      <div className='Todo_Detail_Head'>
        {onBack ? (
          <button type='button' className='Todo_Detail_Parent' onClick={onBack}>
            <Icon.Chevron />
            <span>{t('dayPanel.back')}</span>
          </button>
        ) : (
          <span className='Todo_Detail_Kicker'>{t('detail.title')}</span>
        )}
        <button type='button' className='Todo_Detail_Close' onClick={onClose} aria-label={t('detail.close')} title={t('detail.close')}>
          <Icon.Close />
        </button>
      </div>

      <div className='Todo_Detail_Body'>
        <h3 className='Calendar_read_title'>{event.title}</h3>
        <p className='Calendar_hint'>{t('detail.readOnlyHint', { calendar: calendarName })}</p>

        <div className='Todo_Detail_Field'>
          <span>{t('detail.when')}</span>
          <p className='Calendar_read_value'>{when}</p>
        </div>

        {event.location && (
          <div className='Todo_Detail_Field'>
            <span>{t('detail.location')}</span>
            <p className='Calendar_read_value'>{event.location}</p>
          </div>
        )}

        {event.categories.length > 0 && (
          <div className='Todo_Detail_Field'>
            <span>{t('detail.tags')}</span>
            <div className='Calendar_tags'>
              {event.categories.map((tag) => (
                <span key={tag} className='Todo_Tag'>
                  {tag}
                </span>
              ))}
            </div>
          </div>
        )}

        {event.conferenceUrl && (
          <div className='Todo_Detail_Field'>
            <span>{t('detail.videoCall')}</span>
            <a className='Calendar_meet_link' href={event.conferenceUrl} target='_blank' rel='noopener noreferrer' title={event.conferenceUrl}>
              {t('detail.joinCall')}
            </a>
          </div>
        )}

        {event.notes && (
          <div className='Todo_Detail_Field'>
            <span>{t('detail.notes')}</span>
            <p className='Calendar_read_value notes'>{event.notes}</p>
          </div>
        )}

        {event.links.length > 0 && (
          <div className='Todo_Detail_Field'>
            <span>{t('detail.links')}</span>
            {event.links.map((link) => (
              <a key={link} className='Todo_Detail_Link_Open' href={link} target='_blank' rel='noopener noreferrer' title={link}>
                <span>{linkLabel(link)}</span>
                <small>{link}</small>
              </a>
            ))}
          </div>
        )}
      </div>

      <div className='Todo_Detail_Footer'>
        <span />
        <button type='button' onClick={onClose}>
          {t('detail.close')}
        </button>
      </div>
    </aside>
  );
};

export default Calendar_Detail_Read;
