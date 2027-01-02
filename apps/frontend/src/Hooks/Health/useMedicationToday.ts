import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import i18n from "../../i18n";
import { healthErrorMessage } from "./healthErrors";
import type { MedicationToday } from "./healthTypes";

export const useMedicationToday = (onStockChange?: () => void) => {
  const [today, setToday] = useState<MedicationToday | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { setAlert } = useAlert();

  const fetchToday = async () => {
    try {
      const response = await http.get(End_Points.Health_Medications_Today_Endpoint(), { withCredentials: true });
      setToday(response.data);
    } catch (error: any) {
      setAlert({ open: true, message: healthErrorMessage(error), type: 'error' });
    }
  };

  useEffect(() => {
    fetchToday();
  }, []);

  const recordDose = async (medicationId: string, status: 'TAKEN' | 'SKIPPED', scheduledAt: string | null) => {
    setBusy(`${medicationId}|${scheduledAt ?? 'sos'}`);
    try {
      const response = await http.post(
        End_Points.Health_Medication_Doses_Endpoint(medicationId),
        { status, scheduledAt },
        { withCredentials: true },
      );
      if (response.data.overLimit) {
        setAlert({ open: true, message: i18n.t('health:doses.overLimit'), type: 'warning' });
      }
      await fetchToday();
      onStockChange?.();
    } catch (error: any) {
      setAlert({ open: true, message: healthErrorMessage(error), type: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const undoDose = async (doseId: string) => {
    setBusy(doseId);
    try {
      await http.delete(End_Points.Health_Medication_Dose_Endpoint(doseId), { withCredentials: true });
      await fetchToday();
      onStockChange?.();
    } catch (error: any) {
      setAlert({ open: true, message: healthErrorMessage(error), type: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const restock = async (medicationId: string, units: number) => {
    setBusy(`restock|${medicationId}`);
    try {
      await http.post(End_Points.Health_Medication_Restock_Endpoint(medicationId), { units }, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('health:doses.restocked'), type: 'success' });
      await fetchToday();
      onStockChange?.();
      return true;
    } catch (error: any) {
      setAlert({ open: true, message: healthErrorMessage(error), type: 'error' });
      return false;
    } finally {
      setBusy(null);
    }
  };

  return { today, busy, fetchToday, recordDose, undoDose, restock };
};
