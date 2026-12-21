import assert from 'node:assert/strict';
import test from 'node:test';
import { applyPinKey, typingInField } from './pinKeys';

test('PIN keys accept the number row and the number pad', () => {
  assert.deepEqual(applyPinKey('', { key: '1', code: 'Digit1' }), { value: '1', submit: false });
  assert.deepEqual(applyPinKey('1', { key: 'Unidentified', code: 'Numpad2' }), { value: '12', submit: false });
  assert.deepEqual(applyPinKey('12', { key: '3', code: 'Numpad3' }), { value: '123', submit: false });
  assert.deepEqual(applyPinKey('123', { key: '4', code: 'Digit4' }), { value: '1234', submit: false });
  assert.deepEqual(applyPinKey('1234', { key: '5', code: 'Digit5' }), { value: '1234', submit: false });
  assert.deepEqual(applyPinKey('1234', { key: 'Backspace', code: 'Backspace' }), { value: '123', submit: false });
  assert.deepEqual(applyPinKey('123', { key: 'Delete', code: 'Delete' }), { value: '12', submit: false });
  assert.deepEqual(applyPinKey('12', { key: 'Escape', code: 'Escape' }), { value: '', submit: false });
  assert.deepEqual(applyPinKey('1234', { key: 'Enter', code: 'Enter' }), { value: '1234', submit: true });
  assert.deepEqual(applyPinKey('12', { key: 'Enter', code: 'Enter' }), { value: '12', submit: false });
  assert.equal(applyPinKey('1', { key: '2', code: 'Digit2', ctrlKey: true }), null);
  assert.equal(applyPinKey('1', { key: '2', code: 'Digit2', metaKey: true }), null);
  assert.equal(applyPinKey('1', { key: '2', code: 'Digit2', altKey: true }), null);
  assert.equal(applyPinKey('1', { key: '2', code: 'Digit2' }, { disabled: true }), null);
  assert.equal(applyPinKey('1', { key: '2', code: 'Digit2' }, { typingElsewhere: true }), null);
  assert.equal(typingInField({ tagName: 'INPUT' }), true);
  assert.equal(typingInField({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(typingInField({ tagName: 'BUTTON' }), false);
});
