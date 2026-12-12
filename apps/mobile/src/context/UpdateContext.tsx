import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import * as api from '../api/endpoints';
import type { AndroidRelease } from '../api/types';
import { useAppActive } from '../hooks/useAppActive';
import { appVersion, isNewer } from '../utils/version';

interface UpdateValue {
  release: AndroidRelease | null;
  dismiss: () => void;
}

const UpdateContext = createContext<UpdateValue | null>(null);

const CHECK_EVERY_MS = 60 * 60_000;

export const UpdateProvider = ({ children }: { children: ReactNode }) => {
  const [release, setRelease] = useState<AndroidRelease | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState(0);

  const fetchRelease = async () => {
    try {
      const latest = await api.androidRelease();
      setCheckedAt(Date.now());
      setRelease(latest.version && latest.downloadUrl && isNewer(latest.version, appVersion()) ? latest : null);
    } catch {
      setRelease(null);
    }
  };

  useEffect(() => {
    fetchRelease();
  }, []);

  useAppActive(() => {
    if (Date.now() - checkedAt >= CHECK_EVERY_MS) fetchRelease();
  });

  const shown = release && release.version !== dismissed ? release : null;

  return (
    <UpdateContext.Provider value={{ release: shown, dismiss: () => setDismissed(release?.version ?? null) }}>
      {children}
    </UpdateContext.Provider>
  );
};

export const useUpdate = () => {
  const value = useContext(UpdateContext);
  if (!value) throw new Error('useUpdate outside UpdateProvider');
  return value;
};
