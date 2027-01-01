import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import i18n from '../../i18n';

export interface GoogleCloudServer {
  key: string;
  name: string;
  url: string;
  service: string;
  enabled: boolean;
  tools: number | null;
  readTools: number | null;
  error: string | null;
}

export type GoogleCloudScope = 'account' | 'project';

export interface GoogleCloudProject {
  projectId: string;
  displayName: string | null;
  state: string | null;
}

export interface GoogleCloudPermissions {
  view: boolean | null;
  enableApis: boolean | null;
  manageIam: boolean | null;
  deleteProject: boolean | null;
  createProjects: boolean | null;
  billing: boolean | null;
}

export interface GoogleCloudSettings {
  servers?: string[];
  scope?: GoogleCloudScope;
  allowDelete?: boolean;
}

export interface GoogleCloudStatus {
  serviceAccount: string;
  scope: GoogleCloudScope;
  allowDelete: boolean;
  project: GoogleCloudProject & { error: string | null };
  projects: GoogleCloudProject[] | null;
  projectsError: string | null;
  permissions: GoogleCloudPermissions;
  servers: GoogleCloudServer[];
  checkedAt: string;
}

const messageOf = (error: any) => error.response?.data?.message || error.message || i18n.t('common:errors.generic');

export const useGoogleCloudStatus = (accountId: string | undefined) => {
  const [status, setStatus] = useState<GoogleCloudStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchStatus = async () => {
    if (!accountId) return;
    setLoading(true);
    try {
      const response = await http.get(End_Points.Connected_Account_Google_Cloud_Status_Endpoint(accountId), { withCredentials: true });
      setStatus(response.data);
      setError('');
    } catch (failure: any) {
      setError(messageOf(failure));
    } finally {
      setLoading(false);
    }
  };

  const saveSettings = async (settings: GoogleCloudSettings) => {
    if (!accountId) return false;
    setLoading(true);
    try {
      const response = await http.patch(End_Points.Connected_Account_Google_Cloud_Endpoint(accountId), settings, { withCredentials: true });
      setStatus(response.data);
      setError('');
      return true;
    } catch (failure: any) {
      setError(messageOf(failure));
      return false;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, [accountId]);

  return { status, loading, error, fetchStatus, saveSettings };
};
