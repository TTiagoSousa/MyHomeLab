import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { boardErrorMessage } from "./useBoardProjects";
import type { BoardTimerItem } from "./boardTypes";

export const useBoardTimers = () => {
  const [timers, setTimers] = useState<BoardTimerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchTimers = async () => {
    try {
      const response = await http.get(End_Points.Board_Timers_Endpoint(), { withCredentials: true });
      setTimers(response.data);
      setError('');
    } catch (error: any) {
      setError(boardErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTimers();
  }, []);

  return { timers, loading, error, fetchTimers };
};
