import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import i18n from "../../i18n";
import { healthErrorMessage } from "./healthErrors";
import type { HealthDocument, HealthDocumentPayload, HealthDocumentRead } from "./healthTypes";

export const useHealthDocuments = () => {
  const [documents, setDocuments] = useState<HealthDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { setAlert } = useAlert();

  const fetchDocuments = async () => {
    setError(null);
    try {
      const response = await http.get(End_Points.Health_Documents_Endpoint(), { withCredentials: true });
      setDocuments(response.data);
    } catch (error: any) {
      setError(healthErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDocuments();
  }, []);

  const readFile = async (file: File): Promise<{ read: HealthDocumentRead | null; error: string | null }> => {
    setReading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const response = await http.post(End_Points.Health_Document_Read_Endpoint(), form, { withCredentials: true });
      return { read: response.data, error: null };
    } catch (error: any) {
      return { read: null, error: healthErrorMessage(error) };
    } finally {
      setReading(false);
    }
  };

  const saveDocument = async (payload: HealthDocumentPayload, id: string | undefined, file: File | null): Promise<string | null> => {
    setSaving(true);
    try {
      const response = id
        ? await http.put(End_Points.Health_Document_Endpoint(id), payload, { withCredentials: true })
        : await http.post(End_Points.Health_Documents_Endpoint(), payload, { withCredentials: true });
      if (file) {
        const form = new FormData();
        form.append('file', file);
        await http.post(End_Points.Health_Document_File_Endpoint(response.data.id), form, { withCredentials: true });
      }
      setAlert({ open: true, message: i18n.t('health:documents.saved'), type: 'success' });
      await fetchDocuments();
      return null;
    } catch (error: any) {
      await fetchDocuments();
      return healthErrorMessage(error);
    } finally {
      setSaving(false);
    }
  };

  const removeDocument = async (id: string) => {
    try {
      await http.delete(End_Points.Health_Document_Endpoint(id), { withCredentials: true });
      await fetchDocuments();
    } catch (error: any) {
      setAlert({ open: true, message: healthErrorMessage(error), type: 'error' });
    }
  };

  return { documents, loading, saving, reading, error, readFile, saveDocument, removeDocument };
};
