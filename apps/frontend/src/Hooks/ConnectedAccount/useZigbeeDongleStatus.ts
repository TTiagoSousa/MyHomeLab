import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import i18n from '../../i18n';

export interface ZigbeeDongleNotification {
  text: string;
  at: string | null;
}

export interface ZigbeeDongleDetails {
  name: string | null;
  model: string;
  hostname: string | null;
  esp32Version: string | null;
  esp32Latest: string | null;
  mg24Mode: string | null;
  mg24Firmware: string | null;
  mg24Latest: string | null;
  mg24Sdk: string | null;
  baudrate: number | null;
  ieee: string | null;
  serialConnected: boolean | null;
  haConnected: boolean | null;
  connectedFor: number | null;
  uptime: number | null;
  ip: string | null;
  mac: string | null;
  network: string | null;
  notifications: ZigbeeDongleNotification[];
}

export interface ZigbeeDongleStatus {
  online: boolean;
  loggedIn: boolean;
  passwordRequired: boolean;
  passwordSaved: boolean;
  reachable: { http: boolean; zigbeePort: boolean | null; up: boolean } | null;
  error: string | null;
  checkedAt: string;
  version: string | null;
  dongle: ZigbeeDongleDetails | null;
  raw: unknown;
}

export const useZigbeeDongleStatus = (accountId: string | undefined) => {
  const [status, setStatus] = useState<ZigbeeDongleStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchStatus = async () => {
    if (!accountId) return;
    setLoading(true);
    try {
      const response = await http.get(End_Points.Connected_Account_Zigbee_Dongle_Status_Endpoint(accountId), { withCredentials: true });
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
