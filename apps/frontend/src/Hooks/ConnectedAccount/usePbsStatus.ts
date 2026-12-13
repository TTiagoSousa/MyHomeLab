import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import i18n from '../../i18n';

export interface PbsDatastore {
  name: string;
  total: number | null;
  used: number | null;
  avail: number | null;
  error: string | null;
}

export interface PbsStatus {
  version: string;
  release: string | null;
  tokenId: string;
  datastores: PbsDatastore[];
  node: { uptime: number | null; cpu: number | null; memory: { used: number; total: number } | null } | null;
  checkedAt: string | null;
}

export const usePbsStatus = (accountId: string | undefined) => {
  const [status, setStatus] = useState<PbsStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchStatus = async () => {
    if (!accountId) return;
    setLoading(true);
    try {
      const response = await http.get(End_Points.Connected_Account_Pbs_Status_Endpoint(accountId), { withCredentials: true });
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
