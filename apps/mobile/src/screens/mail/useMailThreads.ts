import { useEffect, useRef, useState } from 'react';
import { errorText } from '../../api/errorText';
import { mailThreads, type MailFilter, type MailThreadItem } from '../../api/mail';

export const threadKey = (accountId: string, threadId: string) => `${accountId}:${threadId}`;

export const useMailThreads = (filter: MailFilter, enabled = true) => {
  const [threads, setThreads] = useState<MailThreadItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [accountErrors, setAccountErrors] = useState<{ accountId: string; message: string }[]>([]);
  const filterKey = JSON.stringify([enabled, filter.accountId, filter.labelId, filter.labelName, filter.q]);
  const currentKey = useRef(filterKey);

  const fetchThreads = async (pull = false) => {
    if (!enabled) return;
    const requestKey = filterKey;
    if (pull) setRefreshing(true);
    else setLoading(true);
    try {
      const page = await mailThreads(filter, null);
      if (requestKey !== currentKey.current) return;
      setThreads(page.items);
      setCursor(page.cursor);
      setAccountErrors(page.errors);
      setError('');
    } catch (failure) {
      if (requestKey !== currentKey.current) return;
      setError(errorText(failure));
    } finally {
      if (requestKey === currentKey.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  const loadMore = async () => {
    if (!enabled || !cursor || loadingMore || loading) return;
    const requestKey = filterKey;
    setLoadingMore(true);
    try {
      const page = await mailThreads(filter, cursor);
      if (requestKey !== currentKey.current) return;
      setThreads((current) => [
        ...current,
        ...page.items.filter((item) => !current.some((known) => known.id === item.id && known.accountId === item.accountId)),
      ]);
      setCursor(page.cursor);
      setAccountErrors(page.errors);
    } catch (failure) {
      if (requestKey === currentKey.current) setError(errorText(failure));
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    currentKey.current = filterKey;
    setThreads([]);
    setCursor(null);
    setError('');
    setAccountErrors([]);
    if (enabled) fetchThreads();
    else setLoading(false);
  }, [filterKey]);

  const patchThreads = (keys: string[], change: (thread: MailThreadItem) => MailThreadItem | null) =>
    setThreads((current) =>
      current.flatMap((thread) => {
        if (!keys.includes(threadKey(thread.accountId, thread.id))) return [thread];
        const next = change(thread);
        return next ? [next] : [];
      }),
    );

  return { threads, loading, refreshing, loadingMore, error, accountErrors, hasMore: Boolean(cursor), fetchThreads, loadMore, patchThreads };
};
