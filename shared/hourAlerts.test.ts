import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_USERS } from '../content/publicSeed';
import {
  alertRecipients,
  decideAlerts,
  emailsFor,
  hourAlertEmail,
  type AlertPerson,
  type JobCheck,
  type StoredAlert,
} from './hourAlerts';

const people: AlertPerson[] = SEED_USERS.map((user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  fieldSuperintendent: user.fieldSuperintendent,
  projectManager: user.projectManager,
}));

const north: JobCheck = {
  jobNumber: '260149',
  jobName: 'North yard steel (example)',
  allotted: 850,
  used: 720,
  last7: 0,
  pmUserId: 'user-jordan',
};

test('hour alerts fire once, then reset when the job drops back', () => {
  const first = decideAlerts([{ ...north, used: 768, last7: 48 }], [], { enabled: true, thresholds: [90, 100], cc: [] }, '2026-12-10');
  assert.deepEqual(first.send.map((item) => item.threshold), [90]);
  assert.equal(first.reset.length, 0);
  const sent: StoredAlert[] = [{ jobNumber: '260149', threshold: 90, sentAt: '2026-12-10T12:00:00.000Z', recipients: [] }];
  const again = decideAlerts([{ ...north, used: 800, last7: 48 }], sent, { enabled: true, thresholds: [90, 100], cc: [] }, '2026-12-10');
  assert.equal(again.send.length, 0);
  const over = decideAlerts([{ ...north, used: 860, last7: 48 }], sent, { enabled: true, thresholds: [90, 100], cc: [] }, '2026-12-10');
  assert.deepEqual(over.send.map((item) => item.threshold), [100]);
  const raised = decideAlerts([{ ...north, allotted: 1200, used: 768 }], sent, { enabled: true, thresholds: [90, 100], cc: [] }, '2026-12-10');
  assert.deepEqual(raised.reset, [{ jobNumber: '260149', threshold: 90 }]);
  assert.equal(raised.send.length, 0);
  const after = decideAlerts([{ ...north, used: 800 }], [], { enabled: true, thresholds: [90, 100], cc: [] }, '2026-12-10');
  assert.deepEqual(after.send.map((item) => item.threshold), [90]);
  const off = decideAlerts([{ ...north, used: 800 }], [], { enabled: false, thresholds: [90, 100], cc: [] }, '2026-12-10');
  assert.equal(off.send.length, 0);
});

test('recipients are the assigned PM and the field superintendent', () => {
  const list = alertRecipients(people, 'user-jordan');
  assert.deepEqual(list.map((person) => person.name).sort(), ['Jordan Reyes', 'Morgan Blake']);
  assert.equal(list.some((person) => person.role === 'worker' || person.role === 'shop'), false);
  assert.equal(list.some((person) => person.id === 'user-dana'), false);
  const mail = emailsFor(
    decideAlerts([{ ...north, used: 768, last7: 48 }], [], { enabled: true, thresholds: [90, 100], cc: ['office@example.com'] }, '2026-12-10'),
    people,
    { enabled: true, thresholds: [90, 100], cc: ['office@example.com'] },
    'https://loganmulliron.github.io/mull-iron-app',
    'https://loganmulliron.github.io/mull-iron-app/favicon.ico',
  );
  assert.equal(mail.length, 1);
  assert.equal(mail[0].sentTo, 'Jordan Reyes, Morgan Blake');
  assert.match(mail[0].subject, /260149/);
  assert.match(mail[0].subject, /90%/);
  assert.match(mail[0].html, /#2A3E8E|#2a3e8e/i);
  assert.match(mail[0].text, /Allotted: 850/);
  const preview = hourAlertEmail({
    job: { ...north, used: 768, last7: 48 },
    threshold: 90,
    percent: 90.35,
    remaining: 82,
    projected: '2026-12-22',
    link: 'https://example.test/hours/260149',
    logoUrl: 'https://example.test/favicon.ico',
  });
  assert.match(preview.html, /Mull Iron/);
  assert.match(preview.text, /2026-12-22/);
});
