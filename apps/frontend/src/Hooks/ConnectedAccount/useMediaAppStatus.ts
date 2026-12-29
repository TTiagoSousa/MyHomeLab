import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import i18n from '../../i18n';

export interface MediaAppIssue {
  level: 'notice' | 'warning' | 'error';
  source: string;
  message: string;
  url?: string;
}

export interface MediaAppQueueItem {
  title: string;
  status: string;
  progress: number | null;
  timeLeft: string | null;
  error: string | null;
}

export interface MediaAppStatus {
  version: string;
  details: string[];
  items: number;
  missing: number;
  queue: number;
  issues: MediaAppIssue[];
  loggedIn: boolean;
  transfer?: { downloadSpeed: number; uploadSpeed: number; connection: string };
  queueItems: MediaAppQueueItem[];
}

export const useMediaAppStatus = (accountId: string | undefined) => {
  const [status, setStatus] = useState<MediaAppStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchStatus = async () => {
    if (!accountId) return;
    setLoading(true);
    try {
      const response = await http.get(End_Points.Connected_Account_Media_App_Status_Endpoint(accountId), { withCredentials: true });
      setStatus(response.data);
      setError('');
    } catch (error: any) {
      setError(error.response?.data?.message || error.message || i18n.t('common:errors.generic'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, [accountId]);

  return { status, loading, error, fetchStatus };
};
