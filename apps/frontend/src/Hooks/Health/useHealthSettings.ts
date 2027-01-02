import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import i18n from "../../i18n";
import { healthErrorMessage } from "./healthErrors";
import type { HealthSettings } from "./healthTypes";

export const useHealthSettings = () => {
  const [settings, setSettings] = useState<HealthSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const { setAlert } = useAlert();

  const fetchSettings = async () => {
    try {
      const response = await http.get(End_Points.Health_Settings_Endpoint(), { withCredentials: true });
      setSettings(response.data);
    } catch (error: any) {
      setAlert({ open: true, message: healthErrorMessage(error), type: 'error' });
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  const saveSettings = async (payload: Partial<HealthSettings>) => {
    setSaving(true);
    try {
      const response = await http.put(End_Points.Health_Settings_Endpoint(), payload, { withCredentials: true });
      setSettings(response.data);
      setAlert({ open: true, message: i18n.t('health:settings.saved'), type: 'success' });
    } catch (error: any) {
      setAlert({ open: true, message: healthErrorMessage(error), type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return { settings, saving, saveSettings };
};
