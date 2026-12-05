import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import i18n from '../../i18n';

export type AgentReferenceField = 'schedules' | 'workflows' | 'workflowNodes' | 'appAccess' | 'docLinks' | 'projects';

export interface AgentReference {
  field: AgentReferenceField;
  text: string;
}

export const useAgentReferences = (agentId: string) => {
  const [references, setReferences] = useState<AgentReference[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchReferences = async () => {
    setLoading(true);
    try {
      const response = await http.get(End_Points.Agent_References_Endpoint(agentId), { withCredentials: true });
      setReferences(response.data);
      setError('');
    } catch (error: any) {
      setError(error.response?.data?.message || error.message || i18n.t('common:errors.generic'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReferences();
  }, [agentId]);

  return { references, loading, error, fetchReferences };
};
