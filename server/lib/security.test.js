import test from 'node:test';
import assert from 'node:assert/strict';
import { clientIp, createLimiter, ruleFor } from './security.js';

test('limiter blocks after the limit and resets after the window', () => {
  let time = 0;
  const limiter = createLimiter({ now: () => time });
  const rule = { limit: 2, windowMs: 1000 };
  assert.equal(limiter.hit('a', rule).ok, true);
  assert.equal(limiter.hit('a', rule).ok, true);
  const blocked = limiter.hit('a', rule);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.retryAfter, 1);
  assert.equal(limiter.hit('b', rule).ok, true, 'keys are independent');
  time = 1000;
  assert.equal(limiter.hit('a', rule).ok, true);
});

test('sweep drops finished windows', () => {
  let time = 0;
  const limiter = createLimiter({ now: () => time });
  limiter.hit('a', { limit: 1, windowMs: 10 });
  time = 20;
  limiter.sweep();
  assert.equal(limiter.size(), 0);
});

test('sign-in has its own rule; other routes use the default', () => {
  assert.equal(ruleFor('POST', '/api/auth/signin').limit, 20);
  assert.equal(ruleFor('GET', '/api/auth/signin'), null);
  assert.equal(ruleFor('GET', '/api/books'), null);
});

test('forwarded addresses are used only behind a trusted proxy', () => {
  const req = { headers: { 'x-forwarded-for': '1.2.3.4, 10.0.0.1' }, socket: { remoteAddress: '127.0.0.1' } };
  assert.equal(clientIp(req, false), '127.0.0.1');
  assert.equal(clientIp(req, true), '1.2.3.4');
});
