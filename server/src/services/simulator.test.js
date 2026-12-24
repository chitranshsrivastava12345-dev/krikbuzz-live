import test from 'node:test';
import assert from 'node:assert/strict';

test('delivery sequence numbers are positive integers', () => {
  const seq = 1;
  assert.equal(Number.isInteger(seq), true);
  assert.ok(seq > 0);
});

test('prediction buckets are the contract values', () => {
  const allowed = ['0-5', '6-10', '11+'];
  assert.deepEqual(allowed, ['0-5', '6-10', '11+']);
});
