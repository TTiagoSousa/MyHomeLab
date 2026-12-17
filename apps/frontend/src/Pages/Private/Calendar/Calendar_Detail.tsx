import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import {
  calendarColor,
  calendarLabel,
  calendarsInOrder,
  type CalendarEvent,
  type CalendarEventPayload,
  type CalendarEventTarget,
  type CalendarItem,
  type CalendarTag,
} from '../../../Hooks/Calendar/calendarTypes';
import { dateLocale } from '../../../i18n';
import * as Icon from '../../../Imports/icons';
import { linkLabel } from '../Todos/todoLinks';
import Calendar_Repeat from './Calendar_Repeat';
import Calendar_Reminders from './Calendar_Reminders';
import Calendar_Detail_Color from './Calendar_Detail_Color';
import Calendar_Detail_Tags from './Calendar_Detail_Tags';
import Calendar_Detail_Options from './Calendar_Detail_Options';
import Calendar_Detail_People from './Calendar_Detail_People';
import {
  draftIsValid,
  draftOfEvent,
  draftOfSeed,
  draftPayload,
  draftTimes,
  isRepeating,
  occurrencePayload,
  repeatChanged,
  seriesPayload,
  shiftEndDate,
  type EventDraft,
  type NewEventSeed,
  type SaveScope,
} from './calendarDraft';
import { formatDayLong, firstDayKey, timeLabel } from './calendarDates';

interface Calendar_Detail_Props {
  event: CalendarEvent | null;
  seed: NewEventSeed | null;
  calendars: CalendarItem[];
  tags: CalendarTag[];
  defaultCalendarId: string;
  saving: boolean;
  onSave: (payload: CalendarEventPayload, target?: CalendarEventTarget) => Promise<boolean>;
  onDelete: (target?: CalendarEventTarget) => Promise<void>;
  onBack?: () => void;
  onClose: () => void;
}

const Calendar_Detail = ({ event, seed, calendars, tags, defaultCalendarId, saving, onSave, onDelete, onBack, onClose }: Calendar_Detail_Props) => {
  const { t } = useTranslation('calendar');
  const navigate = useNavigate();
  const initial = event ? draftOfEvent(event) : null;
  const [draft, setDraft] = useState<EventDraft>(initial ?? draftOfSeed(seed ?? { day: '' }, defaultCalendarId));
  const [dirty, setDirty] = useState(false);
  const [newLink, setNewLink] = useState('');
  const [notifyGuests, setNotifyGuests] = useState(false);
  const [confirming, setConfirming] = useState<'' | 'save' | 'delete'>('');
  const changed = !initial || JSON.stringify(draft) !== JSON.stringify(initial);
  const valid = draftIsValid(draft);
  const timesBroken = Boolean(draft.title.trim()) && !valid;
  const repeating = isRepeating(event);
  const isOverride = Boolean(event?.seriesId);

  useEffect(() => {
    if (event && !dirty) setDraft(draftOfEvent(event));
  }, [event?.updatedAt, dirty]);

  const update = (changes: Partial<EventDraft>) => {
    setDraft({ ...draft, ...changes });
    setDirty(true);
    setConfirming('');
  };

  const set = <K extends keyof EventDraft>(name: K, value: EventDraft[K]) => update({ [name]: value } as Partial<EventDraft>);

  const setStartDate = (value: string) => update({ startDate: value, endDate: shiftEndDate(draft, value) });

  const withNotify = (payload: CalendarEventPayload): CalendarEventPayload =>
    notifyGuests && draft.attendees.length ? { ...payload, notifyGuests: true } : payload;

  const send = async (payload: CalendarEventPayload, target?: CalendarEventTarget) => {
    const saved = await onSave(withNotify(payload), target);
    if (saved) {
      setDirty(false);
      setConfirming('');
    }
  };

  const save = () => {
    if (!valid) return;
    if (event?.recurrence && repeatChanged(draft, initial)) return void send(seriesPayload(draft, initial, event), { id: event.id });
    if (event && repeating) return setConfirming('save');
    void send(draftPayload(draft, initial));
  };

  const saveScope = (scope: SaveScope) => {
    if (!event) return;
    if (scope === 'series') return void send(seriesPayload(draft, initial, event), { id: event.seriesId ?? event.id });
    if (event.seriesId) return void send(occurrencePayload(draft, initial), { id: event.id });
    void send({ ...occurrencePayload(draft, initial), ...draftTimes(draft) }, { id: event.id, occurrence: event.occurrenceStart });
  };

  const deleteScope = (scope: SaveScope) => {
    if (!event) return;
    if (scope === 'series') return void onDelete({ id: event.seriesId ?? event.id });
    void onDelete(event.seriesId ? { id: event.id } : { id: event.id, occurrence: event.occurrenceStart });
  };

  const openLink = (link: string) => {
    if (link.startsWith('/')) navigate(link);
    else window.open(link, '_blank', 'noopener,noreferrer');
  };

  const addLink = () => {
    const link = newLink.trim();
    if (!link) return;
    if (!draft.links.includes(link)) set('links', [...draft.links, link]);
    setNewLink('');
  };

  const writable = calendarsInOrder(calendars).filter((calendar) => !calendar.readOnly);
  const calendarOptions = writable.map((calendar) => ({ value: calendar.id, label: calendarLabel(calendar, calendars) }));
  const occurrenceText = event
    ? event.allDay
      ? formatDayLong(firstDayKey(event))
      : `${formatDayLong(firstDayKey(event))}, ${timeLabel(event.occurrenceStart)}`
    : '';

  return (
    <aside className='Todo_Detail Calendar_detail'>
      <div className='Todo_Detail_Head'>
        {onBack ? (
          <button type='button' className='Todo_Detail_Parent' onClick={onBack}>
            <Icon.Chevron />
            <span>{t('dayPanel.back')}</span>
          </button>
        ) : (
          <span className='Todo_Detail_Kicker'>{event ? t('detail.title') : t('detail.newTitle')}</span>
        )}
        <button type='button' className='Todo_Detail_Close' onClick={onClose} aria-label={t('detail.close')} title={t('detail.close')}>
          <Icon.Close />
        </button>
      </div>

      <div className='Todo_Detail_Body'>
        <textarea
          className='Todo_Detail_Title'
          rows={2}
          autoFocus={!event}
          value={draft.title}
          maxLength={300}
          placeholder={t('detail.titlePlaceholder')}
          aria-label={t('detail.titleLabel')}
          onChange={(e) => set('title', e.target.value)}
        />

        {event?.recurrence && <p className='Calendar_hint'>{t('detail.seriesHint', { date: occurrenceText })}</p>}
        {isOverride && <p className='Calendar_hint'>{t('detail.overrideHint', { date: occurrenceText })}</p>}

        <div className='Todo_Detail_Grid'>
          <div className='Todo_Detail_Field'>
            <span>{t('detail.calendar')}</span>
            <Global_Dropdown value={draft.calendarId} options={calendarOptions} onChange={(value) => set('calendarId', value)} maxVisibleOptions={8} />
          </div>
          <label className='Todo_Detail_Field Calendar_toggle_field'>
            <span>{t('allDay')}</span>
            <span className='Calendar_toggle'>
              <input type='checkbox' checked={draft.allDay} onChange={(e) => set('allDay', e.target.checked)} />
              <span>{draft.allDay ? t('detail.allDayOn') : t('detail.allDayOff')}</span>
            </span>
          </label>
          <label className='Todo_Detail_Field'>
            <span>{t('detail.startDate')}</span>
            <Global_Input type='date' value={draft.startDate} onChange={(e) => setStartDate(e.target.value)} />
          </label>
          <label className='Todo_Detail_Field'>
            <span>{t('detail.startTime')}</span>
            <Global_Input type='time' value={draft.allDay ? '' : draft.startTime} disabled={draft.allDay} onChange={(e) => set('startTime', e.target.value)} />
          </label>
          <label className='Todo_Detail_Field'>
            <span>{t('detail.endDate')}</span>
            <Global_Input type='date' value={draft.endDate} min={draft.startDate} onChange={(e) => set('endDate', e.target.value)} />
          </label>
          <label className='Todo_Detail_Field'>
            <span>{t('detail.endTime')}</span>
            <Global_Input type='time' value={draft.allDay ? '' : draft.endTime} disabled={draft.allDay} onChange={(e) => set('endTime', e.target.value)} />
          </label>
        </div>

        {timesBroken && <p className='Todos_note error'>{t('detail.endBeforeStart')}</p>}

        {!isOverride && (
          <Calendar_Repeat repeat={draft.repeat} rule={event?.recurrence ?? null} startDate={draft.startDate} onChange={(repeat) => set('repeat', repeat)} />
        )}

        <label className='Todo_Detail_Field'>
          <span>{t('detail.location')}</span>
          <Global_Input value={draft.location} maxLength={300} placeholder={t('detail.locationPlaceholder')} onChange={(e) => set('location', e.target.value)} />
        </label>

        <Calendar_Reminders reminders={draft.reminders} onChange={(reminders) => set('reminders', reminders)} />

        <Calendar_Detail_Color
          color={draft.color}
          calendarColor={calendarColor(calendars.find((calendar) => calendar.id === draft.calendarId))}
          onChange={(color) => set('color', color)}
        />

        <Calendar_Detail_Tags tags={draft.categories} suggestions={tags} onChange={(categories) => set('categories', categories)} />

        <Calendar_Detail_Options draft={draft} conferenceUrl={event?.conferenceUrl ?? null} onChange={update} />

        <Calendar_Detail_People
          attendees={draft.attendees}
          organizer={event?.organizer ?? null}
          notifyGuests={notifyGuests}
          onChange={(attendees) => set('attendees', attendees)}
          onNotifyChange={setNotifyGuests}
        />

        <label className='Todo_Detail_Field'>
          <span>{t('detail.notes')}</span>
          <textarea className='Todo_Detail_Notes' rows={4} value={draft.notes} placeholder={t('detail.notesPlaceholder')} onChange={(e) => set('notes', e.target.value)} />
        </label>

        <div className='Todo_Detail_Field'>
          <span>{t('detail.links')}</span>
          {draft.links.map((link) => (
            <div key={link} className='Todo_Detail_Link_Row'>
              <button type='button' className='Todo_Detail_Link_Open' onClick={() => openLink(link)} title={link}>
                <span>{linkLabel(link)}</span>
                <small>{link}</small>
              </button>
              <button
                type='button'
                className='Todo_Detail_Link_Remove'
                onClick={() => set('links', draft.links.filter((entry) => entry !== link))}
                aria-label={t('detail.removeLink')}
                title={t('detail.removeLink')}
              >
                <Icon.Close />
              </button>
            </div>
          ))}
          <div className='Todo_Detail_Link'>
            <Global_Input value={newLink} placeholder={t('detail.linkPlaceholder')} onChange={(e) => setNewLink(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addLink()} />
            <button type='button' onClick={addLink} disabled={!newLink.trim()}>
              {t('add')}
            </button>
          </div>
        </div>

        {event && (
          <p className='Todo_Detail_Info'>
            {event.agentName ? t('detail.createdBy', { name: event.agentName }) : t('detail.createdByYou')}
            {' · '}
            {new Date(event.createdAt).toLocaleString(dateLocale(), { dateStyle: 'short', timeStyle: 'short' })}
          </p>
        )}
      </div>

      <div className='Todo_Detail_Footer'>
        {!event ? (
          <>
            <button type='button' onClick={onClose} disabled={saving}>
              {t('cancel')}
            </button>
            <button type='button' className='primary' onClick={save} disabled={saving || !valid}>
              {saving ? t('saving') : t('create')}
            </button>
          </>
        ) : confirming === 'save' ? (
          <>
            <button type='button' onClick={() => setConfirming('')} disabled={saving}>
              {t('cancel')}
            </button>
            <span className='Calendar_delete_choice'>
              <button type='button' className='primary' onClick={() => saveScope('one')} disabled={saving}>
                {t('detail.saveOne')}
              </button>
              <button type='button' className='primary' onClick={() => saveScope('series')} disabled={saving}>
                {t('detail.saveSeries')}
              </button>
            </span>
          </>
        ) : confirming === 'delete' ? (
          <>
            <button type='button' onClick={() => setConfirming('')} disabled={saving}>
              {t('cancel')}
            </button>
            {repeating ? (
              <span className='Calendar_delete_choice'>
                <button type='button' className='danger' onClick={() => deleteScope('one')} disabled={saving}>
                  {t('detail.deleteOne')}
                </button>
                <button type='button' className='danger' onClick={() => deleteScope('series')} disabled={saving}>
                  {t('detail.deleteSeries')}
                </button>
              </span>
            ) : (
              <button type='button' className='danger' onClick={() => void onDelete()} disabled={saving}>
                {t('detail.confirmDelete')}
              </button>
            )}
          </>
        ) : (
          <>
            <button type='button' className='ghost_danger' onClick={() => setConfirming('delete')} disabled={saving}>
              {t('detail.delete')}
            </button>
            <button type='button' className='primary' onClick={save} disabled={saving || !changed || !valid}>
              {saving ? t('saving') : t('save')}
            </button>
          </>
        )}
      </div>
    </aside>
  );
};

export default Calendar_Detail;
