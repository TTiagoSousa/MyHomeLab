import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { BASE_URL } from "../../config/urls";
import { useAlert } from "../../Contexts/Alert_Context";
import i18n from "../../i18n";

export interface App_Mcp_Status {
  available: boolean;
  configured: boolean;
  connected: boolean;
  scopes: string[];
  toolCount: number | null;
  checkedAt: string | null;
  lastError: string | null;
  connectedAt: string | null;
  servers: { key: string; name: string; state: 'on' | 'error' | 'missing' }[];
}

const errorMessage = (error: any) => error?.response?.data?.message || error?.message || i18n.t('common:errors.generic');

export const useAppMcp = (accountId: string | undefined) => {
  const [mcp, setMcp] = useState<App_Mcp_Status | null>(null);
  const [checking, setChecking] = useState(false);
  const [removing, setRemoving] = useState(false);
  const { setAlert } = useAlert();

  const fetchMcp = async () => {
    if (!accountId) return;
    try {
      const response = await http.get<App_Mcp_Status>(End_Points.Connected_Account_Mcp_Endpoint(accountId), { withCredentials: true });
      setMcp(response.data);
    } catch {
      setMcp(null);
    }
  };

  useEffect(() => {
    fetchMcp();
  }, [accountId]);

  const connectMcp = () => {
    if (!accountId) return;
    window.location.href = `${BASE_URL}${End_Points.Connected_Account_Mcp_Connect_Endpoint(accountId)}`;
  };

  const checkMcp = async () => {
    if (!accountId) return;
    setChecking(true);
    try {
      const response = await http.post<App_Mcp_Status>(End_Points.Connected_Account_Mcp_Check_Endpoint(accountId), {}, { withCredentials: true });
      setMcp(response.data);
    } catch (error) {
      setAlert({ open: true, message: errorMessage(error), type: 'error' });
    } finally {
      setChecking(false);
    }
  };

  const removeMcp = async () => {
    if (!accountId) return false;
    setRemoving(true);
    try {
      await http.delete(End_Points.Connected_Account_Mcp_Endpoint(accountId), { withCredentials: true });
      await fetchMcp();
      setAlert({ open: true, message: i18n.t('addons:apps.connections.removed'), type: 'success' });
      return true;
    } catch (error) {
      setAlert({ open: true, message: errorMessage(error), type: 'error' });
      return false;
    } finally {
      setRemoving(false);
    }
  };

  return { mcp, checking, removing, fetchMcp, connectMcp, checkMcp, removeMcp };
};
