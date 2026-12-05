import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import { workflowErrorMessage } from './workflowErrorMessage';
import type { Workflow, WorkflowVersion } from './workflowTypes';

export const useWorkflowVersions = (id: string | undefined, open: boolean) => {
  const [versions, setVersions] = useState<WorkflowVersion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchVersions = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const response = await http.get(End_Points.Workflow_Versions_Endpoint(id), { withCredentials: true });
      setVersions(response.data);
      setError('');
    } catch (error: any) {
      setError(workflowErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) fetchVersions();
  }, [id, open]);

  const restoreVersion = async (versionId: string): Promise<Workflow | string> => {
    if (!id) return '';
    try {
      const response = await http.post(End_Points.Workflow_Version_Restore_Endpoint(id, versionId), {}, { withCredentials: true });
      await fetchVersions();
      return response.data;
    } catch (error: any) {
      return workflowErrorMessage(error);
    }
  };

  return { versions, loading, error, fetchVersions, restoreVersion };
};
