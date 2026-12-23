import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { setActiveCompany } from '@/lib/company';
import { clearOfflineCache, deleteSecret, readSecret, writeSecret } from '@/lib/storage';
import type { Company } from '../../../shared/company';

const PAIR_KEY = 'fieldops_pairing';
export const DEMO_ACCESS_CODE = '1717';

export type Pairing = { token: string; userId: string; name: string; view: string; company: Company };

type AccessValue = {
  ready: boolean;
  companyOk: boolean;
  pairing: Pairing | null;
  generation: number;
  unlockCompany: (code: string) => Promise<void>;
  rememberPairing: (pairing: Pairing) => Promise<void>;
  unlinkDevice: () => Promise<void>;
  wipeCachedData: () => Promise<void>;
};

const AccessContext = createContext<AccessValue | null>(null);

export function AccessProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const raw = await readSecret(PAIR_KEY);
      if (!raw) {
        if (!cancelled) setReady(true);
        return;
      }
      try {
        const stored = JSON.parse(raw) as Pairing;
        const data = await api<{ company: Company; userId: string; name: string }>(`/api/auth/pairing?token=${encodeURIComponent(stored.token)}`);
        if (cancelled) return;
        const next = { ...stored, company: data.company, userId: data.userId, name: data.name, view: stored.view || 'worker' };
        setActiveCompany(data.company);
        setPairing(next);
      } catch {
        await deleteSecret(PAIR_KEY);
        if (!cancelled) setPairing(null);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function rememberPairing(next: Pairing) {
    setActiveCompany(next.company);
    await writeSecret(PAIR_KEY, JSON.stringify(next));
    await writeSecret('mull_company_code', next.company.code);
    setPairing(next);
  }

  async function unlinkDevice() {
    if (pairing?.token) {
      await api('/api/auth/unlink', { method: 'POST', body: { pairingToken: pairing.token } }).catch(() => undefined);
    }
    await deleteSecret(PAIR_KEY);
    await clearOfflineCache({ keepDemo: true });
    setActiveCompany(null);
    setPairing(null);
  }

  async function unlockCompany(code: string) {
    const data = await api<{ company: Company }>('/api/companies/lookup', { method: 'POST', body: { code: code.trim() } });
    await rememberPairing({ token: '', userId: '', name: '', view: 'worker', company: data.company });
  }

  async function wipeCachedData() {
    await clearOfflineCache();
    setGeneration((value) => value + 1);
  }

  return (
    <AccessContext.Provider value={{ ready, companyOk: Boolean(pairing), pairing, generation, unlockCompany, rememberPairing, unlinkDevice, wipeCachedData }}>
      {children}
    </AccessContext.Provider>
  );
}

export function useAccess(): AccessValue {
  const value = useContext(AccessContext);
  if (!value) throw new Error('AccessProvider is missing.');
  return value;
}
