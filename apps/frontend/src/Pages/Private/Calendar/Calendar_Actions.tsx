import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import type { CalendarItem, CalendarItemPayload } from '../../../Hooks/Calendar/calendarTypes';
import { dateLocale } from '../../../i18n';

const DEFAULT_COLOR = '#3b82f6';

interface Calendar_Actions_Props {
  calendar: CalendarItem;
  calendars: CalendarItem[];
  saving: boolean;
  onUpdate: (id: string, payload: CalendarItemPayload) => Promise<boolean>;
  onDelete: (id: string) => Promise<void>;
  onRefresh: (id: string) => Promise<void>;
}

const Calendar_Actions = ({ calendar, calendars, saving, onUpdate, onDelete, onRefresh }: Calendar_Actions_Props) => {
  const { t } = useTranslation('calendar');
  const [mode, setMode] = useState<'idle' | 'rename' | 'color' | 'parent' | 'delete'>('idle');
  const [name, setName] = useState(calendar.name);
  const [color, setColor] = useState(calendar.color ?? DEFAULT_COLOR);
  const [parentId, setParentId] = useState(calendar.parentId ?? '');
  const hasChildren = calendars.some((item) => item.parentId === calendar.id);
  const parentOptions = [
    { value: '', label: t('calendars.noParent') },
    ...calendars.filter((item) => !item.parentId && item.id !== calendar.id).map((item) => ({ value: item.id, label: item.name })),
  ];

  const save = async (payload: CalendarItemPayload) => {
    if (await onUpdate(calendar.id, payload)) setMode('idle');
  };

  const rename = () => {
    if (!name.trim() || name.trim() === calendar.name) return setMode('idle');
    void save({ name: name.trim() });
  };

  if (mode === 'rename') {
    return (
      <div className='Calendar_actions'>
        <input
          autoFocus
          value={name}
          maxLength={60}
          aria-label={t('calendars.rename')}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') rename();
            if (e.key === 'Escape') setMode('idle');
          }}
        />
        <div className='Calendar_actions_row'>
          <button type='button' onClick={() => setMode('idle')} disabled={saving}>
            {t('cancel')}
          </button>
          <button type='button' className='primary' onClick={rename} disabled={saving || !name.trim()}>
            {t('save')}
          </button>
        </div>
      </div>
    );
  }

  if (mode === 'color') {
    return (
      <div className='Calendar_actions'>
        <label className='Calendar_actions_color'>
          <input type='color' value={color} aria-label={t('calendars.color')} onChange={(e) => setColor(e.target.value)} />
          <span>{color}</span>
        </label>
        <div className='Calendar_actions_row'>
          <button type='button' onClick={() => void save({ color: null })} disabled={saving || !calendar.color}>
            {t('calendars.noColor')}
          </button>
          <button type='button' className='primary' onClick={() => void save({ color })} disabled={saving}>
            {t('save')}
          </button>
        </div>
      </div>
    );
  }

  if (mode === 'parent') {
    return (
      <div className='Calendar_actions'>
        {hasChildren ? (
          <span className='Calendar_actions_hint'>{t('calendars.hasChildren')}</span>
        ) : (
          <Global_Dropdown value={parentId} options={parentOptions} onChange={setParentId} maxVisibleOptions={6} />
        )}
        <div className='Calendar_actions_row'>
          <button type='button' onClick={() => setMode('idle')} disabled={saving}>
            {t('cancel')}
          </button>
          <button
            type='button'
            className='primary'
            onClick={() => void save({ parentId: parentId || null })}
            disabled={saving || hasChildren || parentId === (calendar.parentId ?? '')}
          >
            {t('save')}
          </button>
        </div>
      </div>
    );
  }

  if (mode === 'delete') {
    return (
      <div className='Calendar_actions'>
        <span className='Todos_list_warning'>
          {calendar.readOnly ? t('subscriptions.deleteWarning') : t('calendars.deleteWarning', { count: calendar.eventCount })}
          {calendar.synced && ` ${t('calendars.deleteSyncedWarning')}`}
        </span>
        <div className='Calendar_actions_row'>
          <button type='button' onClick={() => setMode('idle')} disabled={saving}>
            {t('cancel')}
          </button>
          <button type='button' className='danger' onClick={() => void onDelete(calendar.id)} disabled={saving}>
            {t('calendars.confirmDelete')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className='Calendar_actions Calendar_actions_menu'>
      <button
        type='button'
        onClick={() => {
          setName(calendar.name);
          setMode('rename');
        }}
      >
        {t('calendars.rename')}
      </button>
      <button type='button' onClick={() => setMode('color')}>
        {t('calendars.color')}
      </button>
      {calendar.readOnly ? (
        <button type='button' onClick={() => void onRefresh(calendar.id)} disabled={saving}>
          {t('subscriptions.refresh')}
        </button>
      ) : (
        <button type='button' onClick={() => setMode('parent')}>
          {t('calendars.parent')}
        </button>
      )}
      <button type='button' className='ghost_danger' onClick={() => setMode('delete')}>
        {calendar.readOnly ? t('subscriptions.delete') : t('calendars.delete')}
      </button>
      {calendar.readOnly && (
        <span className={`Calendar_actions_hint wide${calendar.fetchError ? ' error' : ''}`}>
          {calendar.fetchError
            ? t('subscriptions.error', { error: calendar.fetchError })
            : calendar.fetchedAt
              ? t('subscriptions.fetchedAt', { date: new Date(calendar.fetchedAt).toLocaleString(dateLocale(), { dateStyle: 'short', timeStyle: 'short' }) })
              : t('subscriptions.notFetched')}
        </span>
      )}
    </div>
  );
};

export default Calendar_Actions;
