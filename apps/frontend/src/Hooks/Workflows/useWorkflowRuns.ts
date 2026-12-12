import { useEffect, useRef, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import { workflowErrorMessage } from './workflowErrorMessage';
import { OPEN_RUN_STATUSES, type WorkflowRunListItem } from './workflowTypes';

const REFRESH_MS = 5000;

interface Runs_Filters {
  workflowId?: string;
  projectId?: string;
  status?: string;
  q?: string;
}

export const useWorkflowRuns = (filters: Runs_Filters, refreshKey = 0) => {
  const [runs, setRuns] = useState<WorkflowRunListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [fetches, setFetches] = useState(0);
  const filtersKey = JSON.stringify([filters.workflowId, filters.projectId, filters.status, filters.q]);
  const currentKey = useRef(filtersKey);

  const fetchRuns = async () => {
    const requested = filtersKey;
    try {
      const response = await http.get(End_Points.Workflows_Runs_Endpoint(), {
        params: {
          workflowId: filters.workflowId || undefined,
          projectId: filters.projectId || undefined,
          status: filters.status || undefined,
          q: filters.q || undefined,
        },
        withCredentials: true,
      });
      if (currentKey.current !== requested) return;
      setRuns(response.data);
      setError('');
    } catch (error: any) {
      if (currentKey.current !== requested) return;
      setError(workflowErrorMessage(error));
    } finally {
      if (currentKey.current === requested) {
        setLoading(false);
        setFetches((count) => count + 1);
      }
    }
  };

  useEffect(() => {
    currentKey.current = filtersKey;
    fetchRuns();
  }, [filtersKey, refreshKey]);

  useEffect(() => {
    if (!runs.some((run) => OPEN_RUN_STATUSES.includes(run.status))) return;
    const timer = setTimeout(fetchRuns, REFRESH_MS);
    return () => clearTimeout(timer);
  }, [runs, filtersKey, fetches]);

  return { runs, loading, error, fetchRuns };
};
