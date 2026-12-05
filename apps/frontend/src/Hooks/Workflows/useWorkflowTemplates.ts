import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import { workflowErrorMessage } from './workflowErrorMessage';
import type { Workflow, WorkflowTemplate } from './workflowTypes';

export const useWorkflowTemplates = () => {
  const [templates, setTemplates] = useState<WorkflowTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchTemplates = async () => {
    try {
      const response = await http.get(End_Points.Workflows_Templates_Endpoint(), { withCredentials: true });
      setTemplates(response.data);
      setError('');
    } catch (error: any) {
      setError(workflowErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTemplates();
  }, []);

  const createFromTemplate = async (key: string, name: string, projectId: string | null): Promise<Workflow | string> => {
    try {
      const response = await http.post(End_Points.Workflow_From_Template_Endpoint(key), { name, projectId }, { withCredentials: true });
      return response.data;
    } catch (error: any) {
      return workflowErrorMessage(error);
    }
  };

  return { templates, loading, error, fetchTemplates, createFromTemplate };
};
