import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { healthErrorMessage } from "./healthErrors";
import type { HealthProblem } from "./medicalTypes";

export const useHealthProblem = (id: string) => {
  const [problem, setProblem] = useState<HealthProblem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProblem = async () => {
    setError(null);
    try {
      const response = await http.get(End_Points.Health_Problem_Endpoint(id), { withCredentials: true });
      setProblem(response.data);
    } catch (error: any) {
      setError(healthErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProblem();
  }, [id]);

  return { problem, loading, error, fetchProblem };
};
