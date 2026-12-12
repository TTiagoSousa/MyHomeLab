import { useEffect, useRef, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { errorMessage, type UpdateStatus, type VersionOverview } from "./types";

const POLL_MS = 2000;

export const useSystemUpdate = () => {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [restarting, setRestarting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const timer = useRef<number | null>(null);
  const target = useRef<string | null>(null);
  const previousRun = useRef<string | null>(null);

  const mounted = useRef(true);

  const schedule = () => {
    if (!mounted.current) return;
    timer.current = window.setTimeout(() => void poll(), POLL_MS);
  };
  const stop = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };

  const poll = async () => {
    try {
      const response = await http.get<UpdateStatus>(End_Points.System_Update_Status_Endpoint(), {
        withCredentials: true,
      });
      let next = response.data;
      if (previousRun.current && next.startedAt === previousRun.current) {
        next = { ...next, state: 'queued', target: target.current, step: null, message: null, log: [] };
      }
      setStatus(next);
      setRestarting(false);

      if (next.state === 'failed') {
        stop();
        return;
      }
      if (next.state === 'success') {
        const version = await http.get<VersionOverview>(End_Points.System_Version_Endpoint(), {
          withCredentials: true,
        });
        if (!target.current || version.data.installed.version === target.current) {
          stop();
          setDone(true);
          return;
        }
      }
    } catch {
      setRestarting(true);
    }
    schedule();
  };

  const start = async (version: string) => {
    setError('');
    setDone(false);
    target.current = version;
    try {
      const before = await http.get<UpdateStatus>(End_Points.System_Update_Status_Endpoint(), {
        withCredentials: true,
      });
      previousRun.current = before.data.startedAt;
      const response = await http.post<UpdateStatus>(
        End_Points.System_Update_Endpoint(),
        { version },
        { withCredentials: true },
      );
      setStatus(response.data);
      schedule();
      return true;
    } catch (error) {
      setError(errorMessage(error));
      return false;
    }
  };

  const follow = (version: string | null) => {
    target.current = version;
    previousRun.current = null;
    stop();
    void poll();
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stop();
    };
  }, []);

  return { status, restarting, done, error, start, follow };
};
