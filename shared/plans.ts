export type PlanKind = 'job' | 'shop' | 'standard';

export type NotifyParty = 'gc' | 'medic' | 'company' | 'union' | 'osha' | 'other';

export type PlanStep =
  | { id: string; type: 'action'; text: string }
  | { id: string; type: '911' }
  | { id: string; type: 'injury' }
  | { id: string; type: 'person'; name: string; role: string; phone: string; party: NotifyParty };

export type SitePlan = {
  id: string;
  name: string;
  kind: PlanKind;
  jobNumber: string;
  example: boolean;
  exampleLabel: string;
  address: string;
  hospital: string;
  notes: string;
  sortOrder: number;
  steps: PlanStep[];
  latitude?: number;
  longitude?: number;
};

export type PlanInput = {
  name: string;
  kind: PlanKind;
  jobNumber: string;
  example: boolean;
  exampleLabel: string;
  address: string;
  hospital: string;
  notes: string;
  steps: PlanStep[];
};

export type ChecklistEntry =
  | { id: string; kind: 'step'; text: string }
  | { id: string; kind: '911' }
  | { id: string; kind: 'person'; name: string; role: string; phone: string; party: NotifyParty };

const PARTIES = new Set<NotifyParty>(['gc', 'medic', 'company', 'union', 'osha', 'other']);

export function isSeriousGroup(group: string): boolean {
  return group === 'Life-threatening' || group === 'Serious injury';
}

export function isGcParty(party: NotifyParty): boolean {
  return party === 'gc' || party === 'osha';
}

/** 911 stays above every GC and OSHA call. Returns a message when the order is wrong. */
export function planOrderError(steps: PlanStep[]): string | null {
  const nine = steps.findIndex((step) => step.type === '911');
  const injury = steps.findIndex((step) => step.type === 'injury');
  if (steps.filter((step) => step.type === '911').length !== 1) return 'The plan needs one Call 911 step.';
  if (steps.filter((step) => step.type === 'injury').length !== 1) {
    return 'The plan needs one spot for the first-aid steps.';
  }
  const blocked = steps.findIndex((step) => step.type === 'person' && isGcParty(step.party));
  if (blocked >= 0 && blocked < nine) return 'Call 911 has to stay above the GC and OSHA calls.';
  if (injury < 0 || nine < 0) return 'The plan needs Call 911 and the first-aid steps.';
  return null;
}

function clean(value: unknown, max: number): string {
  return String(value ?? '').trim().slice(0, max);
}

export function readPlanInput(body: unknown): { ok: true; value: PlanInput } | { ok: false; error: string } {
  const raw = (body ?? {}) as Record<string, unknown>;
  const kind = String(raw.kind ?? 'job');
  if (kind !== 'job' && kind !== 'shop' && kind !== 'standard') {
    return { ok: false, error: 'Pick job, shop, or other.' };
  }
  const name = clean(raw.name, 80);
  if (name.length < 2) return { ok: false, error: 'Enter a name for this plan.' };
  const stepsIn = Array.isArray(raw.steps) ? raw.steps : [];
  if (stepsIn.length > 40) return { ok: false, error: 'That plan has too many steps.' };
  const steps: PlanStep[] = [];
  const seen = new Set<string>();
  stepsIn.forEach((item, index) => {
    const row = (item ?? {}) as Record<string, unknown>;
    const type = String(row.type ?? '');
    let id = clean(row.id, 40);
    if (!id || seen.has(id)) id = `${type || 'step'}-${index + 1}`;
    seen.add(id);
    if (type === '911') {
      steps.push({ id, type: '911' });
      return;
    }
    if (type === 'injury') {
      steps.push({ id, type: 'injury' });
      return;
    }
    if (type === 'action') {
      const text = clean(row.text, 400);
      if (text.length < 2) return;
      steps.push({ id, type: 'action', text });
      return;
    }
    if (type === 'person') {
      const personName = clean(row.name, 80);
      const role = clean(row.role, 80);
      const phone = clean(row.phone, 40);
      const party = String(row.party ?? 'other') as NotifyParty;
      if (personName.length < 2 || role.length < 2) return;
      if (phone.replace(/\D/g, '').length < 7 && phone !== '911') return;
      if (!PARTIES.has(party)) return;
      steps.push({ id, type: 'person', name: personName, role, phone, party });
    }
  });
  const order = planOrderError(steps);
  if (order) return { ok: false, error: order };
  return {
    ok: true,
    value: {
      name,
      kind,
      jobNumber: clean(raw.jobNumber, 40),
      example: raw.example === true,
      exampleLabel: clean(raw.exampleLabel, 140),
      address: clean(raw.address, 240),
      hospital: clean(raw.hospital, 240),
      notes: clean(raw.notes, 600),
      steps,
    },
  };
}

function lift911(items: ChecklistEntry[]): ChecklistEntry[] {
  const blocked = (item: ChecklistEntry) => item.kind === 'person' && isGcParty(item.party);
  const firstBlocked = items.findIndex(blocked);
  const nine = items.findIndex((item) => item.kind === '911');
  if (firstBlocked < 0 || nine < 0 || nine < firstBlocked) return items;
  const next = items.slice();
  const [call] = next.splice(nine, 1);
  next.splice(next.findIndex(blocked), 0, call);
  return next;
}

/** One numbered list: first aid for this injury, plus this site's calls in order. */
export function combineChecklist(
  scenario: { group: string; steps: string[] },
  plan: Pick<SitePlan, 'steps'>,
): ChecklistEntry[] {
  const items: ChecklistEntry[] = [];
  let sawInjury = false;
  for (const step of plan.steps) {
    if (step.type === 'action') items.push({ id: step.id, kind: 'step', text: step.text });
    else if (step.type === '911') items.push({ id: step.id, kind: '911' });
    else if (step.type === 'person') {
      items.push({
        id: step.id,
        kind: 'person',
        name: step.name,
        role: step.role,
        phone: step.phone,
        party: step.party,
      });
    } else if (step.type === 'injury') {
      sawInjury = true;
      scenario.steps.forEach((text, index) => {
        items.push({ id: `${step.id}-${index}`, kind: 'step', text });
      });
    }
  }
  if (!sawInjury) {
    const extra = scenario.steps.map((text, index) => ({
      id: `injury-fallback-${index}`,
      kind: 'step' as const,
      text,
    }));
    const nine = items.findIndex((item) => item.kind === '911');
    items.splice(nine >= 0 ? nine + 1 : 0, 0, ...extra);
  }
  if (!items.some((item) => item.kind === '911')) items.unshift({ id: '911-fallback', kind: '911' });
  return isSeriousGroup(scenario.group) ? lift911(items) : items;
}
