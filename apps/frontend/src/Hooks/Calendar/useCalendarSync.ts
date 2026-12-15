import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import i18n from "../../i18n";
import { calendarErrorMessage } from "./calendarErrorMessage";

export const CALENDAR_SYNC_INTERVALS = [5, 15, 30, 60, 360, 720, 1440];

export type CalendarSyncScope = 'ALL' | 'LISTS';

export interface CalendarSyncLink {
  id: string;
  calendarId: string;
  accountId: string;
  remoteListName: string;
  lastSyncAt: string | null;
  lastError: string | null;
  events: number;
}

export interface CalendarSyncAccount {
  id: string;
  provider: 'GOOGLE_CALENDAR' | 'NEXTCLOUD';
  emailAddress: string | null;
  label: string;
  isActive: boolean;
}

export interface CalendarSyncOverview {
  enabled: boolean;
  intervalMinutes: number;
  lastRunAt: string | null;
  running: boolean;
  calendars: { id: string; name: string; color: string | null }[];
  accounts: CalendarSyncAccount[];
  groups: CalendarSyncGroup[];
}

export interface CalendarSyncGroup {
  id: string;
  name: string;
  scope: CalendarSyncScope;
  listNames: string[];
  accountIds: string[];
  lastError: string | null;
  links: CalendarSyncLink[];
}

export interface RemoteCalendar {
  id: string;
  title: string;
}

export interface CalendarSyncGroupPayload {
  name: string;
  scope: CalendarSyncScope;
  listNames: string[];
  accountIds: string[];
}

export const useCalendarSync = () => {
  const [overview, setOverview] = useState<CalendarSyncOverview | null>(null);
  const [remoteLists, setRemoteLists] = useState<Record<string, RemoteCalendar[]>>({});
  const [busy, setBusy] = useState(false);
  const { setAlert } = useAlert();

  const fail = (error: any) => setAlert({ open: true, message: calendarErrorMessage(error), type: 'error' });

  const fetchRemoteLists = async (accountId: string) => {
    try {
      const response = await http.get(End_Points.Calendar_Sync_Remote_Lists_Endpoint(accountId), { withCredentials: true });
      setRemoteLists((current) => ({ ...current, [accountId]: response.data }));
    } catch (error: any) {
      setRemoteLists((current) => ({ ...current, [accountId]: [] }));
      fail(error);
    }
  };

  const fetchOverview = async () => {
    try {
      const response = await http.get(End_Points.Calendar_Sync_Endpoint(), { withCredentials: true });
      setOverview(response.data);
    } catch (error: any) {
      fail(error);
    }
  };

  useEffect(() => {
    fetchOverview();
  }, []);

  const send = async (request: () => Promise<{ data: CalendarSyncOverview }>, success?: string) => {
    setBusy(true);
    try {
      const response = await request();
      setOverview(response.data);
      if (success) setAlert({ open: true, message: success, type: 'success' });
      return true;
    } catch (error: any) {
      fail(error);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveSetting = (setting: { enabled?: boolean; intervalMinutes?: number }) =>
    send(() => http.put(End_Points.Calendar_Sync_Setting_Endpoint(), setting, { withCredentials: true }));

  const runNow = () =>
    send(() => http.post(End_Points.Calendar_Sync_Run_Endpoint(), {}, { withCredentials: true }), i18n.t('calendar:sync.alerts.synced'));

  const saveGroup = (group: CalendarSyncGroupPayload, id?: string) =>
    send(
      () =>
        id
          ? http.put(End_Points.Calendar_Sync_Group_Endpoint(id), group, { withCredentials: true })
          : http.post(End_Points.Calendar_Sync_Groups_Endpoint(), group, { withCredentials: true }),
      i18n.t('calendar:sync.alerts.saved'),
    );

  const removeGroup = (id: string) =>
    send(() => http.delete(End_Points.Calendar_Sync_Group_Endpoint(id), { withCredentials: true }), i18n.t('calendar:sync.alerts.unlinked'));

  return { overview, remoteLists, busy, fetchOverview, fetchRemoteLists, saveSetting, runNow, saveGroup, removeGroup };
};
