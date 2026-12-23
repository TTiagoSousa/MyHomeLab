import { useEffect, useState } from 'react';
import { errorText } from '../../api/errorText';
import { calendarEvents, calendars as fetchCalendarItems, type CalendarEvent, type CalendarItem } from '../../api/planner';

export const useCalendarRange = (from: string, to: string) => {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [calendars, setCalendars] = useState<CalendarItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const fetchEvents = async () => {
    try {
      const [items, all] = await Promise.all([calendarEvents(from, to), fetchCalendarItems()]);
      setEvents(items);
      setCalendars(all);
      setError('');
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    fetchEvents();
  }, [from, to]);

  const refresh = () => {
    setRefreshing(true);
    fetchEvents();
  };

  return { events, calendars, loading, refreshing, error, refresh, reload: fetchEvents };
};
