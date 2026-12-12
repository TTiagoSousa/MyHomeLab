import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import { workflowErrorMessage } from './workflowErrorMessage';
import type { WorkflowTag, WorkflowTagPayload } from './workflowTypes';

export const useWorkflowTags = () => {
  const [tags, setTags] = useState<WorkflowTag[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const fetchTags = async () => {
    try {
      const response = await http.get(End_Points.Workflow_Tags_Endpoint(), { withCredentials: true });
      setTags(response.data);
      setError('');
    } catch (error: any) {
      setError(workflowErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTags();
  }, []);

  const saveTag = async (payload: WorkflowTagPayload, id?: string): Promise<string | null> => {
    setSaving(true);
    try {
      if (id) await http.patch(End_Points.Workflow_Tag_Endpoint(id), payload, { withCredentials: true });
      else await http.post(End_Points.Workflow_Tags_Endpoint(), payload, { withCredentials: true });
      await fetchTags();
      return null;
    } catch (error: any) {
      return workflowErrorMessage(error);
    } finally {
      setSaving(false);
    }
  };

  const deleteTag = async (id: string): Promise<string | null> => {
    setSaving(true);
    try {
      await http.delete(End_Points.Workflow_Tag_Endpoint(id), { withCredentials: true });
      await fetchTags();
      return null;
    } catch (error: any) {
      return workflowErrorMessage(error);
    } finally {
      setSaving(false);
    }
  };

  return { tags, loading, saving, error, fetchTags, saveTag, deleteTag };
};
