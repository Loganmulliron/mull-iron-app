import { createContext, useContext, useEffect, useState } from 'react';
import { useAccess } from '@/lib/access';
import { api, ApiError } from '@/lib/api';
import { clearAuth, clearOfflineCache, loadAuth, saveAuth } from '@/lib/storage';
import { setActiveView } from '@/lib/viewRole';
import type { User } from '@/lib/domain';
import { defaultView, holds, type ViewRole } from '../../../shared/roles';

type AuthValue = {
  ready: boolean;
  user: User | null;
  token: string | null;
  view: ViewRole | null;
  fresh: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signInWithPin: (userId: string, pin: string, view: ViewRole) => Promise<void>;
  setView: (view: ViewRole) => void;
  lockAgain: () => void;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { ready: accessReady, companyOk } = useAccess();
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [view, setViewState] = useState<ViewRole | null>(null);
  const [fresh, setFresh] = useState(false);

  function apply(nextUser: User, nextView: ViewRole) {
    setViewState(nextView);
    setActiveView(nextView);
  }

  useEffect(() => {
    if (!accessReady) return;
    if (!companyOk) {
      setUser(null);
      setToken(null);
      setViewState(null);
      setActiveView(null);
      setReady(true);
      return;
    }
    let cancelled = false;
    (async () => {
      const stored = await loadAuth();
      if (cancelled) return;
      if (!stored) {
        setReady(true);
        return;
      }
      const nextView = defaultView(stored.user);
      setUser(stored.user);
      setToken(stored.token);
      apply(stored.user, nextView);
      setFresh(false);
      setReady(true);
      try {
        const data = await api<{ user: User }>('/api/me', { token: stored.token });
        if (cancelled) return;
        await saveAuth(stored.token, data.user);
        setUser(data.user);
        if (!holds(data.user, nextView)) apply(data.user, defaultView(data.user));
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          await clearAuth();
          if (!cancelled) {
            setUser(null);
            setToken(null);
            setViewState(null);
            setActiveView(null);
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [accessReady, companyOk]);

  async function signIn(email: string, password: string) {
    const data = await api<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    await saveAuth(data.token, data.user);
    setToken(data.token);
    setUser(data.user);
    apply(data.user, defaultView(data.user));
    setFresh(true);
  }

  async function signInWithPin(userId: string, pin: string, nextView: ViewRole) {
    const data = await api<{ token: string; user: User; view: ViewRole }>('/api/auth/pin', {
      method: 'POST',
      body: { userId, pin, view: nextView },
    });
    await saveAuth(data.token, data.user);
    setToken(data.token);
    setUser(data.user);
    apply(data.user, data.view);
    setFresh(true);
  }

  function setView(next: ViewRole) {
    if (!user || !holds(user, next)) return;
    apply(user, next);
  }

  function lockAgain() {
    setFresh(false);
  }

  async function signOut() {
    try {
      if (token) await api('/api/auth/logout', { method: 'POST', token });
    } catch {
      /* a dead session still clears this device */
    }
    await clearAuth();
    await clearOfflineCache();
    setToken(null);
    setUser(null);
    setViewState(null);
    setActiveView(null);
    setFresh(false);
  }

  return (
    <AuthContext.Provider value={{ ready, user, token, view, fresh, signIn, signInWithPin, setView, lockAgain, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider is missing.');
  return value;
}
