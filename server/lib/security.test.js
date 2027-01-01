import test from 'node:test';
import assert from 'node:assert/strict';
import { clientIp, createLimiter, ruleFor, SECURITY_HEADERS } from './security.js';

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
  assert.equal(ruleFor('POST', '/api/auth/signin').limit, 150);
  assert.equal(ruleFor('GET', '/api/auth/signin'), null);
  assert.equal(ruleFor('GET', '/api/books'), null);
});

test('forwarded addresses are used only behind a trusted proxy', () => {
  const req = { headers: { 'x-forwarded-for': '1.2.3.4, 10.0.0.1' }, socket: { remoteAddress: '127.0.0.1' } };
  assert.equal(clientIp(req, false), '127.0.0.1');
  assert.equal(clientIp(req, true), '1.2.3.4');
});

test('cross-site writes are blocked only when APP_URL is set and the Origin differs', async () => {
  const { crossSiteBlocked } = await import('./security.js');
  const env = { APP_URL: 'https://chess.example.com/' };
  const req = (method, origin) => ({ method, headers: origin ? { origin } : {} });
  assert.equal(crossSiteBlocked(req('POST', 'https://evil.example'), env), true);
  assert.equal(crossSiteBlocked(req('POST', 'https://chess.example.com'), env), false);
  assert.equal(crossSiteBlocked(req('DELETE', 'http://chess.example.com'), env), true, 'http is a different origin');
  assert.equal(crossSiteBlocked(req('GET', 'https://evil.example'), env), false, 'reads are not blocked');
  assert.equal(crossSiteBlocked(req('POST'), env), false, 'no Origin header: not a browser cross-site request');
  assert.equal(crossSiteBlocked(req('POST', 'https://evil.example'), {}), false, 'not enforced without APP_URL (local dev)');
});

test('HSTS is sent only for an https site', async () => {
  const { securityHeaders } = await import('./security.js');
  assert.ok(securityHeaders({ APP_URL: 'https://chess.example.com' })['Strict-Transport-Security']);
  assert.equal(securityHeaders({ APP_URL: 'http://localhost:5173' })['Strict-Transport-Security'], undefined);
});

test('production refuses unsafe settings and accepts safe ones', async () => {
  const { productionProblems } = await import('./security.js');
  assert.deepEqual(productionProblems({ NODE_ENV: 'development', PAYMENTS_MODE: 'beta' }), []);
  const unsafe = productionProblems({ NODE_ENV: 'production', PAYMENTS_MODE: 'beta', POSTGRES_PASSWORD: 'change-me', DATABASE_URL: 'postgresql://u:change-me@db/x' });
  assert.equal(unsafe.length, 4);
  const safe = { NODE_ENV: 'production', APP_URL: 'https://chess.example.com', COOKIE_SECURE: 'true', DATABASE_URL: 'postgresql://u:Str0ng@db/x', POSTGRES_PASSWORD: 'Str0ng' };
  assert.deepEqual(productionProblems(safe), []);
});

test('uploads have their own size budget', () => {
  assert.ok(ruleFor('POST', '/api/media').max >= 25 * 1024 * 1024);
});

test('the port Azure adds to forwarded addresses is removed', async () => {
  const { clientIp, withoutPort } = await import('./security.js');
  assert.equal(withoutPort('203.0.113.5:54321'), '203.0.113.5');
  assert.equal(withoutPort('[2001:db8::1]:443'), '2001:db8::1');
  assert.equal(withoutPort('2001:db8::1'), '2001:db8::1', 'bare IPv6 stays whole');
  assert.equal(withoutPort('203.0.113.5'), '203.0.113.5');
  const req = { headers: { 'x-forwarded-for': '198.51.100.7:61000, 10.0.0.1' }, socket: { remoteAddress: '10.0.0.1' } };
  assert.equal(clientIp(req, true), '198.51.100.7');
});

test('an address the visitor wrote into the header does not give a new budget', () => {
  const req = spoof => ({ headers: { 'x-forwarded-for': `${spoof}, 198.51.100.7:61000` }, socket: { remoteAddress: '10.0.0.1' } });
  assert.equal(clientIp(req('9.9.9.9'), true), '198.51.100.7');
  assert.equal(clientIp(req('8.8.8.8, 1.1.1.1'), true), '198.51.100.7');
  assert.equal(clientIp({ headers: { 'x-forwarded-for': '10.0.0.4' }, socket: {} }, true), '10.0.0.4');
});

test('on Azure, uploads must live under /home', async () => {
  const { productionProblems } = await import('./security.js');
  const safe = { NODE_ENV: 'production', APP_URL: 'https://chess.example.com', COOKIE_SECURE: 'true', DATABASE_URL: 'postgresql://u:Str0ng@db/x' };
  assert.equal(productionProblems({ ...safe, WEBSITE_SITE_NAME: 'chessarena', MEDIA_DIR: '/tmp/up' }).length, 1);
  assert.deepEqual(productionProblems({ ...safe, WEBSITE_SITE_NAME: 'chessarena', MEDIA_DIR: '/home/data/uploads' }), []);
});

test('other names of the site redirect to APP_URL; probes and form posts do not', async () => {
  const { canonicalRedirect } = await import('./security.js');
  const env = { NODE_ENV: 'production', APP_URL: 'https://chessarenas.games' };
  const req = (host, url = '/courses?x=1', method = 'GET') => ({ method, url, headers: { host } });
  assert.equal(canonicalRedirect(req('www.chessarenas.games'), env), 'https://chessarenas.games/courses?x=1');
  assert.equal(canonicalRedirect(req('chessarena-courses.azurewebsites.net', '/'), env), 'https://chessarenas.games/');
  assert.equal(canonicalRedirect(req('chessarenas.games'), env), null, 'already on the main address');
  assert.equal(canonicalRedirect(req('CHESSARENAS.GAMES'), env), null, 'host names ignore case');
  assert.equal(canonicalRedirect(req('chessarena-courses.azurewebsites.net', '/api/live'), env), null, 'health probe');
  assert.equal(canonicalRedirect(req('www.chessarenas.games', '/api/auth/signin', 'POST'), env), null, 'posts are not redirected');
  assert.equal(canonicalRedirect(req('localhost:3001'), { APP_URL: 'https://chessarenas.games' }), null, 'never outside production');
});

test('the site may ask for payment itself (Google Play in the Android app), frames may not', () => {
  assert.match(SECURITY_HEADERS['Permissions-Policy'], /payment=\(self\)/);
});

test('trying codes on an instructor\'s book is limited, across every book', () => {
  assert.equal(ruleFor('POST', '/api/books/a/code').limit, 90);
  assert.equal(ruleFor('POST', '/api/books/a/code'), ruleFor('POST', '/api/books/b/redeem'));
  assert.equal(ruleFor('POST', '/api/books/a/whatsapp').limit, 60);
});
