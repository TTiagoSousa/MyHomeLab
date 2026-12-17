import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import i18n from "../../i18n";

export interface ResetSummary {
  accounts: number;
  servers: number;
  mcpServers: number;
  workflows: number;
  schedules: number;
  emailRules: number;
  todos: number;
  projects: number;
  tasks: number;
  docs: number;
  events: number;
  conversations: number;
  agents: number;
  health: number;
}

const KEPT_PREFERENCES = ['mode', 'style', 'sidebarPosition', 'language'];

const errorMessage = (error: any) => error.response?.data?.message || error.message || i18n.t('common:errors.generic');

const forgetLocalState = () => {
  Object.keys(localStorage)
    .filter((key) => !KEPT_PREFERENCES.includes(key))
    .forEach((key) => localStorage.removeItem(key));
  sessionStorage.clear();
};

export const useAccountReset = () => {
  const [summary, setSummary] = useState<ResetSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState('');

  const fetchSummary = async () => {
    try {
      const response = await http.get<ResetSummary>(End_Points.User_Reset_Endpoint(), { withCredentials: true });
      setSummary(response.data);
      setError('');
    } catch (error: any) {
      setError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSummary();
  }, []);

  const reset = async (confirm: string, password: string) => {
    setResetting(true);
    setError('');
    try {
      await http.post(End_Points.User_Reset_Endpoint(), { confirm, password }, { withCredentials: true });
      forgetLocalState();
      window.location.assign('/MyHomeLab/Today');
      return true;
    } catch (error: any) {
      setError(errorMessage(error));
      setResetting(false);
      return false;
    }
  };

  return { summary, loading, resetting, error, reset };
};
