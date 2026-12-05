import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import { useAlert } from '../../Contexts/Alert_Context';
import i18n from '../../i18n';
import { workflowErrorMessage } from './workflowErrorMessage';
import type { Workflow, WorkflowPayload } from './workflowTypes';

export const useWorkflow = (id?: string) => {
  const [workflow, setWorkflow] = useState<Workflow | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { setAlert } = useAlert();

  const fetchWorkflow = async () => {
    if (!id) return;
    try {
      const response = await http.get(End_Points.Workflow_Endpoint(id), { withCredentials: true });
      setWorkflow(response.data);
      setError('');
    } catch (error: any) {
      setError(workflowErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkflow();
  }, [id]);

  const replaceWorkflow = (next: Workflow) => setWorkflow(next);

  const saveWorkflow = async (payload: WorkflowPayload): Promise<string | null> => {
    if (!id) return null;
    setSaving(true);
    try {
      const response = await http.patch(End_Points.Workflow_Endpoint(id), payload, { withCredentials: true });
      setWorkflow(response.data);
      setAlert({ open: true, message: i18n.t('workflows:alerts.saved'), type: 'success' });
      return null;
    } catch (error: any) {
      return workflowErrorMessage(error);
    } finally {
      setSaving(false);
    }
  };

  const runWorkflow = async (data?: Record<string, unknown>): Promise<string | null> => {
    if (!id) return null;
    try {
      const response = await http.post(End_Points.Workflow_Run_Now_Endpoint(id), data ? { data } : {}, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('workflows:alerts.running'), type: 'success' });
      return response.data.id;
    } catch (error: any) {
      setAlert({ open: true, message: workflowErrorMessage(error), type: 'error' });
      return null;
    }
  };

  const deleteWorkflow = async (): Promise<boolean> => {
    if (!id) return false;
    try {
      await http.delete(End_Points.Workflow_Endpoint(id), { withCredentials: true });
      setAlert({ open: true, message: i18n.t('workflows:alerts.deleted'), type: 'success' });
      return true;
    } catch (error: any) {
      setAlert({ open: true, message: workflowErrorMessage(error), type: 'error' });
      return false;
    }
  };

  const duplicateWorkflow = async (): Promise<string | null> => {
    if (!id) return null;
    try {
      const response = await http.post(End_Points.Workflow_Duplicate_Endpoint(id), {}, { withCredentials: true });
      setAlert({ open: true, message: i18n.t('workflows:alerts.duplicated'), type: 'success' });
      return response.data.id;
    } catch (error: any) {
      setAlert({ open: true, message: workflowErrorMessage(error), type: 'error' });
      return null;
    }
  };

  return { workflow, loading, saving, error, saveWorkflow, runWorkflow, deleteWorkflow, duplicateWorkflow, replaceWorkflow };
};
