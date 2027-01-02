import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import { healthErrorMessage } from "./healthErrors";
import type { RenphoConnection, RenphoSyncResult } from "./healthTypes";
import type { RunFrequency } from "@myhomelab/shared";

export const useRenpho = () => {
  const [connection, setConnection] = useState<RenphoConnection | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RenphoSyncResult | null>(null);
  const { setAlert } = useAlert();

  const fetchConnection = async () => {
    try {
      const response = await http.get(End_Points.Health_Renpho_Endpoint(), { withCredentials: true });
      setConnection(response.data);
    } catch (error: any) {
      setAlert({ open: true, message: healthErrorMessage(error), type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConnection();
  }, []);

  const connect = async (email: string, password: string): Promise<string | null> => {
    setBusy(true);
    try {
      const response = await http.post(End_Points.Health_Renpho_Endpoint(), { email, password }, { withCredentials: true });
      setConnection(response.data);
      return null;
    } catch (error: any) {
      return healthErrorMessage(error);
    } finally {
      setBusy(false);
    }
  };

  const updateSettings = async (change: { isActive?: boolean; runFrequency?: RunFrequency }) => {
    try {
      const response = await http.put(End_Points.Health_Renpho_Endpoint(), change, { withCredentials: true });
      setConnection(response.data);
    } catch (error: any) {
      setAlert({ open: true, message: healthErrorMessage(error), type: 'error' });
    }
  };

  const syncNow = async () => {
    setBusy(true);
    setResult(null);
    try {
      const response = await http.post(End_Points.Health_Renpho_Sync_Endpoint(), {}, { withCredentials: true });
      setResult(response.data);
      await fetchConnection();
      return true;
    } catch (error: any) {
      setAlert({ open: true, message: healthErrorMessage(error), type: 'error' });
      await fetchConnection();
      return false;
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async (removeEntries: boolean) => {
    setBusy(true);
    try {
      await http.delete(End_Points.Health_Renpho_Endpoint(), { params: { removeEntries }, withCredentials: true });
      setConnection({ connected: false });
      setResult(null);
    } catch (error: any) {
      setAlert({ open: true, message: healthErrorMessage(error), type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return { connection, loading, busy, result, connect, updateSettings, syncNow, disconnect };
};
