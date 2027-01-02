import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { healthErrorMessage } from "../Health/healthErrors";
import type { ActivitySessionDetail } from "./activityTypes";

export const useActivitySession = (id: string) => {
  const [detail, setDetail] = useState<ActivitySessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSession = async () => {
    setError(null);
    try {
      const response = await http.get(End_Points.Activity_Session_By_Id_Endpoint(id), { withCredentials: true });
      setDetail(response.data);
    } catch (error) {
      setError(healthErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSession();
  }, [id]);

  return { detail, loading, error, fetchSession };
};
