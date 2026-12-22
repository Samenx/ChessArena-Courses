/**
 * Evaluate the Position, end to end: a real server and a THROWAWAY database. Positions come in through
 * the admin import, so no engine is needed. Skipped unless TEST_DATABASE_URL is set.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { gradeMove } from '../src/evaluate/core.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB = process.env.TEST_DATABASE_URL;
const port = 3800 + Math.floor(Math.random() * 240);
const base = `http://127.0.0.1:${port}`;
const adminEmail = 'integration-admin@example.test';
const adminPassword = 'integration-password-123';

async function call(method, url, { cookie = '', body } = {}) {
  const response = await fetch(base + url, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = response.headers.get('set-cookie') || '';
  const data = await response.json().catch(() => null);
  return { status: response.status, data, cookie: setCookie.split(';')[0] };
}
async function inDatabase(work) {
  const client = new pg.Client({ connectionString: DB });
  await client.connect();
  try { return await work(client); } finally { await client.end(); }
}

/** Quiet positions with made-up but legal engine lines (scores for the side to move). */
const POSITIONS = [
  ['r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', [['f1b5', 45], ['f1c4', 40], ['d2d4', 10], ['b1c3', 0]]],
  ['rnbqkb1r/pp2pppp/3p1n2/8/3NP3/8/PPP2PPP/RNBQKB1R w KQkq - 1 5', [['b1c3', 30], ['f1d3', -20], ['f2f3', -30]]],
  ['r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 1 5', [['c2c3', 35], ['e1g1', 30], ['b1c3', -25]]],
  ['rnbqkbnr/pp3ppp/4p3/2pp4/3P4/4PN2/PPP2PPP/RNBQKB1R w KQkq - 0 4', [['c2c4', 25], ['c2c3', 0], ['f1d3', -10]]],
].map(([fen, lines], i) => ({
  fen, lines: lines.map(([move, cp]) => ({ move, cp, pv: [move] })), evalCp: lines[0][1], bestUci: lines[0][0], depth: 18,
  theme: ['pawn_break', 'outpost', 'space', 'pawn_break'][i], route: [], quality: 90, status: 'live',
  white: 'Test White', black: 'Test Black', whiteElo: 2500, blackElo: 2480, event: 'Integration Open', year: 2026,
  rating: { rating: 1500, min: 1100, max: 1900 },
}));

test('Evaluate the Position', { skip: !DB && 'set TEST_DATABASE_URL to a throwaway database' }, async t => {
  const env = { ...process.env, DATABASE_URL: DB, API_PORT: String(port), API_HOST: '127.0.0.1', ADMIN_EMAIL: adminEmail, ADMIN_PASSWORD: adminPassword, SMTP_URL: '', PAYMENTS_MODE: 'disabled', GUESS_ELO_FETCH: 'off', EVAL_FINDER: 'off' };
  execFileSync(process.execPath, ['db/setup.js'], { cwd: root, env, stdio: 'ignore' });
  const server = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: process.env.TEST_VERBOSE ? 'inherit' : 'ignore' });
  t.after(() => server.kill());
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* starting */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  const stamp = Date.now();
  const signup = async name => {
    const r = await call('POST', '/api/auth/signup', { body: { name, email: `${name}-${stamp}@example.test`, password: `${name}-password` } });
    assert.equal(r.status, 201);
    return r.cookie;
  };
  const admin = (await call('POST', '/api/auth/signin', { body: { email: adminEmail, password: adminPassword } })).cookie;
  const free = await signup('evalfree');
  const pro = await signup('evalpro');
  const proUser = (await call('GET', '/api/auth/me', { cookie: pro })).data.user;
  await inDatabase(c => c.query(
    "INSERT INTO bot_subscriptions(user_id,amount,currency,days,plan,tier,status,starts_at,ends_at) VALUES($1,0,'JOD',30,'test','pro','active',NOW()-INTERVAL '1 day',NOW()+INTERVAL '30 days')",
    [proUser.id]));

  await t.test('only admins reach the Studio routes', async () => {
    assert.equal((await call('GET', '/api/admin/evaluate', { cookie: free })).status, 403);
    const r = await call('POST', '/api/admin/evaluate/import', { cookie: admin, body: { positions: [...POSITIONS, { fen: 'not a fen', lines: [] }] } });
    assert.equal(r.status, 200);
    assert.ok(r.data.skipped >= 1, 'the broken position is skipped');
    const list = await call('GET', '/api/admin/evaluate?status=live', { cookie: admin });
    assert.ok(list.data.positions.length >= 1);
  });

  const visitor = `visitor-${stamp}`;
  let daily;
  await t.test('the daily position never gives the answer away', async () => {
    const r = await call('GET', `/api/evaluate/daily?clientId=${visitor}`);
    assert.equal(r.status, 200);
    daily = r.data.position;
    assert.ok(daily?.fen);
    assert.equal(r.data.played, null);
    const text = JSON.stringify(r.data);
    for (const secret of ['lines', 'best', 'theme', 'master', 'explanation']) assert.ok(!text.includes(`"${secret}`), `${secret} is hidden`);
  });

  let lines;
  await t.test('answers are checked and graded on the server', async () => {
    lines = await inDatabase(async c => (await c.query('SELECT lines FROM eval_positions WHERE id=$1', [daily.id])).rows[0].lines);
    const answer = body => call('POST', `/api/evaluate/${daily.id}/answer`, { body: { clientId: visitor, thinkMs: 20_000, ...body } });
    assert.equal((await answer({ move: lines[0].move })).status, 400, 'a judgment is needed');
    assert.equal((await answer({ judgment: 0, move: 'a1a8' })).status, 400, 'an illegal move is refused');
    const second = lines[1]?.move || lines[0].move;
    const r = await answer({ judgment: 0, move: second, candidates: [lines[0].move, 'zzzz'] });
    assert.equal(r.status, 200);
    assert.equal(r.data.move.mark, gradeMove(lines, second).mark);
    assert.equal(r.data.best.uci, lines[0].move);
    assert.ok(r.data.lines.length <= 3);
    assert.deepEqual(r.data.candidates.map(c => c.uci), [lines[0].move], 'only legal candidates are kept');
    assert.equal(r.data.rating, null, 'visitors have no rating');
    assert.equal(daily.stakes ?? null, null, 'nor stakes');
    const again = await answer({ judgment: 3, move: lines[0].move });
    assert.equal(again.data.already, true);
    assert.equal(again.data.score, r.data.score, 'a second answer changes nothing');
  });

  await t.test('a position opens again only for the one who answered it', async () => {
    assert.equal((await call('GET', `/api/evaluate/${daily.id}?clientId=${visitor}`)).status, 200);
    assert.equal((await call('GET', `/api/evaluate/${daily.id}?clientId=someone-else-${stamp}`)).status, 404);
  });

  await t.test('more positions are for Pro', async () => {
    assert.equal((await call('POST', '/api/evaluate/next', { cookie: free })).status, 402);
    const other = await inDatabase(async c => (await c.query("SELECT id FROM eval_positions p WHERE status='live' AND id<>$1 AND NOT EXISTS (SELECT 1 FROM eval_daily d WHERE d.position_id=p.id) LIMIT 1", [daily.id])).rows[0].id);
    const r = await call('POST', `/api/evaluate/${other}/answer`, { cookie: free, body: { judgment: 0, move: 'a2a3' } });
    assert.ok([400, 402].includes(r.status), 'a position nobody handed out cannot be answered');
  });

  await t.test('Pro players get rated positions and a skill map', async () => {
    const daily2 = await call('GET', '/api/evaluate/daily', { cookie: pro });
    const n = await call('POST', '/api/evaluate/next', { cookie: pro });
    assert.equal(n.status, 200);
    const p = n.data.position;
    assert.notEqual(p.id, daily2.data.position.id, 'not the daily one');
    assert.ok(daily2.data.player, 'a signed-in player always has an Elo');
    assert.ok(p.stakes.win > 0 && p.stakes.loss < 0, 'the stakes are shown before the answer, as in the puzzles');
    assert.equal((await call('POST', '/api/evaluate/next', { cookie: pro })).data.position.id, p.id, 'the open position is served again until answered');
    const best = await inDatabase(async c => (await c.query('SELECT best_uci, theme FROM eval_positions WHERE id=$1', [p.id])).rows[0]);
    const r = await call('POST', `/api/evaluate/${p.id}/answer`, { cookie: pro, body: { judgment: 1, move: best.best_uci, thinkMs: 5000 } });
    assert.equal(r.status, 200);
    assert.equal(r.data.move.mark, 'best');
    assert.ok(r.data.rating.after > r.data.rating.before, 'finding the move raises the rating');
    assert.equal(r.data.rating.delta, p.stakes.win, 'by what the stakes said');
    assert.equal(r.data.player.history.at(-1).result, 'win');
    const me = await call('GET', '/api/evaluate/me', { cookie: pro });
    assert.deepEqual(me.data.player.themes[best.theme], { seen: 1, found: 1 });
  });

  await t.test('admins can hide a position and close the feature', async () => {
    assert.equal((await call('PATCH', `/api/admin/evaluate/${daily.id}`, { cookie: admin, body: { status: 'hidden', explanation: 'A test sentence.' } })).data.status, 'hidden');
    assert.equal((await call('PATCH', `/api/admin/evaluate/${daily.id}`, { cookie: admin, body: { status: 'live', explanation: '' } })).data.status, 'live');
    const before = (await call('GET', '/api/admin/evaluate', { cookie: admin })).data.settings;
    assert.equal((await call('PUT', '/api/admin/evaluate/settings', { cookie: admin, body: { enabled: false } })).status, 200);
    assert.equal((await call('GET', '/api/evaluate/daily')).status, 404);
    await call('PUT', '/api/admin/evaluate/settings', { cookie: admin, body: before });
    assert.equal((await call('GET', '/api/evaluate/daily')).status, 200);
  });
});
