import { useEffect, useState } from 'react';
import { errorText } from '../../api/errorText';
import { addWater, healthDay, recordDose, type HealthDay } from '../../api/health';
import { useNotice } from '../../context/NoticeContext';

export const useHealthDay = (day: string) => {
  const { notify } = useNotice();
  const [data, setData] = useState<HealthDay | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const fetchDay = async () => {
    try {
      setData(await healthDay(day));
      setError('');
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    fetchDay();
  }, [day]);

  const refresh = () => {
    setRefreshing(true);
    fetchDay();
  };

  const run = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await action();
      await fetchDay();
    } catch (failure) {
      notify(errorText(failure), 'error');
    } finally {
      setBusy('');
    }
  };

  const drink = (ml: number) =>
    run(`water|${ml}`, () => addWater(ml, data && data.day !== data.today ? new Date(`${day}T12:00:00`) : new Date()));

  const dose = (medicationId: string, status: 'TAKEN' | 'SKIPPED', scheduledAt: string) =>
    run(`${medicationId}|${scheduledAt}`, () => recordDose(medicationId, status, scheduledAt));

  return { data, loading, refreshing, error, busy, refresh, drink, dose };
};
