import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { quickShortcuts } from '../api/shortcuts';
import { prepareSession } from '../background/session';
import { logShortcut } from '../screens/shortcuts/logShortcut';
import { todayKey } from '../utils/days';
import ShortcutsWidget, { RUN_SHORTCUT, SHORTCUTS_WIDGET, asksValue } from './ShortcutsWidget';
import { cachedShortcuts, freshShortcuts } from './widgetData';

const runFromWidget = async (id: unknown) => {
  if (typeof id !== 'string' || !(await prepareSession())) return;
  const reply = await quickShortcuts(todayKey());
  const shortcut = reply.shortcuts.find((item) => item.id === id);
  if (!shortcut || asksValue(shortcut)) return;
  await logShortcut(shortcut, todayKey(), {}, reply.mood);
};

export const widgetTaskHandler = async ({ widgetInfo, widgetAction, clickAction, clickActionData, renderWidget }: WidgetTaskHandlerProps) => {
  if (widgetInfo.widgetName !== SHORTCUTS_WIDGET || widgetAction === 'WIDGET_DELETED') return;
  if (widgetAction === 'WIDGET_CLICK' && clickAction === RUN_SHORTCUT) {
    await runFromWidget(clickActionData?.id).catch(() => undefined);
  }
  if (widgetAction === 'WIDGET_RESIZED') {
    renderWidget(<ShortcutsWidget shortcuts={await cachedShortcuts()} />);
    return;
  }
  renderWidget(<ShortcutsWidget shortcuts={await freshShortcuts()} />);
};
