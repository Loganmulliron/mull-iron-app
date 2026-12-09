import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DRAFT_BANNER,
  EMERGENCY_FIELDS,
  HOTLINES,
  NOTIFY,
  SCENARIOS,
} from '../content/injuryGuide';
import { CONTACTS, SITES } from '../content/publicSeed';

const EXPECTED_STEPS: Record<string, number> = {
  cpr: 7,
  fall: 7,
  harness: 7,
  bleeding: 7,
  crush: 7,
  head: 7,
  bone: 7,
  burn: 7,
  eye: 6,
  electric: 7,
  heat: 7,
  cold: 7,
  medical: 7,
  minor: 7,
};

test('injury guide keeps the 14 draft scenarios and physician flags', () => {
  assert.equal(SCENARIOS.length, 14);
  assert.equal(new Set(SCENARIOS.map((scenario) => scenario.id)).size, 14);
  assert.equal(
    DRAFT_BANNER,
    'DRAFT — pending safety manager and physician review',
  );
  for (const scenario of SCENARIOS) {
    assert.ok(scenario.title.length > 0);
    assert.ok(scenario.call.length > 0);
    assert.ok(scenario.after.length > 0);
    assert.ok(scenario.donts.length >= 4);
    assert.equal(scenario.steps.length, EXPECTED_STEPS[scenario.id]);
    assert.ok(scenario.color.startsWith('#'));
    const body = [scenario.call, scenario.after, ...scenario.steps, ...scenario.donts].join('\n');
    assert.equal(body.includes('&amp;'), false);
    assert.equal(body.includes('&quot;'), false);
    if (body.includes('[TBC*]')) assert.ok(scenario.flags.length > 0, scenario.id);
  }
  const harness = SCENARIOS.find((scenario) => scenario.id === 'harness');
  assert.equal(harness?.field?.key, 'rescue');
  assert.match(SCENARIOS[0].steps[2], /Push hard and fast/);
});

test('emergency info, notify page, and demo contacts are present', () => {
  const labels = EMERGENCY_FIELDS.map((field) => field.label).join(' | ');
  for (const required of [
    'NEAREST HOSPITAL',
    'AED LOCATION',
    'FIRST AID KIT',
    'EYEWASH',
    'SITE FIRST-AIDER',
    'FOREMAN',
    'SAFETY MANAGER',
    'GC CONTACT',
    'UNION STEWARD',
  ]) {
    assert.ok(labels.includes(required), required);
  }
  assert.equal(NOTIFY.sections.length, 4);
  assert.match(NOTIFY.sections[1].heading, /OSHA/);
  assert.ok(NOTIFY.flags.length > 0);
  assert.equal(HOTLINES.find((line) => line.label.startsWith('OSHA 24'))?.dial, '18003216742');
  assert.equal(HOTLINES.find((line) => line.label.includes('Cleveland'))?.dial, '2164474194');
  assert.equal(HOTLINES.find((line) => line.label.includes('Poison'))?.dial, '18002221222');
  assert.equal(SITES.length, 2);
  for (const site of SITES) {
    for (const field of EMERGENCY_FIELDS) {
      assert.equal(typeof site[field.key], 'string');
      assert.ok(site[field.key].startsWith('EXAMPLE'), field.key);
    }
  }
  assert.ok(CONTACTS.every((contact) => contact.email.endsWith('@example.com')));
  assert.ok(CONTACTS.every((contact) => contact.phone.includes('555')));
});
