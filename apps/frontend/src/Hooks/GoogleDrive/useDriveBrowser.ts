import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { driveErrorMessage } from "./driveErrorMessage";

export interface Drive_Crumb {
  id: string;
  name: string;
  kind?: 'root' | 'shared';
}

export interface Drive_Item {
  id: string;
  name: string;
  mimeType: string;
  isFolder: boolean;
  webViewLink?: string;
}

interface Drive_Folder_Page {
  folderId: string;
  breadcrumb: Drive_Crumb[];
  items: Drive_Item[];
  nextPageToken: string | null;
}

export const useDriveBrowser = (accountId: string) => {
  const [folderId, setFolderId] = useState('root');
  const [breadcrumb, setBreadcrumb] = useState<Drive_Crumb[]>([]);
  const [items, setItems] = useState<Drive_Item[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchFolder = async (id: string, pageToken?: string) => {
    if (!accountId) return;
    setLoading(true);
    try {
      const response = await http.get<Drive_Folder_Page>(End_Points.Google_Drive_Browse_Endpoint(accountId), {
        params: { folderId: id, ...(pageToken ? { pageToken } : {}) },
        withCredentials: true,
      });
      const page = response.data;
      setFolderId(page.folderId);
      setItems((current) => (pageToken ? [...current, ...page.items] : page.items));
      if (!pageToken) setBreadcrumb(page.breadcrumb);
      setNextPageToken(page.nextPageToken);
      setError('');
    } catch (error) {
      setError(driveErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setItems([]);
    setBreadcrumb([]);
    fetchFolder('root');
  }, [accountId]);

  const openFolder = (id: string) => fetchFolder(id);
  const loadMore = () => nextPageToken && fetchFolder(folderId, nextPageToken);

  return { folderId, breadcrumb, items, nextPageToken, loading, error, openFolder, loadMore };
};
