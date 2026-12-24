export type LiftPhase = 'pick' | 'swing' | 'set';
export type LiftPlanStatus = 'draft' | 'submitted' | 'approved' | 'revision_requested';
export type CapacityStatus = 'OK' | 'Critical Lift' | 'Over Capacity';

export type LoadChartPoint = {
  radius: number;
  capacity: number;
};

export type CranePreset = {
  id: string;
  name: string;
  craneWeightLbs: number;
  counterweightLbs: number;
  hookBlockLbs: number;
  outriggerWidthFt: number;
  outriggerLengthFt: number;
  padAreaSqFt: number;
  loadChart: LoadChartPoint[];
};

export type LiftPlanConfig = {
  cranePresetId: string;
  craneName: string;
  craneWeightLbs: number;
  counterweightLbs: number;
  hookBlockLbs: number;
  outriggerWidthFt: number;
  outriggerLengthFt: number;
  padAreaSqFt: number;
  loadChart: LoadChartPoint[];
  buildingWidthFt: number;
  buildingDepthFt: number;
  roofHeightFt: number;
  parapetHeightFt: number;
  setbackFt: number;
  loadWeightLbs: number;
  riggingWeightLbs: number;
  slingAngleDeg: number;
  boomLengthFt: number;
  radiusFt: number;
  slewDeg: number;
  loadHeightFt: number;
  liftPhase: LiftPhase;
  notes: string;
};

export type LiftPlanCalcs = {
  grossLoadLbs: number;
  ratedCapacityLbs: number;
  utilizationPct: number;
  capacityStatus: CapacityStatus;
  boomAngleDeg: number;
  tipHeightFt: number;
  parapetClearanceFt: number;
  clearanceCollision: boolean;
  slingLegTensionLbs: number;
  maxOutriggerReactionLbs: number;
  groundBearingPsf: number;
};

export const CRANE_PRESETS: CranePreset[] = [
  {
    id: 'at-50',
    name: 'Sample Crane — 50 USt All-Terrain',
    craneWeightLbs: 72000,
    counterweightLbs: 18000,
    hookBlockLbs: 900,
    outriggerWidthFt: 22,
    outriggerLengthFt: 24,
    padAreaSqFt: 16,
    loadChart: [
      { radius: 10, capacity: 100000 },
      { radius: 20, capacity: 52000 },
      { radius: 30, capacity: 28000 },
      { radius: 40, capacity: 16000 },
      { radius: 50, capacity: 10000 },
    ],
  },
  {
    id: 'at-90',
    name: 'Sample Crane — 90 USt All-Terrain',
    craneWeightLbs: 108000,
    counterweightLbs: 32000,
    hookBlockLbs: 1400,
    outriggerWidthFt: 26,
    outriggerLengthFt: 28,
    padAreaSqFt: 20,
    loadChart: [
      { radius: 10, capacity: 180000 },
      { radius: 20, capacity: 98000 },
      { radius: 30, capacity: 54000 },
      { radius: 40, capacity: 32000 },
      { radius: 60, capacity: 16000 },
    ],
  },
  {
    id: 'ht-120',
    name: 'Sample Crane — 120 USt Hydraulic Truck',
    craneWeightLbs: 132000,
    counterweightLbs: 44000,
    hookBlockLbs: 1800,
    outriggerWidthFt: 28,
    outriggerLengthFt: 30,
    padAreaSqFt: 24,
    loadChart: [
      { radius: 12, capacity: 240000 },
      { radius: 25, capacity: 120000 },
      { radius: 40, capacity: 62000 },
      { radius: 55, capacity: 34000 },
      { radius: 70, capacity: 18000 },
    ],
  },
];

export function presetById(id: string): CranePreset {
  return CRANE_PRESETS.find((preset) => preset.id === id) ?? CRANE_PRESETS[0];
}

export function defaultLiftPlanConfig(presetId = 'at-50'): LiftPlanConfig {
  const preset = presetById(presetId);
  return {
    cranePresetId: preset.id,
    craneName: preset.name,
    craneWeightLbs: preset.craneWeightLbs,
    counterweightLbs: preset.counterweightLbs,
    hookBlockLbs: preset.hookBlockLbs,
    outriggerWidthFt: preset.outriggerWidthFt,
    outriggerLengthFt: preset.outriggerLengthFt,
    padAreaSqFt: preset.padAreaSqFt,
    loadChart: preset.loadChart.map((point) => ({ ...point })),
    buildingWidthFt: 80,
    buildingDepthFt: 40,
    roofHeightFt: 28,
    parapetHeightFt: 3,
    setbackFt: 36,
    loadWeightLbs: 8000,
    riggingWeightLbs: 400,
    slingAngleDeg: 60,
    boomLengthFt: 70,
    radiusFt: 30,
    slewDeg: 35,
    loadHeightFt: 36,
    liftPhase: 'pick',
    notes: '',
  };
}

export function applyCranePreset(config: LiftPlanConfig, presetId: string): LiftPlanConfig {
  const preset = presetById(presetId);
  return {
    ...config,
    cranePresetId: preset.id,
    craneName: preset.name,
    craneWeightLbs: preset.craneWeightLbs,
    counterweightLbs: preset.counterweightLbs,
    hookBlockLbs: preset.hookBlockLbs,
    outriggerWidthFt: preset.outriggerWidthFt,
    outriggerLengthFt: preset.outriggerLengthFt,
    padAreaSqFt: preset.padAreaSqFt,
    loadChart: preset.loadChart.map((point) => ({ ...point })),
  };
}

function num(value: unknown, fallback = 0): number {
  const next = Number(value);
  return Number.isFinite(next) ? next : fallback;
}

export function readLiftPlanConfig(input: unknown): LiftPlanConfig {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const base = defaultLiftPlanConfig(String(raw.cranePresetId || 'at-50'));
  const chart = Array.isArray(raw.loadChart)
    ? raw.loadChart
      .map((point) => {
        const row = (point && typeof point === 'object' ? point : {}) as Record<string, unknown>;
        return { radius: num(row.radius), capacity: num(row.capacity) };
      })
      .filter((point) => point.radius > 0 && point.capacity > 0)
      .sort((a, b) => a.radius - b.radius)
    : base.loadChart;
  const phase = raw.liftPhase === 'swing' || raw.liftPhase === 'set' ? raw.liftPhase : 'pick';
  return {
    ...base,
    cranePresetId: String(raw.cranePresetId || base.cranePresetId).slice(0, 40),
    craneName: String(raw.craneName || base.craneName).slice(0, 80),
    craneWeightLbs: num(raw.craneWeightLbs, base.craneWeightLbs),
    counterweightLbs: num(raw.counterweightLbs, base.counterweightLbs),
    hookBlockLbs: num(raw.hookBlockLbs, base.hookBlockLbs),
    outriggerWidthFt: num(raw.outriggerWidthFt, base.outriggerWidthFt),
    outriggerLengthFt: num(raw.outriggerLengthFt, base.outriggerLengthFt),
    padAreaSqFt: Math.max(0.1, num(raw.padAreaSqFt, base.padAreaSqFt)),
    loadChart: chart.length ? chart : base.loadChart,
    buildingWidthFt: num(raw.buildingWidthFt, base.buildingWidthFt),
    buildingDepthFt: num(raw.buildingDepthFt, base.buildingDepthFt),
    roofHeightFt: num(raw.roofHeightFt, base.roofHeightFt),
    parapetHeightFt: num(raw.parapetHeightFt, base.parapetHeightFt),
    setbackFt: num(raw.setbackFt, base.setbackFt),
    loadWeightLbs: num(raw.loadWeightLbs, base.loadWeightLbs),
    riggingWeightLbs: num(raw.riggingWeightLbs, base.riggingWeightLbs),
    slingAngleDeg: Math.min(89, Math.max(15, num(raw.slingAngleDeg, base.slingAngleDeg))),
    boomLengthFt: Math.max(1, num(raw.boomLengthFt, base.boomLengthFt)),
    radiusFt: Math.max(1, num(raw.radiusFt, base.radiusFt)),
    slewDeg: num(raw.slewDeg, base.slewDeg),
    loadHeightFt: num(raw.loadHeightFt, base.loadHeightFt),
    liftPhase: phase,
    notes: String(raw.notes ?? '').slice(0, 2000),
  };
}

export function interpolateCapacity(chart: LoadChartPoint[], radiusFt: number): number {
  const points = [...chart].filter((point) => point.radius > 0 && point.capacity > 0).sort((a, b) => a.radius - b.radius);
  if (!points.length) return 0;
  if (radiusFt <= points[0].radius) return points[0].capacity;
  const last = points[points.length - 1];
  if (radiusFt >= last.radius) return last.capacity;
  for (let index = 1; index < points.length; index += 1) {
    const prev = points[index - 1];
    const next = points[index];
    if (radiusFt <= next.radius) {
      const span = next.radius - prev.radius || 1;
      const t = (radiusFt - prev.radius) / span;
      return prev.capacity + (next.capacity - prev.capacity) * t;
    }
  }
  return last.capacity;
}

export function computeLiftPlan(configInput: LiftPlanConfig): LiftPlanCalcs {
  const config = readLiftPlanConfig(configInput);
  const grossLoadLbs = config.loadWeightLbs + config.hookBlockLbs + config.riggingWeightLbs;
  const ratedCapacityLbs = interpolateCapacity(config.loadChart, config.radiusFt);
  const utilizationPct = ratedCapacityLbs > 0 ? (grossLoadLbs / ratedCapacityLbs) * 100 : 0;
  const capacityStatus: CapacityStatus = utilizationPct > 100 ? 'Over Capacity' : utilizationPct >= 75 ? 'Critical Lift' : 'OK';
  const reachRatio = Math.min(1, Math.max(-1, config.radiusFt / config.boomLengthFt));
  const boomAngleDeg = (Math.acos(reachRatio) * 180) / Math.PI;
  const tipHeightFt = config.boomLengthFt * Math.sin((boomAngleDeg * Math.PI) / 180);
  const parapetTop = config.roofHeightFt + config.parapetHeightFt;
  const parapetClearanceFt = config.loadHeightFt - parapetTop;
  const slingRad = (config.slingAngleDeg * Math.PI) / 180;
  const slingLegTensionLbs = (config.loadWeightLbs + config.riggingWeightLbs) / (2 * Math.sin(slingRad));
  const span = Math.max(1, Math.min(config.outriggerWidthFt, config.outriggerLengthFt));
  const totalWeight = config.craneWeightLbs + config.counterweightLbs + grossLoadLbs;
  const maxOutriggerReactionLbs = totalWeight / 4 + (grossLoadLbs * config.radiusFt) / span;
  const groundBearingPsf = maxOutriggerReactionLbs / config.padAreaSqFt;
  return {
    grossLoadLbs,
    ratedCapacityLbs,
    utilizationPct,
    capacityStatus,
    boomAngleDeg,
    tipHeightFt,
    parapetClearanceFt,
    clearanceCollision: parapetClearanceFt < 2,
    slingLegTensionLbs,
    maxOutriggerReactionLbs,
    groundBearingPsf,
  };
}

export function canUseLiftPlans(view: string): boolean {
  return view === 'admin' || view === 'projectManager' || view === 'fieldSuperintendent' || view === 'safetyCoordinator';
}

export function canReviewLiftPlans(user: { role?: string; safetyCoordinator?: boolean }, view: string): boolean {
  return user.role === 'admin' || user.safetyCoordinator === true || view === 'safetyCoordinator' || view === 'admin';
}
