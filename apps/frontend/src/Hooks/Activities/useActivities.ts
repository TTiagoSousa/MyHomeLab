import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import i18n from "../../i18n";
import { healthErrorMessage } from "../Health/healthErrors";
import { browserTimeZone } from "../../Pages/Private/Health/Shared/healthFormat";
import type {
  ActivitiesData,
  ActivityCategoryPayload,
  ActivityGoalPayload,
  ActivityPayload,
  ActivitySessionPayload,
} from "./activityTypes";

export const useActivities = () => {
  const [data, setData] = useState<ActivitiesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { setAlert } = useAlert();

  const fetchActivities = async () => {
    setError(null);
    try {
      const response = await http.get(End_Points.Activities_Endpoint(), { withCredentials: true });
      setData(response.data);
    } catch (error) {
      setError(healthErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchActivities();
  }, []);

  const save = async (request: () => Promise<unknown>, message: string): Promise<string | null> => {
    setSaving(true);
    try {
      await request();
      setAlert({ open: true, message: i18n.t(message), type: 'success' });
      await fetchActivities();
      return null;
    } catch (error) {
      return healthErrorMessage(error);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (url: string) => {
    try {
      await http.delete(url, { withCredentials: true });
      await fetchActivities();
    } catch (error) {
      setAlert({ open: true, message: healthErrorMessage(error), type: 'error' });
    }
  };

  const saveCategory = (payload: ActivityCategoryPayload, id?: string) =>
    save(
      () =>
        id
          ? http.put(End_Points.Activity_Category_By_Id_Endpoint(id), payload, { withCredentials: true })
          : http.post(End_Points.Activity_Categories_Endpoint(), payload, { withCredentials: true }),
      'activities:saved.category',
    );

  const saveActivity = (payload: ActivityPayload, id?: string) =>
    save(
      () =>
        id
          ? http.put(End_Points.Activity_By_Id_Endpoint(id), payload, { withCredentials: true })
          : http.post(End_Points.Activities_Endpoint(), payload, { withCredentials: true }),
      'activities:saved.activity',
    );

  const saveGoal = (payload: ActivityGoalPayload, id?: string) =>
    save(
      () =>
        id
          ? http.put(End_Points.Activity_Goal_By_Id_Endpoint(id), payload, { withCredentials: true })
          : http.post(End_Points.Activity_Goals_Endpoint(), payload, { withCredentials: true }),
      'activities:saved.goal',
    );

  const saveSession = (payload: ActivitySessionPayload, id?: string) =>
    save(
      () =>
        id
          ? http.put(End_Points.Activity_Session_By_Id_Endpoint(id), payload, { withCredentials: true })
          : http.post(End_Points.Activity_Sessions_Endpoint(), payload, { withCredentials: true }),
      'activities:saved.session',
    );

  const start = async (activityId: string) => {
    try {
      await http.post(
        End_Points.Activity_Session_Start_Endpoint(),
        { activityId, timeZone: browserTimeZone(new Date()) },
        { withCredentials: true },
      );
      await fetchActivities();
    } catch (error) {
      setAlert({ open: true, message: healthErrorMessage(error), type: 'error' });
    }
  };

  const stop = async (sessionId: string) => {
    try {
      const response = await http.post(End_Points.Activity_Session_Stop_Endpoint(sessionId), {}, { withCredentials: true });
      const message = response.data?.deleted ? 'activities:timer.tooShort' : 'activities:saved.session';
      setAlert({ open: true, message: i18n.t(message), type: response.data?.deleted ? 'info' : 'success' });
      await fetchActivities();
    } catch (error) {
      setAlert({ open: true, message: healthErrorMessage(error), type: 'error' });
    }
  };

  return {
    data,
    loading,
    saving,
    error,
    fetchActivities,
    saveCategory,
    saveActivity,
    saveGoal,
    saveSession,
    start,
    stop,
    removeCategory: (id: string) => remove(End_Points.Activity_Category_By_Id_Endpoint(id)),
    removeActivity: (id: string) => remove(End_Points.Activity_By_Id_Endpoint(id)),
    removeGoal: (id: string) => remove(End_Points.Activity_Goal_By_Id_Endpoint(id)),
    removeSession: (id: string) => remove(End_Points.Activity_Session_By_Id_Endpoint(id)),
  };
};
