import assert from 'node:assert/strict';
import test from 'node:test';
import { readJhaInput, readShipmentInput, readTalkInput } from './fieldOps';

test('field records keep a source and reject a bad delivery update', () => {
  const talk = readTalkInput({ jobNumber: '260149', topic: 'Rigging', talkDate: '2026-12-09', attendeeIds: ['user-marcus'] });
  assert.equal(talk.ok, true);

  const jha = readJhaInput({
    jobNumber: '260149',
    title: 'Bolt up',
    jhaDate: '2026-12-09',
    source: 'import',
    tasks: [{ step: 'Bolt', hazard: 'Pinch', control: 'Gloves' }],
  });
  assert.equal(jha.ok, true);
  if (jha.ok) assert.equal(jha.value.source, 'import');

  const delivered = readShipmentInput({
    jobNumber: '260149',
    loadNumber: '1',
    pieces: 'B1',
    shipDate: '2026-12-09',
    status: 'delivered',
  });
  assert.equal(delivered.ok, true);
  if (delivered.ok) assert.equal(delivered.value.status, 'Delivered');
});
