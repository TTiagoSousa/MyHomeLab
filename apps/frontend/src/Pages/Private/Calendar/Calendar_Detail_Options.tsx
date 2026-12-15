import { useTranslation } from 'react-i18next';
import { CALENDAR_EVENT_STATUSES, CALENDAR_VISIBILITIES, type CalendarEventStatus, type CalendarVisibility } from '@myhomelab/shared';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import type { EventDraft } from './calendarDraft';

interface Calendar_Detail_Options_Props {
  draft: EventDraft;
  conferenceUrl: string | null;
  onChange: (changes: Partial<EventDraft>) => void;
}

const Calendar_Detail_Options = ({ draft, conferenceUrl, onChange }: Calendar_Detail_Options_Props) => {
  const { t } = useTranslation('calendar');
  const statusOptions = CALENDAR_EVENT_STATUSES.map((value) => ({ value, label: t(`status.${value}`) }));
  const busyOptions = [
    { value: 'busy', label: t('busy.busy') },
    { value: 'free', label: t('busy.free') },
  ];
  const visibilityOptions = CALENDAR_VISIBILITIES.map((value) => ({ value, label: t(`visibility.${value}`) }));

  return (
    <div className='Todo_Detail_Grid'>
      <div className='Todo_Detail_Field'>
        <span>{t('detail.status')}</span>
        <Global_Dropdown value={draft.status} options={statusOptions} onChange={(value) => onChange({ status: value as CalendarEventStatus })} />
      </div>
      <div className='Todo_Detail_Field'>
        <span>{t('detail.showAs')}</span>
        <Global_Dropdown value={draft.busy ? 'busy' : 'free'} options={busyOptions} onChange={(value) => onChange({ busy: value === 'busy' })} />
      </div>
      <div className='Todo_Detail_Field'>
        <span>{t('detail.visibility')}</span>
        <Global_Dropdown value={draft.visibility} options={visibilityOptions} onChange={(value) => onChange({ visibility: value as CalendarVisibility })} />
      </div>
      {conferenceUrl ? (
        <div className='Todo_Detail_Field'>
          <span>{t('detail.videoCall')}</span>
          <a className='Calendar_meet_link' href={conferenceUrl} target='_blank' rel='noopener noreferrer' title={conferenceUrl}>
            {t('detail.joinCall')}
          </a>
        </div>
      ) : (
        <label className='Todo_Detail_Field Calendar_toggle_field'>
          <span>{t('detail.videoCall')}</span>
          <span className='Calendar_toggle'>
            <input type='checkbox' checked={draft.meetRequested} onChange={(e) => onChange({ meetRequested: e.target.checked })} />
            <span>{t('detail.createMeet')}</span>
          </span>
        </label>
      )}
      {!conferenceUrl && draft.meetRequested && <p className='Calendar_field_hint wide'>{t('detail.meetHint')}</p>}
    </div>
  );
};

export default Calendar_Detail_Options;
