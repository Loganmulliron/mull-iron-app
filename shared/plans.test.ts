import assert from 'node:assert/strict';
import test from 'node:test';
import { SCENARIOS } from '../content/injuryGuide';
import { GC_EXAMPLE_LABEL, SITE_PLANS } from '../content/sitePlans';
import { combineChecklist, isGcParty, planOrderError, readPlanInput, type PlanStep } from './plans';

test('sample site plans keep 911 above GC calls', () => {
  assert.equal(SITE_PLANS.filter((plan) => plan.kind === 'job').length, 3);
  const jobs = SITE_PLANS.filter((plan) => plan.kind === 'job');
  for (const plan of jobs) {
    assert.equal(plan.exampleLabel, GC_EXAMPLE_LABEL);
    assert.equal(planOrderError(plan.steps), null);
    assert.match(plan.address, /EXAMPLE/);
    assert.match(plan.hospital, /555/);
  }
  assert.ok(SITE_PLANS.some((plan) => plan.kind === 'shop'));
  assert.ok(SITE_PLANS.some((plan) => plan.kind === 'standard'));
  for (const plan of SITE_PLANS) assert.equal(planOrderError(plan.steps), null);
});

test('a serious injury never lists a GC call before 911', () => {
  const cpr = SCENARIOS.find((scenario) => scenario.id === 'cpr');
  assert.ok(cpr);
  const bridge = SITE_PLANS.find((plan) => plan.id === 'plan-260155');
  assert.ok(bridge);
  const medicBeforeAid = bridge.steps.findIndex((step) => step.type === 'person');
  const injuryAt = bridge.steps.findIndex((step) => step.type === 'injury');
  assert.ok(medicBeforeAid < injuryAt);

  const combined = combineChecklist(cpr, bridge);
  const nine = combined.findIndex((item) => item.kind === '911');
  const gc = combined.findIndex((item) => item.kind === 'person' && isGcParty(item.party));
  assert.ok(nine >= 0 && gc > nine);
  assert.ok(combined.filter((item) => item.kind === 'step').length > cpr.steps.length);

  const tampered: PlanStep[] = [
    {
      id: 'gc',
      type: 'person',
      name: 'GC Rep',
      role: 'GC site safety',
      phone: '(216) 555-0109',
      party: 'gc',
    },
    { id: 'aid', type: 'injury' },
    { id: 'call', type: '911' },
  ];
  assert.match(planOrderError(tampered) ?? '', /911/);
  const fixed = combineChecklist(cpr, { steps: tampered });
  const fixedNine = fixed.findIndex((item) => item.kind === '911');
  const fixedGc = fixed.findIndex((item) => item.kind === 'person' && item.party === 'gc');
  assert.ok(fixedNine < fixedGc);

  const minor = SCENARIOS.find((scenario) => scenario.group === 'Minor');
  assert.ok(minor);
  const minorList = combineChecklist(minor, { steps: tampered });
  const minorNine = minorList.findIndex((item) => item.kind === '911');
  const minorGc = minorList.findIndex((item) => item.kind === 'person');
  assert.ok(minorGc < minorNine);
});

test('plan input rejects a missing 911 step and keeps a valid job', () => {
  const bad = readPlanInput({
    name: 'Yard',
    kind: 'job',
    jobNumber: '2700',
    steps: [{ id: 'aid', type: 'injury' }],
  });
  assert.equal(bad.ok, false);

  const good = readPlanInput({
    name: 'Yard',
    kind: 'job',
    jobNumber: '2700',
    example: true,
    exampleLabel: GC_EXAMPLE_LABEL,
    address: 'EXAMPLE — 1 Yard St',
    hospital: 'EXAMPLE — ER (216) 555-0100',
    notes: 'EXAMPLE — side gate',
    steps: [
      { id: 'scene', type: 'action', text: 'Make the scene safe.' },
      { id: 'call', type: '911' },
      { id: 'aid', type: 'injury' },
      {
        id: 'gc',
        type: 'person',
        name: 'Pat Example',
        role: 'GC site safety rep',
        phone: '(216) 555-0133',
        party: 'gc',
      },
    ],
  });
  assert.equal(good.ok, true);
  if (good.ok) assert.equal(good.value.steps[1].type, '911');
});
