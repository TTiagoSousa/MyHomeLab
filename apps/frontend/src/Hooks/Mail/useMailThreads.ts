import { useEffect, useRef, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { mailErrorMessage } from "./mailErrorMessage";
import type { MailFilter, MailThreadItem } from "./mailTypes";

export const useMailThreads = (filter: MailFilter) => {
  const [threads, setThreads] = useState<MailThreadItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [accountErrors, setAccountErrors] = useState<{ accountId: string; message: string }[]>([]);
  const filterKey = JSON.stringify([filter.accountId, filter.labelId, filter.labelName, filter.q]);
  const currentKey = useRef(filterKey);

  const params = (next?: string | null) => ({
    ...(filter.accountId ? { accountId: filter.accountId } : {}),
    ...(filter.labelName ? { labelName: filter.labelName } : { labelId: filter.labelId || 'INBOX' }),
    ...(filter.q ? { q: filter.q } : {}),
    ...(next ? { cursor: next } : {}),
  });

  const fetchThreads = async () => {
    const requestKey = filterKey;
    setLoading(true);
    try {
      const response = await http.get(End_Points.Mail_Threads_Endpoint(), { params: params(), withCredentials: true });
      if (requestKey !== currentKey.current) return;
      setThreads(response.data.items);
      setCursor(response.data.cursor);
      setAccountErrors(response.data.errors);
      setError('');
    } catch (error: any) {
      if (requestKey !== currentKey.current) return;
      setThreads([]);
      setCursor(null);
      setError(mailErrorMessage(error));
    } finally {
      if (requestKey === currentKey.current) setLoading(false);
    }
  };

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    const requestKey = filterKey;
    setLoadingMore(true);
    try {
      const response = await http.get(End_Points.Mail_Threads_Endpoint(), { params: params(cursor), withCredentials: true });
      if (requestKey !== currentKey.current) return;
      setThreads((current) => [...current, ...response.data.items.filter((item: MailThreadItem) => !current.some((known) => known.id === item.id && known.accountId === item.accountId))]);
      setCursor(response.data.cursor);
      setAccountErrors(response.data.errors);
    } catch (error: any) {
      if (requestKey === currentKey.current) setError(mailErrorMessage(error));
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    currentKey.current = filterKey;
    setThreads([]);
    setCursor(null);
    fetchThreads();
  }, [filter.accountId, filter.labelId, filter.labelName, filter.q]);

  const patchThreads = (keys: string[], change: (thread: MailThreadItem) => MailThreadItem | null) => {
    setThreads((current) =>
      current.flatMap((thread) => {
        if (!keys.includes(`${thread.accountId}:${thread.id}`)) return [thread];
        const next = change(thread);
        return next ? [next] : [];
      }),
    );
  };

  return { threads, loading, loadingMore, error, accountErrors, hasMore: Boolean(cursor), fetchThreads, loadMore, patchThreads };
};
