import { useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import i18n from "../../i18n";
import { aiErrorMessage } from "./useAiProviders";

export type Ai_Mode = 'claude-code' | 'claude-api' | 'mixed';

export interface Claude_Code_Limit {
  mode: Ai_Mode;
  apiAvailable: boolean;
  maxClaudeCodeRuns: number;
  claudeCode: { running: number; waiting: number };
}

export const useClaudeCodeLimit = () => {
  const [limit, setLimit] = useState<Claude_Code_Limit | null>(null);
  const [saving, setSaving] = useState(false);
  const { setAlert } = useAlert();

  const fetchLimit = async () => {
    try {
      const response = await http.get<Claude_Code_Limit>(End_Points.Ai_Claude_Code_Limit_Endpoint(), { withCredentials: true });
      setLimit(response.data);
    } catch {
      setLimit(null);
    }
  };

  const saveLimit = async (maxClaudeCodeRuns: number) => {
    setSaving(true);
    try {
      const response = await http.put<Claude_Code_Limit>(End_Points.Ai_Claude_Code_Limit_Endpoint(), { maxClaudeCodeRuns }, { withCredentials: true });
      setLimit(response.data);
      setAlert({ open: true, message: i18n.t('settings:claudeCodeLimit.saved'), type: 'success' });
      return true;
    } catch (error) {
      setAlert({ open: true, message: aiErrorMessage(error), type: 'error' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const saveMode = async (mode: Ai_Mode) => {
    setSaving(true);
    try {
      const response = await http.put<Claude_Code_Limit>(End_Points.Ai_Claude_Code_Limit_Endpoint(), { mode }, { withCredentials: true });
      setLimit(response.data);
      setAlert({ open: true, message: i18n.t('settings:aiMode.saved'), type: 'success' });
    } catch (error) {
      setAlert({ open: true, message: aiErrorMessage(error), type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return { limit, saving, fetchLimit, saveLimit, saveMode };
};
