import { useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import i18n from "../../i18n";
import { useAlert } from "../../Contexts/Alert_Context";
import { BASE_URL } from "../../config/urls";
import type { GoogleCloudScope } from "./useGoogleCloudStatus";

interface AppLocationPayload {
  serverConnectionId?: string;
  guestVmid?: number;
}

export interface CreateForgejoAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  token: string;
}

export interface CreateOpenGymAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  code: string;
}

export interface CreateGameTrackerAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  token: string;
}

export interface CreateImmichAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  apiKey: string;
}

export interface CreatePaperlessAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  token: string;
}

export interface CreatePlaneAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  apiKey: string;
  workspace: string;
}

export interface CreateGithubAccountPayload {
  displayName?: string;
  token: string;
}

export interface CreateGiteaMirrorAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  apiKey: string;
}

export interface CreateMediaAppAccountPayload extends AppLocationPayload {
  kind: 'RADARR' | 'SONARR' | 'PROWLARR' | 'BAZARR' | 'QBITTORRENT';
  displayName?: string;
  baseUrl: string;
  apiKey?: string;
  username?: string;
  password?: string;
}

export interface CreateJellyfinAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  apiKey: string;
}

export interface CreateDispatcharrAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  apiKey: string;
}

export interface CreateFrigateAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  username?: string;
  password?: string;
}

export interface CreatePbsAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  tokenId: string;
  tokenSecret: string;
  fingerprint?: string;
}

export interface CreateCoolifyAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  apiToken: string;
}

export interface CreateNginxProxyManagerAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  email: string;
  password: string;
}

export interface CreateTplinkRouterAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  username?: string;
  password: string;
  houseId?: string;
  roomId?: string;
}

export interface CreateNetbirdAccountPayload {
  displayName?: string;
  baseUrl?: string;
  token: string;
  houseId?: string;
  roomId?: string;
}

export interface CreateGoogleCloudAccountPayload {
  displayName?: string;
  projectId?: string;
  serviceAccount: string;
  servers?: string[];
  scope?: GoogleCloudScope;
  allowDelete?: boolean;
}

export interface CreateZigbeeDongleAccountPayload {
  displayName?: string;
  baseUrl: string;
  password?: string;
  houseId?: string;
  roomId?: string;
}

export interface CreateClickHouseAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  username: string;
  password?: string;
}

export interface CreatePostgresAccountPayload extends AppLocationPayload {
  displayName?: string;
  host: string;
  port?: number;
  database?: string;
  username: string;
  password: string;
  ssl?: 'off' | 'on' | 'no-verify';
}

export interface CreateVaultwardenAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  adminToken: string;
}

export interface CreateInfisicalAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  clientId: string;
  clientSecret: string;
}

export interface CreateCustomAppAccountPayload extends AppLocationPayload {
  displayName: string;
  baseUrl: string;
  hostAccountId?: string;
  hostResourceUuid?: string;
  hostResourceName?: string;
}

export interface CreateStirlingAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  apiKey: string;
}

export interface CreateSolidtimeAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  token: string;
  organization?: string;
}

export interface CreateTrekAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  email: string;
  password: string;
  mcpClientId?: string;
  mcpClientSecret?: string;
}

export interface CreateHomeAssistantAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  token: string;
}

export interface CreateAdguardAccountPayload extends AppLocationPayload {
  displayName?: string;
  baseUrl: string;
  username: string;
  password: string;
}

export interface CreateNextcloudAccountPayload extends AppLocationPayload {
  displayName?: string;
  caldavUrl: string;
  caldavUsername: string;
  caldavPassword: string;
}

export interface Account_Location_Update {
  serverConnectionId?: string | null;
  guestVmid?: number | null;
  houseId?: string | null;
  roomId?: string | null;
  hostAccountId?: string | null;
  hostResourceUuid?: string | null;
  hostResourceName?: string | null;
}

export const useConnectedAccount = () => {
  const [loading, setLoading] = useState(false);
  const { setAlert } = useAlert();

  const connectGoogleAccount = () => {
    window.location.href = `${BASE_URL}${End_Points.Connected_Account_Google_Connect_Endpoint()}`;
  };

  const connectGoogleTasksAccount = () => {
    window.location.href = `${BASE_URL}${End_Points.Connected_Account_Google_Tasks_Connect_Endpoint()}`;
  };

  const connectGoogleDriveAccount = () => {
    window.location.href = `${BASE_URL}${End_Points.Connected_Account_Google_Drive_Connect_Endpoint()}`;
  };

  const connectGoogleCalendarAccount = () => {
    window.location.href = `${BASE_URL}${End_Points.Connected_Account_Google_Calendar_Connect_Endpoint()}`;
  };

  const createNextcloudAccount = async (data: CreateNextcloudAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Nextcloud_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.nextcloudConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createForgejoAccount = async (data: CreateForgejoAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Forgejo_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.forgejoConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createOpenGymAccount = async (data: CreateOpenGymAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_OpenGym_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.openGymConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createGameTrackerAccount = async (data: CreateGameTrackerAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_GameTracker_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.gameTrackerConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createImmichAccount = async (data: CreateImmichAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Immich_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.immichConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createPaperlessAccount = async (data: CreatePaperlessAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Paperless_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.paperlessConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createPlaneAccount = async (data: CreatePlaneAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Plane_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.planeConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createGiteaMirrorAccount = async (data: CreateGiteaMirrorAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Gitea_Mirror_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.giteaMirrorConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createGithubAccount = async (data: CreateGithubAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Github_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.githubConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createMediaAppAccount = async (data: CreateMediaAppAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Media_App_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.mediaAppConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createJellyfinAccount = async (data: CreateJellyfinAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Jellyfin_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.jellyfinConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createFrigateAccount = async (data: CreateFrigateAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Frigate_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.frigateConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createDispatcharrAccount = async (data: CreateDispatcharrAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Dispatcharr_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.dispatcharrConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createPbsAccount = async (data: CreatePbsAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Pbs_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.pbsConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createCoolifyAccount = async (data: CreateCoolifyAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Coolify_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.coolifyConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createNginxProxyManagerAccount = async (data: CreateNginxProxyManagerAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Nginx_Proxy_Manager_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.nginxProxyManagerConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createTplinkRouterAccount = async (data: CreateTplinkRouterAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Tplink_Router_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.tplinkRouterConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createNetbirdAccount = async (data: CreateNetbirdAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Netbird_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.netbirdConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createGoogleCloudAccount = async (data: CreateGoogleCloudAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Google_Cloud_Create_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.googleCloudConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createZigbeeDongleAccount = async (data: CreateZigbeeDongleAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Zigbee_Dongle_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.zigbeeDongleConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createClickHouseAccount = async (data: CreateClickHouseAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_ClickHouse_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.clickhouseConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createPostgresAccount = async (data: CreatePostgresAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Postgres_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.postgresConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createVaultwardenAccount = async (data: CreateVaultwardenAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Vaultwarden_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.vaultwardenConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createInfisicalAccount = async (data: CreateInfisicalAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Infisical_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.infisicalConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createCustomAppAccount = async (data: CreateCustomAppAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Custom_App_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.customAppConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createStirlingAccount = async (data: CreateStirlingAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Stirling_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.stirlingConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createSolidtimeAccount = async (data: CreateSolidtimeAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Solidtime_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.solidtimeConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createHomeAssistantAccount = async (data: CreateHomeAssistantAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Home_Assistant_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.homeAssistantConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createAdguardAccount = async (data: CreateAdguardAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Adguard_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.adguardConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const createTrekAccount = async (data: CreateTrekAccountPayload) => {
    setLoading(true);
    try {
      await http.post(End_Points.Connected_Account_Trek_Endpoint(), data, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.trekConnected'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const deleteConnectedAccount = async (id: string) => {
    setLoading(true);
    try {
      await http.delete(End_Points.Connected_Account_By_Id_Endpoint(id), { withCredentials: true });
      setAlert({ open: true, message: i18n.t('email:alerts.accountRemoved'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const updateCustomApp = async (id: string, changes: { displayName: string; baseUrl: string }) => {
    setLoading(true);
    try {
      await http.patch(End_Points.Connected_Account_By_Id_Endpoint(id), changes, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.customAppSaved'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const updateLocation = async (id: string, location: Account_Location_Update) => {
    setLoading(true);
    try {
      await http.patch(End_Points.Connected_Account_By_Id_Endpoint(id), location, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('addons:alerts.locationSaved'), type: 'success' });
      return true;
    } catch (error: any) {
      const msg = error.response?.data?.message || error.message || i18n.t('common:errors.generic');
      setAlert({ open: true, message: msg, type: 'error' });
      return false;
    } finally {
      setLoading(false);
    }
  };

  return {
    connectGoogleAccount,
    updateCustomApp, updateLocation,
    createNextcloudAccount,
    createForgejoAccount,
    createOpenGymAccount,
    createGameTrackerAccount,
    createImmichAccount,
    createPaperlessAccount,
    createCustomAppAccount,
    createStirlingAccount,
    createPlaneAccount,
    createGiteaMirrorAccount,
    createGithubAccount,
    createInfisicalAccount,
    createVaultwardenAccount,
    createPostgresAccount,
    createClickHouseAccount,
    createNginxProxyManagerAccount,
    createTplinkRouterAccount,
    createZigbeeDongleAccount,
    createNetbirdAccount,
    createGoogleCloudAccount,
    createCoolifyAccount,
    createPbsAccount,
    createDispatcharrAccount,
    createFrigateAccount,
    createJellyfinAccount,
    createMediaAppAccount,
    createSolidtimeAccount,
    createTrekAccount,
    createHomeAssistantAccount,
    createAdguardAccount,
    deleteConnectedAccount,
    connectGoogleTasksAccount,
    connectGoogleDriveAccount,
    connectGoogleCalendarAccount,
    loading,
  };
};
