import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_CREW, SEED_JHAS } from '../content/fieldOpsSeed';
import { JOB_BUDGETS } from '../content/jobBudgetSeed';
import { canSeeJha, canSubmitJhaPhoto, jhaCompletedOnDate, readPhotoJha } from './jhaPhoto';

const jpeg = `data:image/jpeg;base64,${'A'.repeat(80)}`;

test('photo JHA validation accepts images and rejects bad files', () => {
  const ok = readPhotoJha({ jobNumber: '260149', jhaDate: '2026-12-11', note: 'North bay', photos: [jpeg, jpeg] });
  assert.equal(ok.ok, true);
  assert.equal(readPhotoJha({ jobNumber: '260149', jhaDate: '2026-12-11', photos: [] }).ok, false);
  assert.equal(readPhotoJha({ jobNumber: '260149', jhaDate: 'yesterday', photos: [jpeg] }).ok, false);
  assert.equal(readPhotoJha({ jobNumber: '260149', jhaDate: '2026-12-11', photos: ['data:text/plain;base64,AAAA'] }).ok, false);
  assert.equal(readPhotoJha({ jobNumber: '260149', jhaDate: '2026-12-11', photos: [`data:image/png;base64,${'A'.repeat(800_000)}`] }).ok, false);
});

test('photo proof is visible by role and counts for the job date', () => {
  const photo = SEED_JHAS.find((jha) => jha.source === 'photo');
  assert.ok(photo);
  assert.equal(photo.photos?.length, 1);
  const crew = (id: string) => SEED_CREW.filter((row) => row.userId === id).map((row) => row.jobNumber);
  const pm = JOB_BUDGETS.filter((job) => job.pmUserId === 'user-jordan').map((job) => job.jobNumber);
  assert.equal(canSeeJha({ view: 'projectManager', userId: 'user-jordan', jobNumber: '260149', crewJobNumbers: [], pmJobNumbers: pm }), true);
  assert.equal(canSeeJha({ view: 'projectManager', userId: 'user-jordan', jobNumber: '260155', crewJobNumbers: [], pmJobNumbers: pm }), false);
  assert.equal(canSeeJha({ view: 'foreman', userId: 'user-dana', jobNumber: '260149', crewJobNumbers: crew('user-dana'), pmJobNumbers: [] }), true);
  assert.equal(canSeeJha({ view: 'worker', userId: 'user-priya', jobNumber: '260155', crewJobNumbers: crew('user-priya'), pmJobNumbers: [] }), false);
  assert.equal(canSeeJha({ view: 'fieldSuperintendent', userId: 'user-morgan', jobNumber: '260155', crewJobNumbers: [], pmJobNumbers: [] }), true);
  assert.equal(canSubmitJhaPhoto({ view: 'worker', jobNumber: '260155', crewJobNumbers: crew('user-luis'), pmJobNumbers: [] }), true);
  assert.equal(canSubmitJhaPhoto({ view: 'worker', jobNumber: '260155', crewJobNumbers: crew('user-priya'), pmJobNumbers: [] }), false);
  assert.equal(canSubmitJhaPhoto({ view: 'shop', jobNumber: '260155', crewJobNumbers: [], pmJobNumbers: [] }), true);
  assert.equal(jhaCompletedOnDate(SEED_JHAS, '2026-12-09', ['260149']), true);
  assert.equal(jhaCompletedOnDate(SEED_JHAS.filter((jha) => jha.source !== 'photo'), '2026-12-09', ['260149']), false);
});
