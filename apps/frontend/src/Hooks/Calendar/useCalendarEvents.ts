import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import { calendarErrorMessage } from "./calendarErrorMessage";
import type { CalendarEvent, CalendarEventPayload } from "./calendarTypes";

export const useCalendarEvents = (from: string, to: string, search = '', tag = '') => {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingId, setSavingId] = useState('');
  const { setAlert } = useAlert();

  const fetchEvents = async () => {
    try {
      const params = { from, to, ...(search.trim() ? { search: search.trim() } : {}), ...(tag ? { tag } : {}) };
      const response = await http.get(End_Points.Calendar_Events_Endpoint(), { params, withCredentials: true });
      setEvents(response.data);
      setError('');
    } catch (error: any) {
      setError(calendarErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEvents();
  }, [from, to, search, tag]);

  const createEvent = async (payload: CalendarEventPayload): Promise<CalendarEvent | null> => {
    setSavingId('new');
    try {
      const response = await http.post(End_Points.Calendar_Events_Endpoint(), payload, { withCredentials: true });
      await fetchEvents();
      return response.data;
    } catch (error: any) {
      setAlert({ open: true, message: calendarErrorMessage(error), type: 'error' });
      return null;
    } finally {
      setSavingId('');
    }
  };

  const updateEvent = async (id: string, payload: CalendarEventPayload, occurrence?: string): Promise<CalendarEvent | null> => {
    setSavingId(id);
    try {
      const response = await http.patch(End_Points.Calendar_Event_Endpoint(id), payload, { params: occurrence ? { occurrence } : {}, withCredentials: true });
      await fetchEvents();
      return response.data;
    } catch (error: any) {
      setAlert({ open: true, message: calendarErrorMessage(error), type: 'error' });
      return null;
    } finally {
      setSavingId('');
    }
  };

  const deleteEvent = async (id: string, occurrence?: string) => {
    setSavingId(id);
    try {
      await http.delete(End_Points.Calendar_Event_Endpoint(id), { params: occurrence ? { occurrence } : {}, withCredentials: true });
      await fetchEvents();
      return true;
    } catch (error: any) {
      setAlert({ open: true, message: calendarErrorMessage(error), type: 'error' });
      return false;
    } finally {
      setSavingId('');
    }
  };

  return { events, loading, error, savingId, fetchEvents, createEvent, updateEvent, deleteEvent };
};
