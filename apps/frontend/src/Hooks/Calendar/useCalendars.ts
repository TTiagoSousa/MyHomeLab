import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import i18n from "../../i18n";
import { calendarErrorMessage } from "./calendarErrorMessage";
import type { CalendarItem, CalendarItemPayload, CalendarSubscriptionPayload } from "./calendarTypes";

export const useCalendars = () => {
  const [calendars, setCalendars] = useState<CalendarItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { setAlert } = useAlert();

  const fetchCalendars = async () => {
    try {
      const response = await http.get(End_Points.Calendars_Endpoint(), { withCredentials: true });
      setCalendars(response.data);
    } catch (error: any) {
      setAlert({ open: true, message: calendarErrorMessage(error), type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCalendars();
  }, []);

  const createCalendar = async (name: string, parentId?: string): Promise<CalendarItem | null> => {
    setSaving(true);
    try {
      const response = await http.post(End_Points.Calendars_Endpoint(), { name, ...(parentId ? { parentId } : {}) }, { withCredentials: true });
      await fetchCalendars();
      setAlert({ open: true, message: i18n.t('calendar:alerts.calendarCreated', { name: response.data.name }), type: 'success' });
      return response.data;
    } catch (error: any) {
      setAlert({ open: true, message: calendarErrorMessage(error), type: 'error' });
      return null;
    } finally {
      setSaving(false);
    }
  };

  const updateCalendar = async (id: string, payload: CalendarItemPayload) => {
    setSaving(true);
    try {
      await http.patch(End_Points.Calendar_Endpoint(id), payload, { withCredentials: true });
      await fetchCalendars();
      return true;
    } catch (error: any) {
      setAlert({ open: true, message: calendarErrorMessage(error), type: 'error' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const deleteCalendar = async (id: string) => {
    setSaving(true);
    try {
      await http.delete(End_Points.Calendar_Endpoint(id), { withCredentials: true });
      await fetchCalendars();
      setAlert({ open: true, message: i18n.t('calendar:alerts.calendarDeleted'), type: 'success' });
      return true;
    } catch (error: any) {
      setAlert({ open: true, message: calendarErrorMessage(error), type: 'error' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const subscribeCalendar = async (payload: CalendarSubscriptionPayload): Promise<CalendarItem | null> => {
    setSaving(true);
    try {
      const response = await http.post(End_Points.Calendar_Subscriptions_Endpoint(), payload, { withCredentials: true });
      await fetchCalendars();
      setAlert({ open: true, message: i18n.t('calendar:alerts.subscribed', { name: response.data.name }), type: 'success' });
      return response.data;
    } catch (error: any) {
      setAlert({ open: true, message: calendarErrorMessage(error), type: 'error' });
      return null;
    } finally {
      setSaving(false);
    }
  };

  const refreshCalendar = async (id: string) => {
    setSaving(true);
    try {
      const response = await http.post(End_Points.Calendar_Refresh_Endpoint(id), {}, { withCredentials: true });
      await fetchCalendars();
      if (response.data.fetchError) setAlert({ open: true, message: response.data.fetchError, type: 'error' });
      else setAlert({ open: true, message: i18n.t('calendar:alerts.refreshed', { name: response.data.name }), type: 'success' });
      return true;
    } catch (error: any) {
      setAlert({ open: true, message: calendarErrorMessage(error), type: 'error' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  return { calendars, loading, saving, fetchCalendars, createCalendar, updateCalendar, deleteCalendar, subscribeCalendar, refreshCalendar };
};
