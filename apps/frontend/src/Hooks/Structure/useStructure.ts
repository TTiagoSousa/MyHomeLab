import { useEffect, useRef, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import i18n from "../../i18n";

export type Diagram_Node_Kind = 'internet' | 'router' | 'extender' | 'switch' | 'server' | 'guest' | 'app' | 'database' | 'device' | 'custom';
export type Diagram_Edge_Kind = 'wan' | 'lan' | 'wifi' | 'mesh' | 'runs';

export interface Diagram_Status_From {
  workflowId: string;
  nodeId: string;
  key: string;
}

export interface Diagram_Node {
  id: string;
  kind: Diagram_Node_Kind;
  label: string;
  detail?: string;
  roomId?: string | null;
  ref?: { type: 'server' | 'guest' | 'router' | 'app' | 'database' | 'device'; id: string };
  x?: number;
  y?: number;
  manual?: boolean;
  statusFrom?: Diagram_Status_From | null;
}

export interface Diagram_Edge {
  id: string;
  source: string;
  target: string;
  kind?: Diagram_Edge_Kind;
  label?: string;
  manual?: boolean;
}

export interface Structure_Diagram {
  nodes: Diagram_Node[];
  edges: Diagram_Edge[];
  generatedAt: string | null;
  updatedAt: string;
}

export interface Structure_State {
  diagram: Structure_Diagram | null;
  generating: boolean;
  error: string | null;
  guideDocId: string;
}

const POLL_MS = 2000;

const errorMessage = (error: any) => error.response?.data?.message || error.message || i18n.t('common:errors.generic');

export const useStructure = (houseId: string | null) => {
  const [state, setState] = useState<Structure_State | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const currentHouseId = useRef(houseId);

  const fetchStructure = async () => {
    if (!houseId) return;
    const requestedHouseId = houseId;
    try {
      const response = await http.get<Structure_State>(End_Points.Structure_Endpoint(requestedHouseId), { withCredentials: true });
      if (currentHouseId.current !== requestedHouseId) return;
      setState(response.data);
      setError('');
    } catch (error: any) {
      if (currentHouseId.current !== requestedHouseId) return;
      setError(errorMessage(error));
    } finally {
      if (currentHouseId.current === requestedHouseId) setLoading(false);
    }
  };

  useEffect(() => {
    currentHouseId.current = houseId;
    setState(null);
    setLoading(true);
    fetchStructure();
  }, [houseId]);

  useEffect(() => {
    if (!state?.generating) return;
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') fetchStructure();
    };
    const timer = setInterval(refreshIfVisible, POLL_MS);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [state?.generating, houseId]);

  const saveDiagram = async (nodes: Diagram_Node[], edges: Diagram_Edge[]) => {
    if (!houseId) return false;
    const before = state;
    setState((current) => (current?.diagram ? { ...current, diagram: { ...current.diagram, nodes, edges } } : current));
    setSaving(true);
    try {
      const response = await http.put<Structure_State>(End_Points.Structure_Endpoint(houseId), { nodes, edges }, { withCredentials: true });
      if (currentHouseId.current !== houseId) return true;
      setState(response.data);
      setError('');
      return true;
    } catch (error: any) {
      if (currentHouseId.current !== houseId) return false;
      setState(before);
      setError(errorMessage(error));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const generate = async (request: string) => {
    if (!houseId) return false;
    try {
      await http.post(End_Points.Structure_Generate_Endpoint(houseId), request ? { request } : {}, { withCredentials: true });
      setState((current) => (current ? { ...current, generating: true, error: null } : current));
      setError('');
      return true;
    } catch (error: any) {
      setError(errorMessage(error));
      return false;
    }
  };

  return { state, loading, saving, error, fetchStructure, saveDiagram, generate };
};
