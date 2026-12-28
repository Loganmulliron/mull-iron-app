import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { CraneScene3D, type CameraPreset, type LiftSnapshots } from '@/components/CraneScene3D';
import { Button, ErrorText, TextField, TopBar } from '@/components/ui';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCompany } from '@/lib/company';
import { buildLiftPlanPdf, downloadPdf } from '@/lib/liftPlanPdf';
import { theme } from '@/lib/theme';
import {
  applyCranePreset,
  canReviewLiftPlans,
  canUseLiftPlans,
  computeLiftPlan,
  CRANE_PRESETS,
  defaultLiftPlanConfig,
  type LiftPlanConfig,
  type LiftPlanStatus,
} from '../../../../shared/liftPlan';

type PlanSummary = {
  id: string;
  jobNumber: string;
  title: string;
  status: LiftPlanStatus;
  updatedAt: string;
};

type PlanDetail = PlanSummary & {
  config: LiftPlanConfig;
  calcs: ReturnType<typeof computeLiftPlan>;
  snapshots: LiftSnapshots;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  reviewNotes?: string;
  createdBy?: string;
};

const PHASES = [
  ['pick', 'Pick', 8, 10],
  ['swing', 'Swing', 28, 40],
  ['set', 'Set', 36, 70],
] as const;

export default function LiftPlansScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ job?: string; id?: string }>();
  const { token, user, view } = useAuth();
  const company = useCompany();
  const captureRef = useRef<null | (() => LiftSnapshots)>(null);
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [planId, setPlanId] = useState(typeof params.id === 'string' ? params.id : '');
  const [jobNumber, setJobNumber] = useState(typeof params.job === 'string' ? params.job : '');
  const [title, setTitle] = useState('Job Building lift');
  const [status, setStatus] = useState<LiftPlanStatus>('draft');
  const [config, setConfig] = useState<LiftPlanConfig>(defaultLiftPlanConfig());
  const [camera, setCamera] = useState<CameraPreset>('iso');
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewerName, setReviewerName] = useState('');
  const [reviewedAt, setReviewedAt] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const calcs = useMemo(() => computeLiftPlan(config), [config]);
  const allowed = Boolean(user && view && canUseLiftPlans(view));

  function patch(next: Partial<LiftPlanConfig>) {
    setConfig((current) => ({ ...current, ...next }));
  }

  async function loadList() {
    if (!token) return;
    const query = jobNumber ? `?jobNumber=${encodeURIComponent(jobNumber)}` : '';
    const data = await api<{ plans: PlanSummary[] }>(`/api/lift-plans${query}`, { token });
    setPlans(data.plans);
  }

  async function openPlan(id: string) {
    if (!token) return;
    const data = await api<{ plan: PlanDetail }>(`/api/lift-plans/${id}`, { token });
    setPlanId(data.plan.id);
    setJobNumber(data.plan.jobNumber);
    setTitle(data.plan.title);
    setStatus(data.plan.status);
    setConfig(data.plan.config);
    setReviewNotes(data.plan.reviewNotes ?? '');
    setReviewerName(data.plan.reviewedByName ?? '');
    setReviewedAt(data.plan.reviewedAt ?? null);
  }

  useEffect(() => {
    if (!token || !allowed) return;
    void loadList().catch((err) => setError(errorText(err)));
    if (typeof params.id === 'string' && params.id) void openPlan(params.id).catch((err) => setError(errorText(err)));
  }, [token, allowed, params.id]);

  async function save(nextStatus: LiftPlanStatus) {
    if (!token) return;
    setBusy(true);
    setError('');
    try {
      const snapshots = captureRef.current?.() ?? {};
      const body = { jobNumber, title, status: nextStatus, config, snapshots };
      const data = planId
        ? await api<{ plan: PlanDetail }>(`/api/lift-plans/${planId}`, { method: 'PUT', token, body })
        : await api<{ plan: PlanDetail }>('/api/lift-plans', { method: 'POST', token, body });
      setPlanId(data.plan.id);
      setStatus(data.plan.status);
      setNotice(nextStatus === 'submitted' ? 'Lift plan submitted for safety review.' : 'Lift plan saved.');
      await loadList();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function review(decision: 'approved' | 'revision_requested') {
    if (!token || !planId) return;
    setBusy(true);
    setError('');
    try {
      const data = await api<{ plan: PlanDetail }>(`/api/lift-plans/${planId}/review`, {
        method: 'POST',
        token,
        body: { decision, notes: reviewNotes },
      });
      setStatus(data.plan.status);
      setReviewerName(data.plan.reviewedByName ?? '');
      setReviewedAt(data.plan.reviewedAt ?? null);
      setNotice(decision === 'approved' ? 'Lift plan approved.' : 'Revision requested.');
      await loadList();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function exportPdf() {
    setBusy(true);
    setError('');
    try {
      const snapshots = captureRef.current?.() ?? {};
      const bytes = await buildLiftPlanPdf({
        companyName: company?.displayName ?? 'Company',
        jobNumber: jobNumber || 'Job',
        title,
        status,
        config,
        calcs,
        snapshots,
        reviewerName,
        reviewNotes,
        reviewedAt,
      });
      downloadPdf(bytes, `${jobNumber || 'job'}-lift-plan.pdf`);
      setNotice('Lift plan PDF downloaded.');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (!user || !allowed) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <TopBar title="Lift plans" />
        <Text style={{ padding: 16 }}>Lift plans are for office and safety roles.</Text>
      </View>
    );
  }

  const fields: Array<[keyof LiftPlanConfig, string]> = [
    ['counterweightLbs', 'Counterweight lb'],
    ['hookBlockLbs', 'Hook block lb'],
    ['outriggerWidthFt', 'Outrigger width ft'],
    ['outriggerLengthFt', 'Outrigger length ft'],
    ['padAreaSqFt', 'Pad area sq ft'],
    ['buildingWidthFt', 'Building width ft'],
    ['buildingDepthFt', 'Building depth ft'],
    ['roofHeightFt', 'Roof height ft'],
    ['parapetHeightFt', 'Parapet height ft'],
    ['setbackFt', 'Setback ft'],
    ['loadWeightLbs', 'Load weight lb'],
    ['riggingWeightLbs', 'Rigging weight lb'],
    ['slingAngleDeg', 'Sling angle deg'],
    ['boomLengthFt', 'Boom length ft'],
    ['radiusFt', 'Lift radius ft'],
    ['slewDeg', 'Slew deg'],
    ['loadHeightFt', 'Load height ft'],
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <TopBar title="Lift plans" subtitle="Crane lift planning" />
      <ScrollView testID="lift-plans-page" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
        <ErrorText text={error} />
        {notice ? <Text testID="lift-notice" style={{ color: theme.green, fontWeight: '700' }}>{notice}</Text> : null}
        <View style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 14, gap: 8 }}>
          <Text style={{ fontWeight: '800' }}>Saved lift plans</Text>
          {plans.map((plan) => (
            <Pressable key={plan.id} testID={`lift-plan-${plan.id}`} onPress={() => void openPlan(plan.id)}>
              <Text>{plan.jobNumber} · {plan.title} · {plan.status}</Text>
            </Pressable>
          ))}
          {!plans.length ? <Text style={{ color: theme.muted }}>No lift plans saved yet.</Text> : null}
          <Button testID="lift-new" label="New lift plan" tone="outline" onPress={() => { setPlanId(''); setStatus('draft'); setConfig(defaultLiftPlanConfig()); setTitle('Job Building lift'); }} />
        </View>
        <TextField label="Job number" value={jobNumber} onChangeText={setJobNumber} />
        <TextField label="Title" value={title} onChangeText={setTitle} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CRANE_PRESETS.map((preset) => (
            <Pressable key={preset.id} testID={`lift-preset-${preset.id}`} onPress={() => setConfig((current) => applyCranePreset(current, preset.id))} style={{ paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, backgroundColor: config.cranePresetId === preset.id ? theme.blue : theme.white, borderWidth: 1, borderColor: theme.line }}>
              <Text style={{ color: config.cranePresetId === preset.id ? theme.white : theme.ink, fontWeight: '700' }}>{preset.name}</Text>
            </Pressable>
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {PHASES.map(([id, label, height, slew]) => (
            <Pressable key={id} testID={`lift-phase-${id}`} onPress={() => patch({ liftPhase: id, loadHeightFt: height, slewDeg: slew })} style={{ paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, backgroundColor: config.liftPhase === id ? theme.blue : theme.white, borderWidth: 1, borderColor: theme.line }}>
              <Text style={{ color: config.liftPhase === id ? theme.white : theme.ink, fontWeight: '700' }}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <CraneScene3D
          config={config}
          calcs={calcs}
          camera={camera}
          onCamera={setCamera}
          onPhase={(phase) => {
            const next = PHASES.find(([id]) => id === phase);
            if (next) patch({ liftPhase: phase, loadHeightFt: next[2], slewDeg: next[3] });
          }}
          captureRef={captureRef}
        />
        <View style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 14, gap: 6 }}>
          <Text style={{ fontWeight: '800' }}>Calculations</Text>
          <Text>Gross load {Math.round(calcs.grossLoadLbs)} lb</Text>
          <Text>Rated capacity {Math.round(calcs.ratedCapacityLbs)} lb</Text>
          <Text testID="lift-utilization">Utilization {calcs.utilizationPct.toFixed(1)}% · {calcs.capacityStatus}</Text>
          <Text>Boom angle {calcs.boomAngleDeg.toFixed(1)}° · Tip height {calcs.tipHeightFt.toFixed(1)} ft</Text>
          <Text>Parapet clearance {calcs.parapetClearanceFt.toFixed(1)} ft{calcs.clearanceCollision ? ' · Collision risk' : ''}</Text>
          <Text>Sling leg tension {Math.round(calcs.slingLegTensionLbs)} lb</Text>
          <Text>Outrigger reaction {Math.round(calcs.maxOutriggerReactionLbs)} lb · Ground bearing {Math.round(calcs.groundBearingPsf)} psf</Text>
        </View>
        {fields.map(([key, label]) => (
          <TextField key={key} label={label} value={String(config[key] ?? '')} onChangeText={(value) => patch({ [key]: Number(value) || 0 } as Partial<LiftPlanConfig>)} />
        ))}
        <Text style={{ fontWeight: '800' }}>Load chart</Text>
        {config.loadChart.map((point, index) => (
          <View key={`${point.radius}-${index}`} style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><TextField label="Radius ft" value={String(point.radius)} onChangeText={(value) => {
              const loadChart = config.loadChart.map((row, rowIndex) => rowIndex === index ? { ...row, radius: Number(value) || 0 } : row);
              patch({ loadChart });
            }} /></View>
            <View style={{ flex: 1 }}><TextField label="Capacity lb" value={String(point.capacity)} onChangeText={(value) => {
              const loadChart = config.loadChart.map((row, rowIndex) => rowIndex === index ? { ...row, capacity: Number(value) || 0 } : row);
              patch({ loadChart });
            }} /></View>
          </View>
        ))}
        <TextField label="Notes" value={config.notes} onChangeText={(notes) => patch({ notes })} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button testID="lift-save" label={busy ? 'Saving…' : 'Save draft'} onPress={() => void save('draft')} disabled={busy} />
          <Button testID="lift-submit" label="Submit for review" tone="outline" onPress={() => void save('submitted')} disabled={busy} />
          <Button testID="lift-pdf" label="Export PDF" tone="outline" onPress={() => void exportPdf()} disabled={busy} />
        </View>
        {canReviewLiftPlans(user, view ?? '') ? (
          <View style={{ backgroundColor: theme.white, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 14, gap: 8 }}>
            <Text style={{ fontWeight: '800' }}>Safety review</Text>
            <Text>Status {status}{reviewerName ? ` · ${reviewerName}` : ''}</Text>
            <TextField label="Review notes" value={reviewNotes} onChangeText={setReviewNotes} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button testID="lift-approve" label="Approve" onPress={() => void review('approved')} disabled={busy || !planId} />
              <Button testID="lift-revise" label="Request revision" tone="outline" onPress={() => void review('revision_requested')} disabled={busy || !planId} />
            </View>
          </View>
        ) : null}
        <Button label="Back to jobs" tone="outline" onPress={() => router.push('/jobs')} />
      </ScrollView>
    </View>
  );
}
