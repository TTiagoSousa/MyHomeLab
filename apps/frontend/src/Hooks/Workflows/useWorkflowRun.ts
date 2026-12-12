import { useEffect, useRef, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import { useAlert } from '../../Contexts/Alert_Context';
import { workflowErrorMessage } from './workflowErrorMessage';
import type { WorkflowRunDetail } from './workflowTypes';

const LIVE_REFRESH_MS = 2000;
const WAITING_REFRESH_MS = 15000;

export const useWorkflowRun = (runId?: string | null) => {
  const [run, setRun] = useState<WorkflowRunDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [fetches, setFetches] = useState(0);
  const currentRunId = useRef(runId);
  const { setAlert } = useAlert();

  const fetchRun = async () => {
    if (!runId) return;
    const requested = runId;
    try {
      const response = await http.get(End_Points.Workflow_Run_Endpoint(requested), { withCredentials: true });
      if (currentRunId.current !== requested) return;
      setRun(response.data);
      setError('');
    } catch (error: any) {
      if (currentRunId.current !== requested) return;
      setError(workflowErrorMessage(error));
    } finally {
      if (currentRunId.current === requested) {
        setLoading(false);
        setFetches((count) => count + 1);
      }
    }
  };

  useEffect(() => {
    currentRunId.current = runId;
    setRun(null);
    setError('');
    if (!runId) return;
    setLoading(true);
    fetchRun();
  }, [runId]);

  useEffect(() => {
    if (!run || !['QUEUED', 'RUNNING', 'WAITING'].includes(run.status)) return;
    const timer = setTimeout(fetchRun, run.status === 'WAITING' ? WAITING_REFRESH_MS : LIVE_REFRESH_MS);
    return () => clearTimeout(timer);
  }, [run, fetches]);

  const runAction = async (action: 'cancel' | 'resume') => {
    if (!runId) return;
    try {
      const endpoint = action === 'cancel' ? End_Points.Workflow_Run_Cancel_Endpoint(runId) : End_Points.Workflow_Run_Resume_Endpoint(runId);
      await http.post(endpoint, {}, { withCredentials: true });
      await fetchRun();
    } catch (error: any) {
      setAlert({ open: true, message: workflowErrorMessage(error), type: 'error' });
    }
  };

  const startAgain = async (action: 'retry' | 'rerun'): Promise<string | null> => {
    if (!runId) return null;
    try {
      const endpoint = action === 'retry' ? End_Points.Workflow_Run_Retry_Endpoint(runId) : End_Points.Workflow_Run_Rerun_Endpoint(runId);
      const response = await http.post(endpoint, {}, { withCredentials: true });
      return response.data.id;
    } catch (error: any) {
      setAlert({ open: true, message: workflowErrorMessage(error), type: 'error' });
      return null;
    }
  };

  return {
    run,
    loading,
    error,
    fetchRun,
    cancelRun: () => runAction('cancel'),
    resumeRun: () => runAction('resume'),
    retryRun: () => startAgain('retry'),
    rerunRun: () => startAgain('rerun'),
  };
};
