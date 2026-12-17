import { useRef, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import type { MailLabelCount } from "./mailTypes";

const BATCH = 120;

export const useMailLabelCounts = () => {
  const [counts, setCounts] = useState<Record<string, MailLabelCount>>({});
  const requested = useRef(new Set<string>());

  const fetchCounts = async (items: { accountId: string; id: string }[]) => {
    const missing = items.filter((item) => !requested.current.has(`${item.accountId}:${item.id}`));
    if (!missing.length) return;
    missing.forEach((item) => requested.current.add(`${item.accountId}:${item.id}`));
    for (let start = 0; start < missing.length; start += BATCH) {
      const batch = missing.slice(start, start + BATCH);
      try {
        const response = await http.get(End_Points.Mail_Label_Counts_Endpoint(), {
          params: { items: batch.map((item) => `${item.accountId}:${item.id}`).join(',') },
          withCredentials: true,
        });
        const fresh = response.data as MailLabelCount[];
        setCounts((current) => ({ ...current, ...Object.fromEntries(fresh.map((count) => [`${count.accountId}:${count.id}`, count])) }));
      } catch {
        batch.forEach((item) => requested.current.delete(`${item.accountId}:${item.id}`));
      }
    }
  };

  const resetCounts = (accountIds?: string[]) => {
    const keep = (key: string) => accountIds && !accountIds.some((id) => key.startsWith(`${id}:`));
    requested.current = new Set([...requested.current].filter(keep));
    setCounts((current) => Object.fromEntries(Object.entries(current).filter(([key]) => keep(key))));
  };

  return { counts, fetchCounts, resetCounts };
};
