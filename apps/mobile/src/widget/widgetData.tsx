import AsyncStorage from '@react-native-async-storage/async-storage';
import { requestWidgetUpdate } from 'react-native-android-widget';
import { quickShortcuts, type QuickShortcut } from '../api/shortcuts';
import { prepareSession } from '../background/session';
import { todayKey } from '../utils/days';
import ShortcutsWidget, { SHORTCUTS_WIDGET } from './ShortcutsWidget';

const CACHE_KEY = 'mhl.widget.shortcuts';

export const cachedShortcuts = async (): Promise<QuickShortcut[]> => {
  try {
    const parsed = JSON.parse((await AsyncStorage.getItem(CACHE_KEY)) ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const freshShortcuts = async () => {
  if (!(await prepareSession())) return cachedShortcuts();
  try {
    const { shortcuts } = await quickShortcuts(todayKey());
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(shortcuts));
    return shortcuts;
  } catch {
    return cachedShortcuts();
  }
};

export const showOnWidget = async (shortcuts: QuickShortcut[]) => {
  await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(shortcuts));
  await requestWidgetUpdate({ widgetName: SHORTCUTS_WIDGET, renderWidget: () => <ShortcutsWidget shortcuts={shortcuts} /> });
};
