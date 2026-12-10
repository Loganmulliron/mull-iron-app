import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { isDemoMode } from '@/lib/demoApi';
import { clearOfflineCache, readSecret, writeSecret } from '@/lib/storage';

const COMPANY_KEY = 'mull_company_ok';
export const DEMO_ACCESS_CODE = '1717';

type AccessValue = {
  ready: boolean;
  companyOk: boolean;
  generation: number;
  unlockCompany: (code: string) => Promise<void>;
  wipeCachedData: () => Promise<void>;
};

const AccessContext = createContext<AccessValue | null>(null);

export function AccessProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [companyOk, setCompanyOk] = useState(false);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const stored = await readSecret(COMPANY_KEY);
      if (!cancelled) {
        setCompanyOk(stored === '1');
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function unlockCompany(code: string) {
    const trimmed = code.trim();
    if (isDemoMode()) {
      if (trimmed !== DEMO_ACCESS_CODE) throw new Error('That access code is not right.');
    } else {
      await api('/api/access/verify', { method: 'POST', body: { code: trimmed } });
    }
    await writeSecret(COMPANY_KEY, '1');
    await writeSecret('mull_company_code', trimmed);
    setCompanyOk(true);
  }

  async function wipeCachedData() {
    await clearOfflineCache();
    setGeneration((value) => value + 1);
  }

  return (
    <AccessContext.Provider value={{ ready, companyOk, generation, unlockCompany, wipeCachedData }}>
      {children}
    </AccessContext.Provider>
  );
}

export function useAccess(): AccessValue {
  const value = useContext(AccessContext);
  if (!value) throw new Error('AccessProvider is missing.');
  return value;
}
