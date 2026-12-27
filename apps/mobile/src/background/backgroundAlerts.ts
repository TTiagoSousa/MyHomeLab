import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Linking } from 'react-native';
import i18n from '../i18n';
import { freshShortcuts, showOnWidget } from '../widget/widgetData';
import { ALERTS_CHANNEL, checkAlerts } from './alerts';

const ALERTS_TASK = 'mhl-alerts';
const EVERY_MINUTES = 15;

TaskManager.defineTask(ALERTS_TASK, async () => {
  try {
    await checkAlerts();
    await showOnWidget(await freshShortcuts()).catch(() => undefined);
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

Notifications.addNotificationResponseReceivedListener((response) => {
  const url = response.notification.request.content.data?.url;
  if (typeof url === 'string' && url.startsWith('https://')) Linking.openURL(url);
});

export const startBackgroundAlerts = async () => {
  await Notifications.setNotificationChannelAsync(ALERTS_CHANNEL, {
    name: i18n.t('alerts.channel'),
    importance: Notifications.AndroidImportance.HIGH,
  });
  const permission = await Notifications.getPermissionsAsync();
  const granted = permission.granted || (permission.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
  if (!granted) return;
  if (!(await TaskManager.isTaskRegisteredAsync(ALERTS_TASK))) {
    await BackgroundTask.registerTaskAsync(ALERTS_TASK, { minimumInterval: EVERY_MINUTES });
  }
  await checkAlerts();
};

export const stopBackgroundAlerts = async () => {
  if (await TaskManager.isTaskRegisteredAsync(ALERTS_TASK)) await BackgroundTask.unregisterTaskAsync(ALERTS_TASK);
};
