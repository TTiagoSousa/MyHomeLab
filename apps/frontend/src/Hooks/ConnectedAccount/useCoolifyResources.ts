import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import i18n from '../../i18n';

export interface CoolifyResourceOption {
  uuid: string;
  name: string;
  kind: 'application' | 'service' | 'database';
}

export const useCoolifyResources = (accountId: string | null) => {
  const [resources, setResources] = useState<CoolifyResourceOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchResources = async () => {
    setResources([]);
    setError('');
    if (!accountId) return;
    setLoading(true);
    try {
      const response = await http.get<CoolifyResourceOption[]>(End_Points.Connected_Account_Coolify_Resources_Endpoint(accountId), { withCredentials: true });
      setResources(response.data);
    } catch (error: any) {
      setError(error.response?.data?.message || error.message || i18n.t('common:errors.generic'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchResources();
  }, [accountId]);

  return { resources, loading, error };
};
