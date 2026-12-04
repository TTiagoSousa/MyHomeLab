import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import { workflowErrorMessage } from './workflowErrorMessage';
import type { WorkflowAgendaItem } from './workflowTypes';

export const useWorkflowAgenda = () => {
  const [items, setItems] = useState<WorkflowAgendaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchAgenda = async () => {
    try {
      const response = await http.get(End_Points.Workflows_Agenda_Endpoint(), { withCredentials: true });
      setItems(response.data);
      setError('');
    } catch (error: any) {
      setError(workflowErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAgenda();
  }, []);

  return { items, loading, error, fetchAgenda };
};
