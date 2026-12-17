import { useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import i18n from '../../i18n';

export const useStirlingMcp = () => {
  const [enabling, setEnabling] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [restartNeeded, setRestartNeeded] = useState(false);
  const [error, setError] = useState('');

  const enableMcp = async (accountId: string) => {
    setEnabling(true);
    try {
      const response = await http.post(End_Points.Connected_Account_Stirling_Mcp_Endpoint(accountId), {}, { withCredentials: true });
      setRestarting(Boolean(response.data?.restarting));
      setRestartNeeded(Boolean(response.data?.restartNeeded));
      setError('');
      return true;
    } catch (error: any) {
      setError(error.response?.data?.message || error.message || i18n.t('common:errors.generic'));
      return false;
    } finally {
      setEnabling(false);
    }
  };

  return { enabling, restarting, restartNeeded, error, enableMcp };
};
