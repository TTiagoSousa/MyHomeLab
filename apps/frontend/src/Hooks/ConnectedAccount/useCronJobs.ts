import { useEffect, useState } from 'react';
import { End_Points } from '../../Service/endPoints';
import http from '../../Service/httpService';
import i18n from '../../i18n';
import { useAlert } from '../../Contexts/Alert_Context';

export interface CronJobRun {
  startedAt: string;
  finishedAt: string | null;
  ok: boolean;
  count: number | null;
  error: string | null;
  trigger: 'schedule' | 'manual';
}

export type CronStopReason = 'account' | 'failures';

export interface CronJob {
  key: string;
  intervalMinutes: number;
  time: string | null;
  intervals: number[];
  options: Record<string, unknown> | null;
  enabled: boolean;
  stopped: CronStopReason | null;
  failCount: number;
  lastDetail: Record<string, unknown> | null;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastOk: boolean | null;
  lastCount: number | null;
  lastError: string | null;
  running: boolean;
  runs: CronJobRun[];
  warning?: string;
}

export type CronScope = { kind: 'account' | 'server'; id: string | undefined };

const RUNNING_REFRESH_MS = 3000;

const endpoints = (scope: CronScope, id: string) =>
  scope.kind === 'server'
    ? {
        list: End_Points.Server_Cron_Jobs_Endpoint(id),
        job: (key: string) => End_Points.Server_Cron_Job_Endpoint(id, key),
        run: (key: string) => End_Points.Server_Cron_Job_Run_Endpoint(id, key),
        enabled: (key: string) => End_Points.Server_Cron_Job_Enabled_Endpoint(id, key),
      }
    : {
        list: End_Points.Cron_Jobs_Endpoint(id),
        job: (key: string) => End_Points.Cron_Job_Endpoint(id, key),
        run: (key: string) => End_Points.Cron_Job_Run_Endpoint(id, key),
        enabled: (key: string) => End_Points.Cron_Job_Enabled_Endpoint(id, key),
      };

export const cronJobLabelKey = (key: string) => key.replace(/\./g, '_');

const errorMessage = (error: unknown) => {
  const failure = error as { response?: { data?: { message?: string } }; message?: string };
  return failure.response?.data?.message || failure.message || i18n.t('common:errors.generic');
};

export const useCronJobs = (scope: CronScope) => {
  const accountId = scope.id;
  const [jobs, setJobs] = useState<CronJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [watching, setWatching] = useState<{ key: string; after: string | null } | null>(null);
  const [checkedAt, setCheckedAt] = useState(0);
  const { setAlert } = useAlert();

  const replace = (job: CronJob) => setJobs((current) => current.map((entry) => (entry.key === job.key ? job : entry)));

  const fetchJobs = async () => {
    if (!accountId) return;
    try {
      const response = await http.get<CronJob[]>(endpoints(scope, accountId).list, { withCredentials: true });
      setJobs(response.data);
    } catch (error) {
      setAlert({ open: true, message: errorMessage(error), type: 'error' });
    } finally {
      setLoading(false);
      setCheckedAt(Date.now());
    }
  };

  useEffect(() => {
    if (!watching && !jobs.some((job) => job.running)) return;
    const timer = setTimeout(fetchJobs, RUNNING_REFRESH_MS);
    return () => clearTimeout(timer);
  }, [jobs, watching, checkedAt]);

  useEffect(() => {
    const job = jobs.find((entry) => entry.key === watching?.key);
    if (!job || job.running || job.lastRunAt === watching?.after) return;
    setWatching(null);
    setAlert({
      open: true,
      message: job.lastOk
        ? i18n.t(`addons:cronJobs.jobs.${cronJobLabelKey(job.key)}.result`, { count: job.lastCount ?? 0 })
        : job.lastError || i18n.t('addons:cronJobs.failed'),
      type: job.lastOk ? 'success' : 'error',
    });
  }, [jobs, watching]);

  const showSaved = (job: CronJob) =>
    setAlert(
      job.warning
        ? { open: true, message: job.warning, type: 'warning' }
        : { open: true, message: i18n.t('addons:cronJobs.saved'), type: 'success' },
    );

  const saveInterval = async (key: string, intervalMinutes: number, options: Record<string, unknown> | undefined, time: string | null) => {
    if (!accountId) return false;
    setBusy(key);
    try {
      const response = await http.put<CronJob>(endpoints(scope, accountId).job(key), { intervalMinutes, time, ...(options ? { options } : {}) }, { withCredentials: true });
      replace(response.data);
      showSaved(response.data);
      return true;
    } catch (error) {
      setAlert({ open: true, message: errorMessage(error), type: 'error' });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const setEnabled = async (key: string, enabled: boolean) => {
    if (!accountId) return;
    setBusy(key);
    try {
      const response = await http.put<CronJob>(endpoints(scope, accountId).enabled(key), { enabled }, { withCredentials: true });
      replace(response.data);
      showSaved(response.data);
    } catch (error) {
      setAlert({ open: true, message: errorMessage(error), type: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const runNow = async (key: string) => {
    if (!accountId) return;
    setBusy(key);
    const after = jobs.find((job) => job.key === key)?.lastRunAt ?? null;
    try {
      const response = await http.post<CronJob>(endpoints(scope, accountId).run(key), {}, { withCredentials: true });
      setWatching({ key, after });
      replace(response.data);
    } catch (error) {
      setAlert({ open: true, message: errorMessage(error), type: 'error' });
    } finally {
      setBusy(null);
    }
  };

  return { jobs, loading, busy, fetchJobs, saveInterval, setEnabled, runNow };
};
