import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CalendarAttendee } from '@myhomelab/shared';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import * as Icon from '../../../Imports/icons';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface Calendar_Detail_People_Props {
  attendees: CalendarAttendee[];
  organizer: string | null;
  notifyGuests: boolean;
  onChange: (attendees: CalendarAttendee[]) => void;
  onNotifyChange: (notify: boolean) => void;
}

const Calendar_Detail_People = ({ attendees, organizer, notifyGuests, onChange, onNotifyChange }: Calendar_Detail_People_Props) => {
  const { t } = useTranslation('calendar');
  const [email, setEmail] = useState('');
  const [invalid, setInvalid] = useState(false);

  const add = () => {
    const address = email.trim().toLowerCase();
    if (!address) return;
    if (!EMAIL_PATTERN.test(address)) return setInvalid(true);
    if (!attendees.some((attendee) => attendee.email.toLowerCase() === address)) {
      onChange([...attendees, { email: address, name: null, status: 'NEEDS_ACTION', optional: false }]);
    }
    setEmail('');
    setInvalid(false);
  };

  const update = (address: string, changes: Partial<CalendarAttendee>) =>
    onChange(attendees.map((attendee) => (attendee.email === address ? { ...attendee, ...changes } : attendee)));

  return (
    <div className='Todo_Detail_Field'>
      <span>{t('guests.title')}</span>
      {organizer && <small className='Calendar_field_empty'>{t('guests.organizer', { email: organizer })}</small>}
      {attendees.map((attendee) => (
        <div key={attendee.email} className='Calendar_guest'>
          <div className='Calendar_guest_who'>
            <strong title={attendee.email}>{attendee.email}</strong>
            <input
              value={attendee.name ?? ''}
              maxLength={120}
              placeholder={t('guests.namePlaceholder')}
              aria-label={t('guests.namePlaceholder')}
              onChange={(e) => update(attendee.email, { name: e.target.value || null })}
            />
          </div>
          <div className='Calendar_guest_side'>
            <span className={`Todo_Tag Calendar_guest_status ${attendee.status.toLowerCase()}`}>{t(`guests.status.${attendee.status}`)}</span>
            <label className='Calendar_guest_optional'>
              <input type='checkbox' checked={attendee.optional} onChange={(e) => update(attendee.email, { optional: e.target.checked })} />
              <span>{t('guests.optional')}</span>
            </label>
          </div>
          <button
            type='button'
            className='Todo_Detail_Link_Remove'
            onClick={() => onChange(attendees.filter((item) => item.email !== attendee.email))}
            aria-label={t('guests.remove')}
            title={t('guests.remove')}
          >
            <Icon.Close />
          </button>
        </div>
      ))}
      <div className='Todo_Detail_Link'>
        <Global_Input
          type='email'
          value={email}
          placeholder={t('guests.placeholder')}
          ariaLabel={t('guests.placeholder')}
          onChange={(e) => {
            setEmail(e.target.value);
            setInvalid(false);
          }}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        <button type='button' onClick={add} disabled={!email.trim()}>
          {t('add')}
        </button>
      </div>
      {invalid && <small className='Calendar_field_error'>{t('guests.invalid')}</small>}
      {attendees.length > 0 && (
        <label className='Calendar_toggle Calendar_notify'>
          <input type='checkbox' checked={notifyGuests} onChange={(e) => onNotifyChange(e.target.checked)} />
          <span>{t('guests.notify')}</span>
        </label>
      )}
    </div>
  );
};

export default Calendar_Detail_People;
