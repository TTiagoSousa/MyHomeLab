import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import i18n from '../../i18n';

export interface NetbirdPeer {
  id: string;
  name: string;
  hostname: string | null;
  ip: string;
  connected: boolean;
  lastSeen: string | null;
  os: string | null;
  version: string | null;
  groups: string[];
  sshEnabled: boolean;
  loginExpirationEnabled: boolean;
  loginExpired: boolean;
  approvalRequired: boolean;
}

export interface NetbirdGroup {
  id: string;
  name: string;
  peers: number;
  resources: number;
}

export interface NetbirdPolicy {
  id: string;
  name: string;
  enabled: boolean;
  rules: number;
  description: string;
}

export interface NetbirdRoute {
  id: string;
  networkId: string;
  description: string;
  target: string;
  enabled: boolean;
  via: string;
  groups: string[];
}

export interface NetbirdNetwork {
  id: string;
  name: string;
  description: string;
  resources: number;
  routers: number;
  routingPeers: number;
}

export interface NetbirdStatus {
  checkedAt: string;
  user: { name: string | null; email: string | null; role: string | null; serviceUser: boolean } | null;
  account: {
    id: string;
    domain: string | null;
    dnsDomain: string | null;
    networkRange: string | null;
    peerLoginExpirationEnabled: boolean;
    peerLoginExpirationHours: number | null;
    peerInactivityExpirationEnabled: boolean;
    peerApprovalEnabled: boolean | null;
  };
  peers: NetbirdPeer[];
  peersOnline: number;
  groups: NetbirdGroup[];
  policies: NetbirdPolicy[];
  routes: NetbirdRoute[];
  networks: NetbirdNetwork[];
  nameserverGroups: number;
  setupKeys: number;
}

export const useNetbirdStatus = (accountId: string | undefined) => {
  const [status, setStatus] = useState<NetbirdStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchStatus = async () => {
    if (!accountId) return;
    setLoading(true);
    try {
      const response = await http.get(End_Points.Connected_Account_Netbird_Status_Endpoint(accountId), { withCredentials: true });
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
