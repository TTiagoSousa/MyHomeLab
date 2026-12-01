import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import { driveErrorMessage } from "./driveErrorMessage";

export interface Drive_Link {
  id: string;
  accountId: string;
  projectId: string;
  fileId: string;
  name: string;
  mimeType: string;
  createdAt: string;
  project: { id: string; name: string };
}

export const useDriveLinks = (projectId?: string) => {
  const [links, setLinks] = useState<Drive_Link[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { setAlert } = useAlert();

  const fetchLinks = async () => {
    try {
      const response = await http.get<Drive_Link[]>(End_Points.Google_Drive_All_Links_Endpoint(), {
        params: projectId ? { projectId } : undefined,
        withCredentials: true,
      });
      setLinks(response.data);
    } catch (error) {
      setAlert({ open: true, message: driveErrorMessage(error), type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLinks();
  }, [projectId]);

  const addLink = async (accountId: string, fileId: string) => {
    if (!projectId) return false;
    setSaving(true);
    try {
      await http.post(End_Points.Google_Drive_Links_Endpoint(accountId), { fileId, projectId }, { withCredentials: true });
      await fetchLinks();
      return true;
    } catch (error) {
      setAlert({ open: true, message: driveErrorMessage(error), type: 'error' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const removeLink = async (id: string) => {
    setSaving(true);
    try {
      await http.delete(End_Points.Google_Drive_Link_Endpoint(id), { withCredentials: true });
      await fetchLinks();
    } catch (error) {
      setAlert({ open: true, message: driveErrorMessage(error), type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return { links, loading, saving, addLink, removeLink };
};
