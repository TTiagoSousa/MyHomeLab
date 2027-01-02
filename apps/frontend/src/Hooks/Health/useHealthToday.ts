import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import type { HealthToday } from "./todayTypes";

export const useHealthToday = () => {
  const [today, setToday] = useState<HealthToday | null>(null);

  const fetchToday = async () => {
    try {
      const response = await http.get(End_Points.Health_Today_Endpoint(), { withCredentials: true });
      setToday(response.data);
    } catch {
      setToday(null);
    }
  };

  useEffect(() => {
    fetchToday();
  }, []);

  return { today, fetchToday };
};
