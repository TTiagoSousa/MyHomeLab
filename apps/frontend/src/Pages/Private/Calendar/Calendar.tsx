import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { useCalendars } from '../../../Hooks/Calendar/useCalendars';
import { useCalendarEvents } from '../../../Hooks/Calendar/useCalendarEvents';
import { useCalendarSync } from '../../../Hooks/Calendar/useCalendarSync';
import { useCalendarTags } from '../../../Hooks/Calendar/useCalendarTags';
import { calendarsInOrder, eventColor, type CalendarEvent, type CalendarEventPayload, type CalendarEventTarget } from '../../../Hooks/Calendar/calendarTypes';
import * as Icon from '../../../Imports/icons';
import Calendar_Sidebar from './Calendar_Sidebar';
import Calendar_Quick_Add from './Calendar_Quick_Add';
import Calendar_Month from './Calendar_Month';
import Calendar_Time_Grid from './Calendar_Time_Grid';
import Calendar_List from './Calendar_List';
import Calendar_Detail from './Calendar_Detail';
import Calendar_Detail_Read from './Calendar_Detail_Read';
import Calendar_Day_Panel from './Calendar_Day_Panel';
import Calendar_Sync from './Calendar_Sync';
import { CALENDAR_VIEWS, addDays, dayStartIso, daysBetween, occurrenceKey, periodTitle, shiftAnchor, todayKey, viewRange, type CalendarView } from './calendarDates';
import type { NewEventSeed } from './calendarDraft';
import '../Todos/Todos.scss';
import './Calendar.scss';

const HIDDEN_KEY = 'calendar.hidden';
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const isView = (value: string): value is CalendarView => (CALENDAR_VIEWS as readonly string[]).includes(value);

const readHidden = (): string[] => {
  try {
    const stored = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
};

const Calendar = () => {
  const { t } = useTranslation('calendar');
  const [searchParams, setSearchParams] = useSearchParams();
  const viewParam = searchParams.get('view') ?? '';
  const view: CalendarView = isView(viewParam) ? viewParam : 'month';
  const dateParam = searchParams.get('date') ?? '';
  const anchor = DAY_PATTERN.test(dateParam) ? dateParam : todayKey();
  const syncOpen = searchParams.get('sync') === '1';
  const tag = searchParams.get('tag') ?? '';
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [hidden, setHidden] = useState<string[]>(readHidden);
  const [selectedCalendar, setSelectedCalendar] = useState('');
  const [opened, setOpened] = useState<CalendarEvent | null>(null);
  const [seed, setSeed] = useState<NewEventSeed | null>(null);
  const [pickedDay, setPickedDay] = useState('');
  const today = todayKey();
  const { from, days } = viewRange(view, anchor);
  const dayKeys = daysBetween(from, days);
  const { calendars, saving: savingCalendar, fetchCalendars, createCalendar, updateCalendar, deleteCalendar, subscribeCalendar, refreshCalendar } = useCalendars();
  const { tags, fetchTags } = useCalendarTags();
  const { events, loading, error, savingId, fetchEvents, createEvent, updateEvent, deleteEvent } = useCalendarEvents(
    dayStartIso(from),
    dayStartIso(addDays(from, days)),
    search,
    tag,
  );
  const { overview: syncOverview, busy: syncing, fetchOverview: fetchSync, runNow: runSync } = useCalendarSync();
  const canSyncNow = Boolean(syncOverview?.groups.length);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchText), 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  const setParams = (changes: Record<string, string>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(changes).forEach(([name, value]) => (value ? next.set(name, value) : next.delete(name)));
    setSearchParams(next, { replace: true });
  };

  const toggleCalendar = (id: string) => {
    const next = hidden.includes(id) ? hidden.filter((item) => item !== id) : [...hidden, id];
    setHidden(next);
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
  };

  const visible = events.filter((event) => !hidden.includes(event.calendarId));
  const ordered = calendarsInOrder(calendars);
  const writable = ordered.filter((calendar) => !calendar.readOnly);
  const defaultCalendarId = writable.find((calendar) => !hidden.includes(calendar.id))?.id ?? writable[0]?.id ?? '';
  const colorOf = (event: CalendarEvent) => eventColor(event, calendars.find((calendar) => calendar.id === event.calendarId));
  const calendarName = (calendarId: string) => calendars.find((calendar) => calendar.id === calendarId)?.name ?? '';
  const openEvent = opened
    ? events.find((event) => occurrenceKey(event) === occurrenceKey(opened)) ?? events.find((event) => event.id === opened.id) ?? opened
    : null;
  const selectedKey = openEvent ? occurrenceKey(openEvent) : '';
  const detailOpen = Boolean(openEvent || seed);
  const dayPanelOpen = Boolean(pickedDay && !detailOpen);
  const openReadOnly = Boolean(openEvent && calendars.find((calendar) => calendar.id === openEvent.calendarId)?.readOnly);

  const openFromDay = (event: CalendarEvent) => {
    setSeed(null);
    setOpened(event);
  };

  const openOne = (event: CalendarEvent) => {
    setPickedDay('');
    openFromDay(event);
  };

  const startNewFromDay = (day: string, hour?: number) => {
    if (!defaultCalendarId) return;
    setOpened(null);
    setSeed({ day, hour });
  };

  const startNew = (day: string, hour?: number) => {
    setPickedDay('');
    startNewFromDay(day, hour);
  };

  const backToDay = () => {
    setOpened(null);
    setSeed(null);
  };

  const closeDetail = () => {
    backToDay();
    setPickedDay('');
  };

  const pickDay = (day: string) => {
    backToDay();
    setPickedDay(day);
  };

  const showDay = (day: string) => setParams({ view: 'day', date: day });

  const afterChange = async () => {
    await fetchCalendars();
    await fetchTags();
  };

  const save = async (payload: CalendarEventPayload, target?: CalendarEventTarget) => {
    if (!openEvent) {
      const created = await createEvent(payload);
      if (!created) return false;
      setSeed(null);
      setOpened({ ...created, occurrenceStart: created.startAt, occurrenceEnd: created.endAt });
      await afterChange();
      return true;
    }
    const changed = await updateEvent(target?.id ?? openEvent.id, payload, target?.occurrence);
    if (!changed) return false;
    if (target?.occurrence) setOpened({ ...changed, occurrenceStart: changed.startAt, occurrenceEnd: changed.endAt });
    await afterChange();
    return true;
  };

  const remove = async (target?: CalendarEventTarget) => {
    if (!openEvent) return;
    if (!(await deleteEvent(target?.id ?? openEvent.id, target?.occurrence))) return;
    backToDay();
    await afterChange();
  };

  const quickAdd = async (title: string, day: string, time: string) => {
    if (!defaultCalendarId) return false;
    const times = time
      ? { allDay: false, startAt: new Date(`${day}T${time}`).toISOString(), endAt: new Date(new Date(`${day}T${time}`).getTime() + 3600000).toISOString() }
      : { allDay: true, startAt: day, endAt: addDays(day, 1) };
    const created = await createEvent({ calendarId: defaultCalendarId, title, ...times });
    if (created) await afterChange();
    return Boolean(created);
  };

  const removeCalendar = async (id: string) => {
    if (!(await deleteCalendar(id))) return;
    setSelectedCalendar('');
    if (openEvent?.calendarId === id) backToDay();
    await fetchEvents();
    await fetchTags();
  };

  const refreshSubscription = async (id: string) => {
    if (!(await refreshCalendar(id))) return;
    await fetchEvents();
    await fetchTags();
  };

  const subscribe = async (name: string, url: string) => {
    if (!(await subscribeCalendar({ name, url }))) return false;
    await fetchEvents();
    await fetchTags();
    return true;
  };

  const refresh = () => {
    void fetchEvents();
    void fetchCalendars();
    void fetchTags();
  };

  const syncNow = async () => {
    if (await runSync()) refresh();
  };

  const renderView = () => {
    if (loading) return <p className='Todos_note'>{t('loading')}</p>;
    if (error) return <p className='Todos_note error'>{error}</p>;
    const shared = { today, events: visible, selectedKey, colorOf, onOpen: openOne };
    if (view === 'month') return <Calendar_Month {...shared} days={dayKeys} anchor={anchor} pickedDay={pickedDay} onPickDay={pickDay} onShowDay={showDay} />;
    if (view === 'list') return <Calendar_List {...shared} days={dayKeys} calendarName={calendarName} />;
    return <Calendar_Time_Grid key={view} {...shared} days={dayKeys} onCreate={startNew} onShowDay={showDay} />;
  };

  return (
    <div className={`Todos Calendar${detailOpen || dayPanelOpen ? ' with_detail' : ''}`}>
      <header>
        <div className='Right_Side'>
          <span>{t('title')}</span>
        </div>
        <div className='Left_Side'>
          {canSyncNow && (
            <button type='button' className='Todos_sync_button' onClick={() => void syncNow()} disabled={syncing}>
              <Icon.Refresh />
              <span>{syncing ? t('sync.syncing') : t('sync.syncNow')}</span>
            </button>
          )}
          <button type='button' className='Todos_sync_button' onClick={() => setParams({ sync: '1' })}>
            <Icon.Settings />
            <span>{t('sync.open')}</span>
          </button>
        </div>
      </header>

      {syncOpen && (
        <Calendar_Sync
          onClose={() => {
            setParams({ sync: '' });
            void fetchSync();
          }}
          onSynced={refresh}
        />
      )}

      <div className='Todos_layout'>
        <Calendar_Sidebar
          calendars={calendars}
          hidden={hidden}
          selected={selectedCalendar}
          saving={savingCalendar}
          onToggle={toggleCalendar}
          onSelect={setSelectedCalendar}
          tags={tags}
          activeTag={tag}
          onCreate={async (name) => Boolean(await createCalendar(name))}
          onUpdate={updateCalendar}
          onDelete={removeCalendar}
          onRefresh={refreshSubscription}
          onSubscribe={subscribe}
          onTag={(name) => setParams({ tag: name })}
        />

        <section className='Todos_main Calendar_main'>
          <div className='Calendar_toolbar'>
            <div className='Calendar_nav'>
              <button type='button' className='Calendar_nav_arrow prev' onClick={() => setParams({ date: shiftAnchor(view, anchor, -1) })} aria-label={t('previous')} title={t('previous')}>
                <Icon.Chevron />
              </button>
              <button type='button' className='Calendar_nav_arrow next' onClick={() => setParams({ date: shiftAnchor(view, anchor, 1) })} aria-label={t('next')} title={t('next')}>
                <Icon.Chevron />
              </button>
              <button type='button' className='Calendar_today' onClick={() => setParams({ date: '' })}>
                {t('today')}
              </button>
              <h2>{periodTitle(view, anchor)}</h2>
            </div>
            <div className='Calendar_views' role='group' aria-label={t('viewLabel')}>
              {CALENDAR_VIEWS.map((option) => (
                <button key={option} type='button' className={view === option ? 'active' : ''} aria-pressed={view === option} onClick={() => setParams({ view: option === 'month' ? '' : option })}>
                  {t(`views.${option}`)}
                </button>
              ))}
            </div>
          </div>

          <div className='Todos_toolbar'>
            <label className='Todos_search'>
              <Icon.Search />
              <input type='search' value={searchText} placeholder={t('search')} aria-label={t('search')} onChange={(e) => setSearchText(e.target.value)} />
            </label>
            {tag && (
              <button type='button' className='Calendar_tag_filter' onClick={() => setParams({ tag: '' })} title={t('tags.clear')}>
                <span>{t('tags.filtering', { tag })}</span>
                <Icon.Close />
              </button>
            )}
            <button type='button' className='Calendar_new' onClick={() => startNew(anchor, 9)} disabled={!defaultCalendarId}>
              <Icon.Plus />
              <span>{t('newEvent')}</span>
            </button>
          </div>

          <Calendar_Quick_Add
            placeholder={t('quickAdd', { calendar: calendarName(defaultCalendarId) })}
            disabled={!defaultCalendarId}
            busy={savingId === 'new' && !seed}
            onAdd={quickAdd}
          />

          {renderView()}
        </section>

        {dayPanelOpen && (
          <Calendar_Day_Panel
            day={pickedDay}
            events={visible}
            canCreate={Boolean(defaultCalendarId)}
            colorOf={colorOf}
            calendarName={calendarName}
            onOpen={openFromDay}
            onCreate={(day) => startNewFromDay(day)}
            onClose={closeDetail}
          />
        )}

        {openEvent && openReadOnly && (
          <Calendar_Detail_Read
            key={occurrenceKey(openEvent)}
            event={openEvent}
            calendarName={calendarName(openEvent.calendarId)}
            onBack={pickedDay ? backToDay : undefined}
            onClose={closeDetail}
          />
        )}

        {detailOpen && !openReadOnly && (
          <Calendar_Detail
            key={openEvent ? occurrenceKey(openEvent) : `new-${seed?.day}-${seed?.hour ?? ''}`}
            event={openEvent}
            seed={seed}
            calendars={calendars}
            tags={tags}
            defaultCalendarId={defaultCalendarId}
            saving={openEvent ? savingId === openEvent.id : savingId === 'new'}
            onSave={save}
            onDelete={remove}
            onBack={pickedDay ? backToDay : undefined}
            onClose={closeDetail}
          />
        )}
      </div>
    </div>
  );
};

export default Calendar;
