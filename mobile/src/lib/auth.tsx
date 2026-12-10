import { createContext, useContext, useEffect, useState } from 'react';
import { useAccess } from '@/lib/access';
import { api, ApiError } from '@/lib/api';
import { clearAuth, loadAuth, saveAuth } from '@/lib/storage';
import type { User } from '@/lib/domain';

type AuthValue = {
  ready: boolean;
  user: User | null;
  token: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { ready: accessReady, companyOk } = useAccess();
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    if (!accessReady) return;
    if (!companyOk) {
      setUser(null);
      setToken(null);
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
      setUser(stored.user);
      setToken(stored.token);
      setReady(true);
      try {
        const data = await api<{ user: User }>('/api/me', { token: stored.token });
        if (cancelled) return;
        await saveAuth(stored.token, data.user);
        setUser(data.user);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          await clearAuth();
          if (!cancelled) {
            setUser(null);
            setToken(null);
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
  }

  async function signOut() {
    await clearAuth();
    setToken(null);
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ ready, user, token, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider is missing.');
  return value;
}
