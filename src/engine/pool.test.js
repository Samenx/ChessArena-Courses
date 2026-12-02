import test from 'node:test';
import assert from 'node:assert/strict';
import { engineCount, isMobileDevice } from './pool.js';

const desktop = { matchMedia: () => ({ matches: false }), screen: { width: 1920, height: 1080 } };
const phone = { matchMedia: () => ({ matches: true }), screen: { width: 412, height: 915 } };

test('computers use every core but one, even when the browser hides its memory', () => {
  assert.equal(engineCount({ hardwareConcurrency: 8, userAgent: 'Firefox' }, desktop), 7, 'Firefox does not report memory');
  assert.equal(engineCount({ hardwareConcurrency: 16, deviceMemory: 8, userAgent: 'Chrome' }, desktop), 8, 'at most 8');
  assert.equal(engineCount({ hardwareConcurrency: 4, deviceMemory: 8 }, desktop), 3);
});

test('phones use at most 4 engines, fewer with little memory', () => {
  assert.equal(engineCount({ hardwareConcurrency: 8, deviceMemory: 8, userAgent: 'Mozilla/5.0 (Linux; Android 13) Mobile' }, phone), 4);
  assert.equal(engineCount({ hardwareConcurrency: 8, deviceMemory: 4, userAgentData: { mobile: true } }, phone), 3);
  assert.equal(engineCount({ hardwareConcurrency: 8, deviceMemory: 2, userAgentData: { mobile: true } }, phone), 1);
});

test('mobile detection', () => {
  assert.equal(isMobileDevice({ userAgentData: { mobile: false } }, phone), false, 'the browser’s own answer wins');
  assert.equal(isMobileDevice({ userAgent: 'iPhone' }, desktop), true);
  assert.equal(isMobileDevice({ userAgent: 'X11 Linux' }, phone), true, 'a small touch screen');
  assert.equal(isMobileDevice({ userAgent: 'X11 Linux' }, desktop), false);
});
