import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import i18n from "../../i18n";
import { healthErrorMessage } from "./healthErrors";
import type { DayDiaryPayload, HealthDay } from "./dayTypes";

const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export const useHealthDay = (day: string) => {
  const [data, setData] = useState<HealthDay | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { setAlert } = useAlert();

  const fetchDay = async () => {
    setError(null);
    try {
      const response = await http.get(End_Points.Health_Day_Endpoint(day), { withCredentials: true });
      setData(response.data);
    } catch (error: any) {
      setError(healthErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    fetchDay();
  }, [day]);

  const run = async (key: string, action: () => Promise<unknown>, success?: string) => {
    setBusy(key);
    try {
      await action();
      if (success) setAlert({ open: true, message: success, type: 'success' });
      await fetchDay();
      return null;
    } catch (error: any) {
      const message = healthErrorMessage(error);
      setAlert({ open: true, message, type: 'error' });
      return message;
    } finally {
      setBusy(null);
    }
  };

  const momentOfDay = () => {
    const now = new Date();
    return data && data.day !== data.today ? new Date(`${day}T12:00`) : now;
  };

  const addWater = (ml: number) => {
    const drankAt = momentOfDay();
    return run(
      `water|${ml}`,
      () => http.post(End_Points.Health_Water_Endpoint(), { ml, drankAt: drankAt.toISOString(), timeZone: browserZone() }, { withCredentials: true }),
      i18n.t('health:day.quick.waterAdded', { ml }),
    );
  };

  const recordDose = (medicationId: string, status: 'TAKEN' | 'SKIPPED', scheduledAt: string | null) =>
    run(`${medicationId}|${scheduledAt ?? 'sos'}`, () =>
      http.post(End_Points.Health_Medication_Doses_Endpoint(medicationId), { status, scheduledAt }, { withCredentials: true }),
    );

  const saveDiary = (payload: DayDiaryPayload) =>
    run('diary', () => http.post(End_Points.Health_Diary_Endpoint(), payload, { withCredentials: true }), i18n.t('health:day.diarySaved'));

  const saveNote = (text: string) => {
    const note = data?.note;
    if (note && !text.trim()) return run('note', () => http.delete(End_Points.Health_Diary_By_Id_Endpoint(note.id), { withCredentials: true }));
    const at = new Date(`${day}T21:00`);
    const payload = { at: at.toISOString(), timeZone: browserZone(), kind: 'DAY', bodyArea: null, intensity: null, trigger: null, text: text.trim() };
    return run(
      'note',
      () =>
        note
          ? http.put(End_Points.Health_Diary_By_Id_Endpoint(note.id), payload, { withCredentials: true })
          : http.post(End_Points.Health_Diary_Endpoint(), payload, { withCredentials: true }),
      i18n.t('health:day.note.saved'),
    );
  };

  const checkHabit = (id: string, done: boolean) =>
    run(`habit|${id}`, () => http.put(End_Points.Health_Habit_Check_Endpoint(id, day), { done }, { withCredentials: true }));

  const addHabit = (name: string) =>
    run('habit|new', () => http.post(End_Points.Health_Habits_Endpoint(), { name }, { withCredentials: true }));

  return { data, loading, busy, error, addWater, recordDose, saveDiary, saveNote, checkHabit, addHabit };
};
