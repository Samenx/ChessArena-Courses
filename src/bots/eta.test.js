import test from 'node:test';
import assert from 'node:assert/strict';
import { minutesLeft } from './eta.js';

test('estimates from the observed rate', () => {
  // 10 % in 5 minutes, 60 % to go → 30 minutes
  assert.equal(minutesLeft([{ at: 0, progress: 30 }, { at: 300_000, progress: 40 }]), 30);
});

test('says nothing without enough movement', () => {
  assert.equal(minutesLeft([{ at: 0, progress: 30 }]), null);
  assert.equal(minutesLeft([{ at: 0, progress: 30 }, { at: 10_000, progress: 31 }]), null);
  assert.equal(minutesLeft([{ at: 0, progress: 98 }, { at: 600_000, progress: 100 }]), null);
  assert.equal(minutesLeft([{ at: 0, progress: 90 }, { at: 600_000, progress: 99 }]), 1);
});
