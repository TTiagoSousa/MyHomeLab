import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import { useAlert } from '../../Contexts/Alert_Context';
import i18n from '../../i18n';
import { workflowErrorMessage } from './workflowErrorMessage';
import type { Workflow, WorkflowPayload, WorkflowSummary } from './workflowTypes';

export const useWorkflows = () => {
  const [workflows, setWorkflows] = useState<WorkflowSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [startingId, setStartingId] = useState('');
  const { setAlert } = useAlert();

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

  const runWorkflow = async (id: string) => {
    setStartingId(id);
    try {
      await http.post(End_Points.Workflow_Run_Now_Endpoint(id), {}, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('workflows:alerts.running'), type: 'success' });
      await fetchWorkflows();
    } catch (error: any) {
      setAlert({ open: true, message: workflowErrorMessage(error), type: 'error' });
    } finally {
      setStartingId('');
    }
  };

  return { workflows, loading, error, startingId, fetchWorkflows, createWorkflow, importWorkflow, runWorkflow };
};
