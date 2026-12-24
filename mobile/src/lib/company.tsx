import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { applyBrand } from '@/lib/theme';
import { readSecret, writeSecret } from '@/lib/storage';
import type { Company } from '../../../shared/company';

type CompanyValue = {
  company: Company | null;
  setCompany: (company: Company | null) => void;
};

const CompanyContext = createContext<CompanyValue>({ company: null, setCompany: () => undefined });

let bound: (company: Company | null) => void = () => undefined;

export function setActiveCompany(company: Company | null) {
  bound(company);
}

export function CompanyProvider({ children }: { children: ReactNode }) {
  const [company, setCompanyState] = useState<Company | null>(null);

  function setCompany(next: Company | null) {
    applyBrand(next);
    setCompanyState(next);
    if (next) void writeSecret('fieldops_company_id', next.id);
  }

  useEffect(() => {
    bound = setCompany;
    return () => {
      bound = () => undefined;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const code = await readSecret('mull_company_code');
      if (!code) {
        applyBrand(null);
        return;
      }
      try {
        const data = await api<{ company: Company }>('/api/companies/lookup', { method: 'POST', body: { code } });
        if (!cancelled) setCompany(data.company);
      } catch {
        applyBrand(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const value = useMemo(() => ({ company, setCompany }), [company]);
  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>;
}

export function useCompany(): Company | null {
  return useContext(CompanyContext).company;
}

export function useSetCompany(): (company: Company | null) => void {
  return useContext(CompanyContext).setCompany;
}
