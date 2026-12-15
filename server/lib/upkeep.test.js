import test from 'node:test';
import assert from 'node:assert/strict';
import { createUpkeep } from './upkeep.js';

const HOUR = 3_600_000;

test('an empty site wakes the database once every two hours, not every few minutes', async () => {
  let time = 0, runs = 0;
  const upkeep = createUpkeep({ now: () => time, jobs: { one: async () => { runs++; }, two: async () => {} } });
  for (time = 0; time < 24 * HOUR; time += 5 * 60_000) await upkeep.tick();
  assert.equal(runs, 11);
});

test('with visitors the jobs run hourly, and one that fails does not stop the others', async t => {
  t.mock.method(console, 'error', () => {});
  let time = 0; const done = [];
  const upkeep = createUpkeep({ now: () => time, jobs: { bad: async () => { throw new Error('no'); }, good: async () => { done.push(time); } } });
  time = HOUR - 1; assert.equal(upkeep.touch(), null);
  time = HOUR; await upkeep.touch();
  time = HOUR + 60_000; assert.equal(upkeep.touch(), null);
  time = 2 * HOUR; await Promise.all([upkeep.touch(), upkeep.touch()]);
  assert.deepEqual(done, [HOUR, 2 * HOUR]);
});
