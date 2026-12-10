import { createContext, useContext, useEffect, useState } from 'react';
import { useAccess } from '@/lib/access';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { SITES, type JobSite } from '@/lib/guide';
import { getItem, setItem } from '@/lib/storage';

type SitesValue = {
  sites: JobSite[];
  selected: JobSite;
  setSelectedId: (id: string) => void;
  saveSite: (site: JobSite) => Promise<void>;
  offline: boolean;
};

const SitesContext = createContext<SitesValue | null>(null);

export function SitesProvider({ children }: { children: React.ReactNode }) {
  const { companyOk, generation } = useAccess();
  const { token } = useAuth();
  const [sites, setSites] = useState<JobSite[]>(SITES);
  const [selectedId, setSelectedIdState] = useState(SITES[0].id);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (!companyOk) return;
    let cancelled = false;
    (async () => {
      const [storedId, cached] = await Promise.all([getItem('mull_site_id'), getItem('mull_sites')]);
      if (cancelled) return;
      if (cached) {
        try {
          const parsed = JSON.parse(cached) as JobSite[];
          if (parsed.length) setSites(parsed);
        } catch {
          /* keep the bundled cards */
        }
      }
      if (storedId) setSelectedIdState(storedId);
      try {
        const data = await api<{ sites: JobSite[] }>('/api/sites');
        if (cancelled) return;
        if (data.sites.length) {
          setSites(data.sites);
          setOffline(false);
          await setItem('mull_sites', JSON.stringify(data.sites));
        }
      } catch {
        if (!cancelled) setOffline(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [companyOk, generation]);

  function setSelectedId(id: string) {
    setSelectedIdState(id);
    void setItem('mull_site_id', id);
  }

  async function saveSite(site: JobSite) {
    const data = await api<{ site: JobSite }>(`/api/sites/${site.id}`, {
      method: 'PUT',
      token,
      body: site,
    });
    const next = sites.map((item) => (item.id === data.site.id ? data.site : item));
    setSites(next);
    setOffline(false);
    await setItem('mull_sites', JSON.stringify(next));
  }

  const selected = sites.find((site) => site.id === selectedId) ?? sites[0];
  return (
    <SitesContext.Provider value={{ sites, selected, setSelectedId, saveSite, offline }}>
      {children}
    </SitesContext.Provider>
  );
}

export function useSites(): SitesValue {
  const value = useContext(SitesContext);
  if (!value) throw new Error('SitesProvider is missing.');
  return value;
}
