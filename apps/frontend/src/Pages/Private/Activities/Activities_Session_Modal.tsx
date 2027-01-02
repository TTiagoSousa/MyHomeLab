import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import type { ActivityCategory, ActivitySession, ActivitySessionPayload } from '../../../Hooks/Activities/activityTypes';
import { browserTimeZone, dateInput, timeInput } from '../Health/Shared/healthFormat';
import Activities_Modal_Frame from './Activities_Modal_Frame';

interface Activities_Session_Modal_Props {
  existing: ActivitySession | null;
  categories: ActivityCategory[];
  activityId: string | null;
  saving: boolean;
  onSave: (payload: ActivitySessionPayload) => Promise<string | null>;
  onClose: () => void;
}

const minutesBetween = (start: string, end: string) => (Date.parse(end) - Date.parse(start)) / 60_000;

const Activities_Session_Modal = ({ existing, categories, activityId, saving, onSave, onClose }: Activities_Session_Modal_Props) => {
  const { t } = useTranslation('activities');
  const activities = categories.flatMap((category) =>
    category.activities.map((activity) => ({ ...activity, label: `${category.name} › ${activity.name}` })),
  );
  const [openedAt] = useState(() => Date.now());
  const startDate = existing ? new Date(existing.startAt) : new Date(openedAt - 60 * 60_000);
  const endDate = existing?.endAt ? new Date(existing.endAt) : new Date(openedAt);
  const [activity, setActivity] = useState(existing?.activityId ?? activityId ?? activities[0]?.id ?? '');
  const [day, setDay] = useState(dateInput(startDate));
  const [from, setFrom] = useState(timeInput(startDate));
  const [to, setTo] = useState(timeInput(endDate));
  const [duration, setDuration] = useState(existing?.endAt ? String(Math.round(minutesBetween(existing.startAt, existing.endAt))) : '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [error, setError] = useState('');

  const mode = activities.find((item) => item.id === activity)?.mode ?? 'RANGE';
  const start = day && from ? new Date(`${day}T${from}`) : null;
  const rangeEnd = (() => {
    if (!start || !to) return null;
    const end = new Date(`${day}T${to}`);
    if (end.getTime() <= start.getTime()) end.setDate(end.getDate() + 1);
    return end;
  })();
  const durationValue = Number(duration.replace(',', '.'));
  const valid = Boolean(activity && start) && (mode === 'RANGE' ? Boolean(rangeEnd) : durationValue >= 0.5);
  const lastMoment = mode === 'RANGE' ? rangeEnd : start;
  const inFuture = lastMoment ? lastMoment.getTime() > openedAt + 5 * 60_000 : false;

  const handleSave = async () => {
    if (!start) return;
    const failure = await onSave({
      activityId: activity,
      startAt: start.toISOString(),
      ...(mode === 'RANGE' && rangeEnd ? { endAt: rangeEnd.toISOString() } : { durationMin: durationValue }),
      timeZone: browserTimeZone(start),
      notes: notes.trim() || null,
    });
    if (failure) setError(failure);
    else onClose();
  };

  return (
    <Activities_Modal_Frame
      title={existing ? t('session.editTitle') : t('session.addTitle')}
      subtitle={t('session.subtitle')}
      saving={saving}
      canSave={valid && !inFuture}
      error={inFuture ? t('session.future') : error}
      onSave={() => void handleSave()}
      onClose={onClose}
    >
      <div className='Activities_Modal_Field'>
        <label htmlFor='session-activity'>{t('session.activity')}</label>
        <Global_Dropdown
          id='session-activity'
          value={activity}
          onChange={setActivity}
          options={activities.map((item) => ({ value: item.id, label: item.label }))}
          searchable={activities.length > 8}
        />
      </div>

      <div className='Activities_Modal_Row three'>
        <div className='Activities_Modal_Field'>
          <label htmlFor='session-day'>{t('session.day')}</label>
          <Global_Input id='session-day' type='date' value={day} max={dateInput(new Date(openedAt))} onChange={(event) => setDay(event.target.value)} />
        </div>
        <div className='Activities_Modal_Field'>
          <label htmlFor='session-from'>{mode === 'RANGE' ? t('session.from') : t('session.at')}</label>
          <Global_Input id='session-from' type='time' value={from} onChange={(event) => setFrom(event.target.value)} />
        </div>
        {mode === 'RANGE' ? (
          <div className='Activities_Modal_Field'>
            <label htmlFor='session-to'>{t('session.to')}</label>
            <Global_Input id='session-to' type='time' value={to} onChange={(event) => setTo(event.target.value)} />
          </div>
        ) : (
          <div className='Activities_Modal_Field'>
            <label htmlFor='session-duration'>{t('session.duration')}</label>
            <Global_Input
              id='session-duration'
              type='number'
              min='0.5'
              value={duration}
              placeholder={t('session.durationPlaceholder')}
              onChange={(event) => setDuration(event.target.value)}
            />
          </div>
        )}
      </div>
      {mode === 'RANGE' && rangeEnd && start && rangeEnd.getDate() !== start.getDate() && (
        <small className='Activities_Modal_Hint'>{t('session.nextDay')}</small>
      )}

      <div className='Activities_Modal_Field'>
        <label htmlFor='session-notes'>{t('session.notes')}</label>
        <textarea id='session-notes' rows={2} maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} />
      </div>
    </Activities_Modal_Frame>
  );
};

export default Activities_Session_Modal;
