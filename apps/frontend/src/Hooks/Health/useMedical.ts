import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import i18n from "../../i18n";
import { healthErrorMessage } from "./healthErrors";
import type { ExamPayload, MedicalData } from "./medicalTypes";

export type MedicalKind = 'appointments' | 'vaccines' | 'exams' | 'illnesses' | 'vision' | 'lenses';

const medicalErrorMessage = (error: any): string => {
  const code = error?.response?.data?.code;
  if (code && i18n.exists(`health:medical.errors.${code}`)) return i18n.t(`health:medical.errors.${code}`);
  return healthErrorMessage(error);
};

export const useMedical = () => {
  const [medical, setMedical] = useState<MedicalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { setAlert } = useAlert();

  const fetchMedical = async () => {
    setError(null);
    try {
      const response = await http.get(End_Points.Health_Medical_Endpoint(), { withCredentials: true });
      setMedical(response.data);
    } catch (error: any) {
      setError(healthErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMedical();
  }, []);

  const saveItem = async (kind: MedicalKind, payload: object, id?: string): Promise<string | null> => {
    setSaving(true);
    try {
      if (id) {
        await http.put(End_Points.Health_Medical_Item_By_Id_Endpoint(kind, id), payload, { withCredentials: true });
      } else {
        await http.post(End_Points.Health_Medical_Items_Endpoint(kind), payload, { withCredentials: true });
      }
      setAlert({ open: true, message: i18n.t('health:medical.saved'), type: 'success' });
      await fetchMedical();
      return null;
    } catch (error: any) {
      return medicalErrorMessage(error);
    } finally {
      setSaving(false);
    }
  };

  const saveExam = async (payload: ExamPayload, id: string | undefined, file: File | null): Promise<string | null> => {
    setSaving(true);
    try {
      const response = id
        ? await http.put(End_Points.Health_Medical_Item_By_Id_Endpoint('exams', id), payload, { withCredentials: true })
        : await http.post(End_Points.Health_Medical_Items_Endpoint('exams'), payload, { withCredentials: true });
      if (file) {
        const form = new FormData();
        form.append('file', file);
        await http.post(End_Points.Health_Medical_Exam_Pdf_Endpoint(response.data.id), form, { withCredentials: true });
      }
      setAlert({ open: true, message: i18n.t('health:medical.saved'), type: 'success' });
      await fetchMedical();
      return null;
    } catch (error: any) {
      await fetchMedical();
      return medicalErrorMessage(error);
    } finally {
      setSaving(false);
    }
  };

  const removeItem = async (kind: MedicalKind, id: string) => {
    try {
      await http.delete(End_Points.Health_Medical_Item_By_Id_Endpoint(kind, id), { withCredentials: true });
      await fetchMedical();
    } catch (error: any) {
      setAlert({ open: true, message: healthErrorMessage(error), type: 'error' });
    }
  };

  return { medical, loading, saving, error, fetchMedical, saveItem, saveExam, removeItem };
};
