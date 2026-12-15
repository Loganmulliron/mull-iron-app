import { createContext, useContext, useEffect, useState } from 'react';
import { SITE_PLANS } from '../../../content/sitePlans';
import type { PlanInput, SitePlan } from '../../../shared/plans';
import { useAccess } from '@/lib/access';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { getItem, readSecret, setItem } from '@/lib/storage';

type PlansValue = {
  ready: boolean;
  plans: SitePlan[];
  selected: SitePlan | null;
  needsPick: boolean;
  offline: boolean;
  choose: (id: string) => void;
  savePlan: (plan: SitePlan) => Promise<SitePlan>;
  createPlan: (input: PlanInput) => Promise<SitePlan>;
  removePlan: (id: string) => Promise<void>;
};

const PlansContext = createContext<PlansValue | null>(null);
const SHOP_PLAN = 'plan-shop';

function remember(plans: SitePlan[]) {
  void setItem('mull_plans', JSON.stringify(plans));
}

export function PlansProvider({ children }: { children: React.ReactNode }) {
  const { companyOk, generation } = useAccess();
  const { ready: authReady, user, token } = useAuth();
  const [plans, setPlans] = useState<SitePlan[]>(SITE_PLANS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (!companyOk || !authReady) return;
    let cancelled = false;
    (async () => {
      const [storedId, cached] = await Promise.all([getItem('mull_plan_id'), getItem('mull_plans')]);
      if (cancelled) return;
      if (cached) {
        try {
          const parsed = JSON.parse(cached) as SitePlan[];
          if (parsed.length) setPlans(parsed);
        } catch {
          /* keep the bundled plans */
        }
      }
      if (storedId) setSelectedId(storedId);
      else if (user?.role === 'shop') setSelectedId(SHOP_PLAN);
      setReady(true);
      try {
        const code = (await readSecret('mull_company_code')) || '';
        const data = await api<{ plans: SitePlan[] }>(`/api/plans${code ? `?company=${encodeURIComponent(code)}` : ''}`);
        if (cancelled) return;
        if (data.plans.length) {
          setPlans(data.plans);
          setOffline(false);
          remember(data.plans);
        }
      } catch {
        if (!cancelled) setOffline(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [companyOk, authReady, user?.role, generation]);

  function choose(id: string) {
    setSelectedId(id);
    void setItem('mull_plan_id', id);
  }

  async function savePlan(plan: SitePlan) {
    const data = await api<{ plan: SitePlan }>(`/api/plans/${plan.id}`, {
      method: 'PUT',
      token,
      body: plan,
    });
    const next = plans.map((item) => (item.id === data.plan.id ? data.plan : item));
    setPlans(next);
    setOffline(false);
    remember(next);
    return data.plan;
  }

  async function createPlan(input: PlanInput) {
    const data = await api<{ plan: SitePlan }>('/api/plans', {
      method: 'POST',
      token,
      body: input,
    });
    const next = [...plans, data.plan].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    setPlans(next);
    setOffline(false);
    remember(next);
    return data.plan;
  }

  async function removePlan(id: string) {
    await api(`/api/plans/${id}`, { method: 'DELETE', token });
    const next = plans.filter((plan) => plan.id !== id);
    setPlans(next);
    if (selectedId === id) {
      setSelectedId(null);
      void setItem('mull_plan_id', '');
    }
    remember(next);
  }

  const selected = plans.find((plan) => plan.id === selectedId) ?? null;
  return (
    <PlansContext.Provider
      value={{
        ready,
        plans,
        selected,
        needsPick: ready && !selected,
        offline,
        choose,
        savePlan,
        createPlan,
        removePlan,
      }}
    >
      {children}
    </PlansContext.Provider>
  );
}

export function usePlans(): PlansValue {
  const value = useContext(PlansContext);
  if (!value) throw new Error('PlansProvider is missing.');
  return value;
}
