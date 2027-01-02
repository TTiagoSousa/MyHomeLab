import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { request } from '../api/client';
import { androidRelease } from '../api/endpoints';
import i18n from '../i18n';
import { appVersion, isNewer } from '../utils/version';
import { prepareSession } from './session';
import { scheduleHealthReminders } from './healthReminders';

export const ALERTS_CHANNEL = 'alerts';

const SEEN_KEY = 'mhl.alerts.seen';
const RELEASE_KEY = 'mhl.alerts.release';
const MAX_SEEN = 300;

interface ActiveNotification {
  id: string;
  title: string;
  message: string;
}

const notify = (title: string, body: string, data: Record<string, string> = {}) =>
  Notifications.scheduleNotificationAsync({
    content: { title, body, data },
    trigger: { channelId: ALERTS_CHANNEL },
  });

const readSeen = async () => {
  const raw = await AsyncStorage.getItem(SEEN_KEY);
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
};

const checkNotifications = async () => {
  const { active } = await request<{ active: ActiveNotification[] }>('GET', '/notifications');
  const seen = await readSeen();
  const fresh = seen === null ? [] : active.filter((item) => !seen.includes(item.id));
  for (const item of fresh.slice(0, 5)) await notify(item.title, item.message.slice(0, 300));
  const kept = [...new Set([...active.map((item) => item.id), ...(seen ?? [])])].slice(0, MAX_SEEN);
  await AsyncStorage.setItem(SEEN_KEY, JSON.stringify(kept));
};

const checkRelease = async () => {
  const release = await androidRelease();
  if (!release.version || !release.downloadUrl || !isNewer(release.version, appVersion())) return;
  if ((await AsyncStorage.getItem(RELEASE_KEY)) === release.version) return;
  const version = release.version.replace(/^v/, '');
  await notify(i18n.t('alerts.releaseTitle'), i18n.t('update.available', { version }), { url: release.downloadUrl });
  await AsyncStorage.setItem(RELEASE_KEY, release.version);
};

export const checkAlerts = async () => {
  if (!(await prepareSession())) return;
  await Promise.allSettled([checkNotifications(), checkRelease(), scheduleHealthReminders()]);
};
