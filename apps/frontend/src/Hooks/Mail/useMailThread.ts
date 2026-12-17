import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { mailErrorMessage } from "./mailErrorMessage";
import type { MailThread } from "./mailTypes";

export const useMailThread = (accountId: string, threadId: string) => {
  const [thread, setThread] = useState<MailThread | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchThread = async () => {
    if (!accountId || !threadId) {
      setThread(null);
      return;
    }
    setLoading(true);
    try {
      const response = await http.get(End_Points.Mail_Thread_Endpoint(accountId, threadId), { withCredentials: true });
      setThread(response.data);
      setError('');
    } catch (error: any) {
      setThread(null);
      setError(mailErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchThread();
  }, [accountId, threadId]);

  return { thread, loading, error, fetchThread };
};
