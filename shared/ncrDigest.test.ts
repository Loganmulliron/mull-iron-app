import assert from 'node:assert/strict';
import test from 'node:test';
import { buildNcrDigest, isDigestRecipient, manualDigestKind, ncrDigestWindow, scheduledDigestKinds } from './ncrDigest';

test('Monday digest uses the previous Monday through Sunday', () => {
  assert.deepEqual(ncrDigestWindow('2026-12-21', 'previous'), { from: '2026-12-14', to: '2026-12-20' });
  assert.deepEqual(scheduledDigestKinds('monday', 1), ['previous']);
  assert.deepEqual(scheduledDigestKinds('monday', 5), []);
  assert.deepEqual(scheduledDigestKinds('friday', 5), ['current']);
  assert.deepEqual(scheduledDigestKinds('both', 1), ['previous']);
  assert.deepEqual(scheduledDigestKinds('both', 5), ['current']);
  assert.deepEqual(scheduledDigestKinds('off', 1), []);
  assert.equal(manualDigestKind('monday', 3), 'previous');
  assert.equal(manualDigestKind('friday', 3), 'current');
});

test('digest lists where, correction, and improvement', () => {
  const digest = buildNcrDigest([
    {
      jobNumber: '900401',
      description: 'Sample plate holes do not match the drawing.',
      occurredIn: 'Fabrication',
      correctiveAction: 'Reamed the holes and checked the template.',
      improvementNote: 'Add a hole check before the piece leaves the shop.',
      reportedAt: '2026-12-16',
      closedAt: null,
    },
    {
      jobNumber: '900402',
      description: 'Outside the window.',
      occurredIn: 'Field',
      correctiveAction: '',
      improvementNote: '',
      reportedAt: '2026-12-22',
    },
  ], '2026-12-14', '2026-12-20', 'previous', 'Sample Steel');
  assert.equal(digest.total, 1);
  assert.equal(digest.byOccurredIn.Fabrication, 1);
  assert.match(digest.text, /Fabrication/);
  assert.match(digest.text, /Reamed the holes/);
  assert.match(digest.text, /Add a hole check/);
  assert.match(digest.html, /How can we improve/);
});

test('digest recipients are field superintendents only', () => {
  assert.equal(isDigestRecipient({ role: 'foreman', fieldSuperintendent: true }), true);
  assert.equal(isDigestRecipient({ role: 'super' }), true);
  assert.equal(isDigestRecipient({ role: 'admin', fieldSuperintendent: false }), false);
  assert.equal(isDigestRecipient({ role: 'pm' }), false);
});
