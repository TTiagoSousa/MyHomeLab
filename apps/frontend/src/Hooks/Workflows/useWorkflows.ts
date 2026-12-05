import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import { workflowErrorMessage } from './workflowErrorMessage';
import type { Workflow, WorkflowPayload, WorkflowSummary } from './workflowTypes';

export const useWorkflows = () => {
  const [workflows, setWorkflows] = useState<WorkflowSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchWorkflows = async () => {
    try {
      const response = await http.get(End_Points.Workflows_Endpoint(), { withCredentials: true });
      setWorkflows(response.data);
      setError('');
    } catch (error: any) {
      setError(workflowErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkflows();
  }, []);

  const createWorkflow = async (payload: WorkflowPayload): Promise<Workflow | string> => {
    try {
      const response = await http.post(End_Points.Workflows_Endpoint(), payload, { withCredentials: true });
      return response.data;
    } catch (error: any) {
      return workflowErrorMessage(error);
    }
  };

  const importWorkflow = async (exported: Record<string, unknown>): Promise<Workflow | string> => {
    try {
      const response = await http.post(End_Points.Workflows_Import_Endpoint(), { workflow: exported }, { withCredentials: true });
      return response.data;
    } catch (error: any) {
      return workflowErrorMessage(error);
    }
  };

  return { workflows, loading, error, fetchWorkflows, createWorkflow, importWorkflow };
};
