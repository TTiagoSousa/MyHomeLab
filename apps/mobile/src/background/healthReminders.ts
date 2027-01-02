import * as Notifications from 'expo-notifications';
import { request } from '../api/client';
import i18n from '../i18n';

export const HEALTH_CHANNEL = 'health';
export const DOSE_CATEGORY = 'health-dose';

const AHEAD_DAYS = 2;
const SNOOZE_MINUTES = 15;

interface AgendaItem {
  key: string;
  kind: 'DOSE' | 'APPOINTMENT' | 'FOLLOW_UP' | 'VACCINE' | 'LENS' | 'STOCK';
  notifyAt: string;
  at: string | null;
  moment: 'NOW' | 'DAY_BEFORE' | 'SOON' | 'TWO_WEEKS';
  title: string;
  medicationId?: string;
  scheduledAt?: string;
  doseAmount?: number | null;
  doseUnit?: string | null;
  place?: string | null;
}

const clockOf = (instant: string) =>
  new Date(instant).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });

const contentOf = (item: AgendaItem): Notifications.NotificationContentInput => {
  if (item.kind === 'DOSE') {
    const dose = item.doseAmount != null ? `${item.doseAmount} ${item.doseUnit ?? ''}`.trim() : '';
    return {
      title: item.title,
      body: [i18n.t('health.doseAt', { time: clockOf(item.at!) }), dose].filter(Boolean).join(' · '),
      categoryIdentifier: DOSE_CATEGORY,
      data: { health: item.key, medicationId: item.medicationId!, scheduledAt: item.scheduledAt! },
    };
  }
  return {
    title: i18n.t(item.key.startsWith('exam:') ? 'health.examSoon' : 'health.appointmentSoon', { time: clockOf(item.at!) }),
    body: [item.title, item.place].filter(Boolean).join(' · '),
    data: { health: item.key },
  };
};

const wanted = (item: AgendaItem) => item.kind === 'DOSE' || (item.kind === 'APPOINTMENT' && item.moment === 'SOON');

export const setupHealthNotifications = async () => {
  await Notifications.setNotificationChannelAsync(HEALTH_CHANNEL, {
    name: i18n.t('health.channel'),
    importance: Notifications.AndroidImportance.MAX,
  });
  await Notifications.setNotificationCategoryAsync(DOSE_CATEGORY, [
    { identifier: 'take', buttonTitle: i18n.t('health.take'), options: { opensAppToForeground: true } },
    { identifier: 'snooze', buttonTitle: i18n.t('health.snooze', { count: SNOOZE_MINUTES }), options: { opensAppToForeground: true } },
    { identifier: 'skip', buttonTitle: i18n.t('health.skip'), options: { opensAppToForeground: true } },
  ]);
};

export const scheduleHealthReminders = async () => {
  const { items } = await request<{ items: AgendaItem[] }>('GET', `/health/agenda?days=${AHEAD_DAYS}`);
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const notification of scheduled) {
    const data = notification.content.data ?? {};
    if (typeof data.health === 'string' && !data.snoozed) {
      await Notifications.cancelScheduledNotificationAsync(notification.identifier);
    }
  }
  const snoozed = new Set(
    scheduled.map((notification) => notification.content.data?.health).filter((key) => typeof key === 'string'),
  );
  for (const item of items.filter(wanted)) {
    if (snoozed.has(item.key)) continue;
    await Notifications.scheduleNotificationAsync({
      content: contentOf(item),
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(item.notifyAt), channelId: HEALTH_CHANNEL },
    });
  }
};

export const answerDoseNotification = async (response: Notifications.NotificationResponse) => {
  const { content, identifier } = response.notification.request;
  const data = content.data ?? {};
  if (typeof data.medicationId !== 'string' || typeof data.scheduledAt !== 'string') return false;
  const action = response.actionIdentifier;
  if (action !== 'take' && action !== 'skip' && action !== 'snooze') return false;
  await Notifications.dismissNotificationAsync(identifier).catch(() => undefined);
  if (action === 'snooze') {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: content.title ?? undefined,
        body: content.body ?? undefined,
        categoryIdentifier: DOSE_CATEGORY,
        data: { ...data, snoozed: 'true' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(Date.now() + SNOOZE_MINUTES * 60_000),
        channelId: HEALTH_CHANNEL,
      },
    });
    return true;
  }
  await request('POST', `/health/medications/${data.medicationId}/doses`, {
    status: action === 'take' ? 'TAKEN' : 'SKIPPED',
    scheduledAt: data.scheduledAt,
  });
  return true;
};
