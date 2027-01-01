import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import i18n from "../../i18n";

export type ConnectionProvider = 'GMAIL' | 'OUTLOOK' | 'IMAP' | 'NEXTCLOUD' | 'FORGEJO' | 'TREK' | 'HOME_ASSISTANT' | 'ADGUARD' | 'GOOGLE_TASKS' | 'OPENGYM' | 'GAMETRACKER' | 'IMMICH' | 'PAPERLESS' | 'SOLIDTIME' | 'STIRLING_PDF' | 'GOOGLE_DRIVE' | 'GOOGLE_CALENDAR' | 'PLANE' | 'GITEA_MIRROR' | 'GITHUB' | 'INFISICAL' | 'VAULTWARDEN' | 'POSTGRES' | 'CLICKHOUSE' | 'NGINX_PROXY_MANAGER' | 'COOLIFY' | 'DISPATCHARR' | 'JELLYFIN' | 'TPLINK_ROUTER' | 'CUSTOM_APP' | 'PBS' | 'FRIGATE' | 'ZIGBEE_DONGLE' | 'NETBIRD' | 'RADARR' | 'SONARR' | 'PROWLARR' | 'BAZARR' | 'QBITTORRENT' | 'GOOGLE_CLOUD';

export interface ConnectedAccount {
  id: string;
  userId: string;
  provider: ConnectionProvider;
  emailAddress: string | null;
  displayName: string | null;
  caldavUsername?: string | null;
  caldavHost?: string | null;
  username?: string | null;
  forgejoHost?: string | null;
  appHost?: string | null;
  appBaseUrl?: string | null;
  isAdmin?: boolean;
  tlsFingerprint?: string | null;
  appWorkspace?: string | null;
  appVersion?: string | null;
  appLatestVersion?: string | null;
  appLatestUrl?: string | null;
  appCheckedAt?: string | null;
  serverConnectionId?: string | null;
  guestVmid?: number | null;
  houseId?: string | null;
  roomId?: string | null;
  hostAccountId?: string | null;
  hostResourceUuid?: string | null;
  hostResourceName?: string | null;
  tokenExpiresAt: string | null;
  scopes: string[];
  isActive: boolean;
  lastProposalRunAt: string | null;
  lastRunAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const useConnectedAccounts = (provider?: ConnectionProvider) => {
  const [connectedAccounts, setConnectedAccounts] = useState<ConnectedAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchConnectedAccounts = async () => {
    setLoading(true);
    try {
      const response = await http.get(End_Points.Connected_Account_Endpoint(), {
        params: provider ? { provider } : undefined,
        withCredentials: true,
      });
      setConnectedAccounts(response.data);
      setError('');
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConnectedAccounts();
  }, [provider]);

  return { connectedAccounts, loading, error, fetchConnectedAccounts };
};
