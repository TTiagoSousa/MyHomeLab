import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import i18n from '../../i18n';

export interface GithubRateLimit {
  limit: number;
  remaining: number;
  used: number;
  resetAt: string;
}

export interface GithubStatus {
  login: string;
  name: string | null;
  avatarUrl: string | null;
  htmlUrl: string | null;
  scopes: string[] | null;
  tokenExpiresAt: string | null;
  rateLimit: GithubRateLimit | null;
}

export const useGithubStatus = (accountId: string | undefined) => {
  const [status, setStatus] = useState<GithubStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchStatus = async () => {
    if (!accountId) return;
    setLoading(true);
    try {
      const response = await http.get(End_Points.Connected_Account_Github_Status_Endpoint(accountId), { withCredentials: true });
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
