import { useEffect, useRef, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";

export type Ping_State = 'up' | 'down' | 'stale';

export interface Node_Status {
  state: Ping_State;
  latencyMs: number | null;
  error: string | null;
  checkedAt: string;
  via: 'ping' | 'manual' | 'derived';
  workflowId: string;
  workflowName: string;
  target: string;
  upCount?: number;
  total?: number;
}

export interface Target_Status {
  workflowId: string;
  workflowName: string;
  nodeId: string;
  key: string;
  name: string;
  url: string;
  state: Ping_State;
  latencyMs: number | null;
  error: string | null;
  checkedAt: string;
  boxId: string | null;
  via: 'auto' | 'manual' | null;
}

export interface Structure_Status {
  nodes: Record<string, Node_Status>;
  targets: Target_Status[];
}

const POLL_MS = 30000;

export const useStructureStatus = (houseId: string | null, diagramVersion: string) => {
  const [status, setStatus] = useState<Structure_Status | null>(null);
  const currentHouseId = useRef(houseId);

  const fetchStatus = async () => {
    if (!houseId) return;
    const requestedHouseId = houseId;
    try {
      const response = await http.get<Structure_Status>(End_Points.Structure_Status_Endpoint(requestedHouseId), { withCredentials: true });
      if (currentHouseId.current === requestedHouseId) setStatus(response.data);
    } catch {
      if (currentHouseId.current === requestedHouseId) setStatus(null);
    }
  };

  useEffect(() => {
    currentHouseId.current = houseId;
    fetchStatus();
  }, [houseId, diagramVersion]);

  useEffect(() => {
    if (!houseId) return;
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') fetchStatus();
    };
    const timer = setInterval(refreshIfVisible, POLL_MS);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [houseId]);

  return { status, fetchStatus };
};
