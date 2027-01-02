import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { healthErrorMessage } from "./healthErrors";
import type { VisitPrep } from "./visitPrepTypes";

export const useVisitPrep = (appointmentId: string) => {
  const [prep, setPrep] = useState<VisitPrep | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchPrep = async () => {
    setLoading(true);
    try {
      const response = await http.get(End_Points.Health_Medical_Visit_Prep_Endpoint(appointmentId), { withCredentials: true });
      setPrep(response.data);
      setError("");
    } catch (error: any) {
      setError(healthErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPrep();
  }, [appointmentId]);

  return { prep, loading, error };
};
