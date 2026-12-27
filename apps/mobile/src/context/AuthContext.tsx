import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ApiError, NETWORK_ERROR, onUnauthorized, setServerUrl } from '../api/client';
import * as api from '../api/endpoints';
import type { SessionUser } from '../api/types';
import { stopBackgroundAlerts } from '../background/backgroundAlerts';
import { useAppActive } from '../hooks/useAppActive';
import { isLogoutPending, loadPrefs, saveLogoutPending, saveSignIn, saveSignOut } from '../utils/prefs';

type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

interface AuthValue {
  status: AuthStatus;
  user: SessionUser | null;
  server: string;
  lastUsername: string;
  signIn: (server: string, username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

const SESSION_RETRY_MS = 15_000;

const normalizeServer = (value: string) => {
  const trimmed = value.trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<SessionUser | null>(null);
  const [server, setServer] = useState('');
  const [lastUsername, setLastUsername] = useState('');

  const fetchUser = async () => {
    try {
      setUser(await api.me());
      setStatus('signedIn');
    } catch (error) {
      setStatus(error instanceof ApiError && error.status === 401 ? 'signedOut' : 'signedIn');
    }
  };

  const finishPendingLogout = async () => {
    if (!(await isLogoutPending())) return;
    try {
      await api.logout();
      await saveLogoutPending(false);
    } catch (error) {
      if (error instanceof ApiError && error.status !== NETWORK_ERROR) await saveLogoutPending(false);
    }
  };

  const fetchSession = async () => {
    const prefs = await loadPrefs();
    setServer(prefs.server);
    setLastUsername(prefs.username);
    setServerUrl(prefs.server);
    if (prefs.signedOut || !prefs.username) {
      setStatus('signedOut');
      finishPendingLogout();
      return;
    }
    await fetchUser();
  };

  useEffect(() => {
    onUnauthorized(() => {
      setUser(null);
      setStatus('signedOut');
    });
    fetchSession();
  }, []);

  useEffect(() => {
    if (status !== 'signedIn' || user) return;
    const timer = setInterval(fetchUser, SESSION_RETRY_MS);
    return () => clearInterval(timer);
  }, [status, user]);

  useAppActive(() => {
    if (status === 'signedIn' && !user) fetchUser();
    if (status === 'signedOut') finishPendingLogout();
  });

  const signIn = async (serverInput: string, username: string, password: string) => {
    const nextServer = normalizeServer(serverInput);
    await finishPendingLogout();
    setServerUrl(nextServer);
    await api.login(username.trim(), password);
    const session = await api.me();
    await saveSignIn(nextServer, username.trim());
    setServer(nextServer);
    setLastUsername(username.trim());
    setUser(session);
    setStatus('signedIn');
  };

  const signOut = async () => {
    try {
      await api.logout();
    } catch (error) {
      if (!(error instanceof ApiError) || error.status === NETWORK_ERROR) await saveLogoutPending(true);
    }
    await saveSignOut();
    stopBackgroundAlerts().catch(() => undefined);
    setUser(null);
    setStatus('signedOut');
  };

  return (
    <AuthContext.Provider value={{ status, user, server, lastUsername, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth outside AuthProvider');
  return value;
};
