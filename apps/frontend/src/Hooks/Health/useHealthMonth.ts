import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import type { HealthMonth } from "./dayTypes";

export const useHealthMonth = (month: string) => {
  const [data, setData] = useState<HealthMonth | null>(null);

  const fetchMonth = async () => {
    try {
      const response = await http.get(End_Points.Health_Month_Endpoint(month), { withCredentials: true });
      setData(response.data);
    } catch {
      setData(null);
    }
  };

  useEffect(() => {
    fetchMonth();
  }, [month]);

  return { data, fetchMonth };
};
