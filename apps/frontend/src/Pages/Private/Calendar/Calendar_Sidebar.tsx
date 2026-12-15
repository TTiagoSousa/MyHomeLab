import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { calendarsInOrder, type CalendarItem, type CalendarItemPayload, type CalendarTag } from '../../../Hooks/Calendar/calendarTypes';
import * as Icon from '../../../Imports/icons';
import Calendar_Actions from './Calendar_Actions';
import Calendar_Sidebar_Row from './Calendar_Sidebar_Row';
import Calendar_Subscribe from './Calendar_Subscribe';

interface Calendar_Sidebar_Props {
  calendars: CalendarItem[];
  hidden: string[];
  selected: string;
  saving: boolean;
  tags: CalendarTag[];
  activeTag: string;
  onToggle: (id: string) => void;
  onSelect: (id: string) => void;
  onCreate: (name: string) => Promise<boolean>;
  onUpdate: (id: string, payload: CalendarItemPayload) => Promise<boolean>;
  onDelete: (id: string) => Promise<void>;
  onRefresh: (id: string) => Promise<void>;
  onSubscribe: (name: string, url: string) => Promise<boolean>;
  onTag: (tag: string) => void;
}

const Calendar_Sidebar = ({
  calendars,
  hidden,
  selected,
  saving,
  tags,
  activeTag,
  onToggle,
  onSelect,
  onCreate,
  onUpdate,
  onDelete,
  onRefresh,
  onSubscribe,
  onTag,
}: Calendar_Sidebar_Props) => {
  const { t } = useTranslation('calendar');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const own = calendars.filter((calendar) => !calendar.readOnly);
  const subscriptions = calendars.filter((calendar) => calendar.readOnly);

  const create = async () => {
    if (!name.trim() || saving) return;
    if (await onCreate(name.trim())) {
      setName('');
      setCreating(false);
    }
  };

  const renderEntry = (calendar: CalendarItem) => (
    <div key={calendar.id} className='Calendar_sidebar_entry'>
      <Calendar_Sidebar_Row calendar={calendar} hidden={hidden.includes(calendar.id)} selected={selected === calendar.id} onToggle={onToggle} onSelect={onSelect} />
      {selected === calendar.id && (
        <Calendar_Actions key={calendar.updatedAt} calendar={calendar} calendars={own} saving={saving} onUpdate={onUpdate} onDelete={onDelete} onRefresh={onRefresh} />
      )}
    </div>
  );

  return (
    <aside className='Todos_sidebar Calendar_sidebar'>
      <div className='Todos_sidebar_group'>
        <span className='Todos_sidebar_label'>{t('calendars.title')}</span>
        {calendarsInOrder(own).map(renderEntry)}

        {creating ? (
          <div className='Todos_sidebar_new'>
            <input
              autoFocus
              value={name}
              maxLength={60}
              placeholder={t('calendars.placeholder')}
              aria-label={t('calendars.placeholder')}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void create();
                if (e.key === 'Escape') setCreating(false);
              }}
            />
            <button type='button' onClick={() => void create()} disabled={saving || !name.trim()}>
              {t('calendars.add')}
            </button>
          </div>
        ) : (
          <button type='button' className='Todos_sidebar_add' onClick={() => setCreating(true)}>
            <Icon.Plus />
            <span>{t('calendars.new')}</span>
          </button>
        )}
      </div>

      <div className='Todos_sidebar_group'>
        <span className='Todos_sidebar_label'>{t('subscriptions.title')}</span>
        {subscriptions.map(renderEntry)}
        <Calendar_Subscribe subscriptions={subscriptions} saving={saving} onSubscribe={onSubscribe} />
      </div>

      {(tags.length > 0 || activeTag) && (
        <div className='Todos_sidebar_group'>
          <span className='Todos_sidebar_label'>{t('tags.title')}</span>
          {tags.map((tag) => (
            <button
              key={tag.name}
              type='button'
              className={`Todos_sidebar_item${activeTag === tag.name ? ' active' : ''}`}
              aria-pressed={activeTag === tag.name}
              onClick={() => onTag(activeTag === tag.name ? '' : tag.name)}
            >
              <span>{tag.name}</span>
              <span className='Todos_sidebar_count'>{tag.count}</span>
            </button>
          ))}
          {activeTag && (
            <button type='button' className='Todos_sidebar_add' onClick={() => onTag('')}>
              <Icon.Close />
              <span>{t('tags.clear')}</span>
            </button>
          )}
        </div>
      )}
    </aside>
  );
};

export default Calendar_Sidebar;
