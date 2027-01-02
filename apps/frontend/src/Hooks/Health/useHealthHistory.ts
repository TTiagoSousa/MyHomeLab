import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { healthErrorMessage } from "./healthErrors";
import type { HealthHistoryItem } from "./healthTypes";

export const useHealthHistory = () => {
  const [items, setItems] = useState<HealthHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchHistory = async () => {
    setError(null);
    try {
      const response = await http.get(End_Points.Health_History_Endpoint(), { withCredentials: true });
      setItems(response.data);
    } catch (error: any) {
      setError(healthErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, []);

  return { items, loading, error };
};
