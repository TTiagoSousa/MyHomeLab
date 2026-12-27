import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../api/errorText';
import { quickShortcuts, reorderShortcuts, type QuickShortcut, type ShortcutsReply } from '../../api/shortcuts';
import { useNotice } from '../../context/NoticeContext';
import { todayKey } from '../../utils/days';
import { showOnWidget } from '../../widget/widgetData';
import { logShortcut, type ShortcutInput, type Undo } from './logShortcut';
import { shortcutTitle } from './shortcutLook';

const asksValue = (shortcut: QuickShortcut) => shortcut.kind === 'WEIGHT' || shortcut.kind === 'MOOD';

export const useShortcuts = () => {
  const { t } = useTranslation();
  const { notify } = useNotice();
  const [reply, setReply] = useState<ShortcutsReply | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [asking, setAsking] = useState<QuickShortcut | null>(null);

  const fetchShortcuts = async () => {
    try {
      const next = await quickShortcuts(todayKey());
      setReply(next);
      setError('');
      showOnWidget(next.shortcuts).catch(() => undefined);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchShortcuts();
  }, []);

  const refresh = () => {
    setRefreshing(true);
    fetchShortcuts();
  };

  const undoLog = async (undo: Undo) => {
    try {
      await undo();
      notify(t('shortcuts.undone'));
      fetchShortcuts();
    } catch (failure) {
      notify(errorText(failure), 'error');
    }
  };

  const run = async (shortcut: QuickShortcut, input: ShortcutInput = {}) => {
    setBusyId(shortcut.id);
    try {
      const undo = await logShortcut(shortcut, todayKey(), input, reply?.mood ?? null);
      notify(t('shortcuts.logged', { name: shortcutTitle(shortcut) }), 'success', {
        label: t('shortcuts.undo'),
        onPress: () => undoLog(undo),
      });
      fetchShortcuts();
    } catch (failure) {
      notify(errorText(failure), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const press = (shortcut: QuickShortcut) => {
    if (busyId) return;
    if (asksValue(shortcut)) setAsking(shortcut);
    else run(shortcut);
  };

  const answer = (input: ShortcutInput) => {
    const shortcut = asking;
    setAsking(null);
    if (shortcut) run(shortcut, input);
  };

  const move = async (id: string, step: number) => {
    const list = reply?.shortcuts ?? [];
    const from = list.findIndex((shortcut) => shortcut.id === id);
    const to = from + step;
    if (from < 0 || to < 0 || to >= list.length) return;
    const ordered = [...list];
    const [moved] = ordered.splice(from, 1);
    ordered.splice(to, 0, moved);
    setReply((current) => (current ? { ...current, shortcuts: ordered } : current));
    try {
      await reorderShortcuts(ordered.map((shortcut) => shortcut.id));
    } catch (failure) {
      notify(errorText(failure), 'error');
      fetchShortcuts();
    }
  };

  return {
    reply,
    shortcuts: reply?.shortcuts ?? [],
    loading,
    refreshing,
    error,
    busyId,
    asking,
    fetchShortcuts,
    refresh,
    press,
    answer,
    move,
    cancelAsk: () => setAsking(null),
  };
};
