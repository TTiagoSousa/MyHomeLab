import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import i18n from '../../i18n';

export interface InstanceMode {
  standby: boolean;
  restoredAt: string | null;
}

const CHANGED_EVENT = 'instance-mode-changed';

const errorMessage = (error: any) => error.response?.data?.message || error.message || i18n.t('common:errors.generic');

export const useInstanceMode = () => {
  const [mode, setMode] = useState<InstanceMode | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const fetchMode = async () => {
    try {
      const response = await http.get<InstanceMode>(End_Points.Instance_Endpoint(), { withCredentials: true });
      setMode(response.data);
    } catch {
      setMode(null);
    }
  };

  useEffect(() => {
    fetchMode();
    window.addEventListener(CHANGED_EVENT, fetchMode);
    return () => window.removeEventListener(CHANGED_EVENT, fetchMode);
  }, []);

  const changeMode = async (standby: boolean) => {
    setSaving(true);
    setError('');
    try {
      const response = await http.patch<InstanceMode>(
        End_Points.Instance_Endpoint(),
        { standby, confirm: !standby },
        { withCredentials: true },
      );
      setMode(response.data);
      window.dispatchEvent(new Event(CHANGED_EVENT));
      return true;
    } catch (error: any) {
      setError(errorMessage(error));
      return false;
    } finally {
      setSaving(false);
    }
  };

  return { mode, saving, error, changeMode };
};
