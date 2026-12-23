/**
 * Evaluate the Position: one daily position for everyone (visitors too), more positions with Pro, the
 * answers graded here from the stored engine lines, and the Studio tools. The engine's answer, the idea
 * and the master's move never leave the server before the player has committed a move.
 * Players' notes are not part of this: they stay on their device.
 */
import { Chess } from 'chess.js';
import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { currentUser, requireAdmin, requireUser } from '../lib/auth.js';
import { timeZoneOf } from '../lib/activity.js';
import { activeSubscription } from '../bots/routes.js';
import { EnginePool } from '../bots/engine.js';
import { tierAtLeast } from '../../src/bots/plans.js';
import { returnPoints, applyResult, ratingChange } from '../../src/puzzles/rating.js';
import { THEMES, uciMove } from '../../src/evaluate/themes.js';
import {
  JUDGMENTS, addDays, dailyNumber, freshEvaluator, gradeMove, judgmentOf, positionDrift, ratingResult, recordTheme, rightMoves, scoreAnswer, whiteCp,
} from '../../src/evaluate/core.js';
import { ensureDaily, evalSettings, findPositions, forgetEvalSettings, positionFromPgn, savePosition, studioExamine } from '../lib/evalPositions.js';

/** Positions one Pro player may take a day. */
export const EXTRA_PER_DAY = 100;
/** A missed position comes back after this many new ones. */
const REMATCH_EVERY = 6;
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const UUID_PATH = /^\/api\/evaluate\/([0-9a-f-]{36})\/answer$/i;

const localDate = zone => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const cleanClient = value => (typeof value === 'string' && value.length >= 8 && value.length <= 100 ? value : '');
const COLUMNS = 'p.*';

/** What the player sees before answering: the position only. */
const publicPosition = (p, { daily = false, date = null, rematch = false } = {}) => ({
  id: p.id, fen: p.fen, daily, rematch, date, number: date ? dailyNumber(date) : null, rating: p.rating,
});

const sanOf = (fen, uci) => { try { return new Chess(fen).move(uciMove(uci)).san; } catch { return uci; } };
/** A line in move notation from `fen`: ['Rd1', 'Qe7', …]. */
function sanLine(fen, pv = [], max = 8) {
  const chess = new Chess(fen);
  const out = [];
  for (const uci of pv.slice(0, max)) { try { out.push(chess.move(uciMove(uci)).san); } catch { break; } }
  return out;
}
const legal = (fen, uci) => { try { return Boolean(new Chess(fen).move(uciMove(uci))); } catch { return false; } };

async function accessOf(user) {
  if (!user) return { signedIn: false, pro: false, premium: false, left: 0 };
  const admin = user.role === 'admin';
  const sub = admin ? null : await activeSubscription(pool, user.id);
  const pro = admin || tierAtLeast(sub, 'pro');
  const premium = admin || tierAtLeast(sub, 'premium');
  const { rows: [r] } = await pool.query("SELECT COUNT(*)::int AS n FROM eval_attempts WHERE user_id=$1 AND NOT daily AND created_at > NOW() - INTERVAL '24 hours'", [user.id]);
  return { signedIn: true, pro, premium, left: pro ? Math.max(0, EXTRA_PER_DAY - r.n) : 0 };
}

async function readPlayer(db, userId) {
  const { rows: [r] } = await db.query('SELECT rating,data FROM eval_players WHERE user_id=$1', [userId]);
  return r ? { ...freshEvaluator(), ...r.data, rating: r.rating } : null;
}
async function writePlayer(db, userId, player) {
  const { rating, ...data } = player;
  await db.query(`INSERT INTO eval_players(user_id,rating,data,updated_at) VALUES($1,$2,$3,NOW())
    ON CONFLICT (user_id) DO UPDATE SET rating=EXCLUDED.rating,data=EXCLUDED.data,updated_at=NOW()`, [userId, rating, JSON.stringify(data)]);
}
/** What the page shows about the player: rating and the skill map. */
const playerSummary = p => (p ? {
  rating: p.rating, peak: p.peak, played: p.played, won: p.won, streak: p.streak, bestStreak: p.bestStreak || 0, bestWin: p.bestWin || 0,
  themes: p.themes || {}, history: (p.history || []).slice(-30).map(h => ({ rating: h.rating, result: h.result })),
} : null);

/**
 * What an answer is worth, worked out as in puzzles: { win, draw, loss }. A missed position that came
 * back can only give back the points it took.
 */
function stakesOf(player, p, owed = 0) {
  if (!player) return null;
  if (owed > 0) return { win: owed, draw: 0, loss: 0 };
  const base = { rating: player.rating, rd: player.rd, vol: player.vol, puzzle: p.rating, played: player.played || 0 };
  return { win: ratingChange({ ...base, result: 'win' }), draw: ratingChange({ ...base, result: 'draw' }), loss: ratingChange({ ...base, result: 'loss' }) };
}
const staked = (p, player, options = {}, owed = 0) => ({ ...publicPosition(p, { ...options, rematch: options.rematch || owed > 0 }), stakes: stakesOf(player, p, owed) });

async function attemptOf(positionId, user, clientId) {
  if (user) return (await pool.query('SELECT * FROM eval_attempts WHERE position_id=$1 AND user_id=$2', [positionId, user.id])).rows[0] || null;
  if (!clientId) return null;
  return (await pool.query('SELECT * FROM eval_attempts WHERE position_id=$1 AND user_id IS NULL AND client_id=$2', [positionId, clientId])).rows[0] || null;
}

/** A visitor who played today and then signed in: the answer becomes theirs. */
async function adoptVisitor(user, clientId) {
  if (!user || !clientId) return;
  await pool.query(`UPDATE eval_attempts v SET user_id=$1 WHERE v.user_id IS NULL AND v.client_id=$2
    AND NOT EXISTS (SELECT 1 FROM eval_attempts u WHERE u.user_id=$1 AND u.position_id=v.position_id)`, [user.id, clientId]);
}

async function crowdOf(p) {
  const { rows } = await pool.query('SELECT move_uci, COUNT(*)::int AS n FROM eval_attempts WHERE position_id=$1 AND move_uci IS NOT NULL GROUP BY move_uci ORDER BY n DESC', [p.id]);
  const total = rows.reduce((s, r) => s + r.n, 0);
  return { total, moves: rows.slice(0, 4).map(r => ({ uci: r.move_uci, san: sanOf(p.fen, r.move_uci), n: r.n, pct: total ? Math.round((r.n / total) * 100) : 0 })) };
}

/** Everything shown after the move is committed. */
async function revealOf(p, a, extra = {}) {
  const turn = p.fen.split(' ')[1];
  const lines = p.lines || [];
  const grade = gradeMove(lines, a.move_uci);
  const truth = judgmentOf(p.eval_cp);
  const right = rightMoves(lines);
  const masterGrade = p.master_uci ? gradeMove(lines, p.master_uci) : null;
  return {
    positionId: p.id,
    fen: p.fen,
    judgment: a.judgment,
    truth,
    truthLabel: JUDGMENTS.find(j => j.value === truth)?.label,
    move: { uci: a.move_uci, san: sanOf(p.fen, a.move_uci), mark: a.mark || grade.mark, loss: grade.loss },
    candidates: (a.candidates || []).map(uci => ({ uci, san: sanOf(p.fen, uci), mark: gradeMove(lines, uci).mark })),
    score: a.score,
    delta: a.user_id ? a.delta ?? 0 : null, // what the answer did to the player's Elo
    thinkMs: a.think_ms,
    best: { uci: p.best_uci, san: sanOf(p.fen, p.best_uci) },
    right: right.map(uci => ({ uci, san: sanOf(p.fen, uci) })),
    evalCp: p.eval_cp,
    lines: lines.slice(0, 3).map(l => ({ uci: l.move, san: sanOf(p.fen, l.move), cp: whiteCp(l.cp, turn), line: sanLine(p.fen, l.pv, 8), pv: (l.pv || []).slice(0, 8) })),
    theme: p.theme,
    explanation: p.explanation || '',
    route: p.route || [],
    master: p.master_uci ? {
      uci: p.master_uci, san: sanOf(p.fen, p.master_uci), white: p.white, black: p.black, whiteElo: p.white_elo, blackElo: p.black_elo,
      event: p.event, year: p.year, url: p.game_url, next: (p.next_moves || []).slice(0, 7), nextSan: sanLine(p.fen, p.next_moves || [], 7),
      mark: masterGrade.mark, engineAgrees: right.includes(p.master_uci),
    } : null,
    crowd: await crowdOf(p),
    ...extra,
  };
}

async function dailyPosition(date) {
  let { rows: [d] } = await pool.query('SELECT position_id FROM eval_daily WHERE day=$1', [date]);
  if (!d) { const id = await ensureDaily(pool, date).catch(() => null); d = id ? { position_id: id } : null; }
  if (!d) return null;
  return (await pool.query(`SELECT ${COLUMNS} FROM eval_positions p WHERE p.id=$1`, [d.position_id])).rows[0] || null;
}

/** Grades and saves one answer; returns the reveal. */
async function answer(req, res, user, positionId, today) {
  const data = await body(req, { max: 4_000 });
  const { rows: [p] } = await pool.query(`SELECT ${COLUMNS} FROM eval_positions p WHERE p.id=$1`, [positionId]);
  if (!p) return send(res, 404, { error: 'That position was not found.' });
  const judgment = Number(data.judgment);
  if (!Number.isInteger(judgment) || judgment < -3 || judgment > 3) return send(res, 400, { error: 'Say who stands better first.' });
  const move = String(data.move || '');
  if (!UCI.test(move) || !legal(p.fen, move)) return send(res, 400, { error: 'That move is not legal here.' });
  const candidates = (Array.isArray(data.candidates) ? data.candidates : []).map(String).filter(c => UCI.test(c) && legal(p.fen, c));
  const thinkMs = Math.max(0, Math.min(3_600_000, Math.round(Number(data.thinkMs) || 0)));
  const clientId = cleanClient(data.clientId);

  const { rows: [daily] } = await pool.query('SELECT 1 FROM eval_daily WHERE position_id=$1 AND (day=$2 OR day=$3)', [p.id, today, addDays(today, -1)]);
  const isDaily = Boolean(daily);
  let row = await attemptOf(p.id, user, clientId);
  const rematch = Boolean(row && !row.answered_at && row.owed > 0);
  if (row?.answered_at) return send(res, 200, { ...(await revealOf(p, row)), already: true, access: await accessOf(user) });
  if (!isDaily) {
    if (!user) return send(res, 401, { error: 'Sign in required.' });
    if (!row) return send(res, 402, { error: 'More positions come with Pro.', upgrade: 'pro' });
  }
  if (!user && !clientId) return send(res, 400, { error: 'This browser could not be recognised. Reload the page and try again.' });

  const grade = gradeMove(p.lines, move);
  const score = scoreAnswer({ judgment, truth: judgmentOf(p.eval_cp), mark: grade.mark, thinkMs });
  const result = ratingResult(grade.mark);
  let rating = null, delta = 0, owed = 0;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (user) {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`eval-player:${user.id}`]);
      const before = await readPlayer(client, user.id) || freshEvaluator();
      let player = before;
      if (rematch) {
        // a missed position came back: solving it now returns what it took
        if (result === 'win') player = { ...returnPoints(player, row.owed), themes: player.themes, sinceRematch: player.sinceRematch };
        owed = result === 'win' ? 0 : row.owed;
        delta = player.rating - before.rating;
      } else {
        const after = applyResult(before, { puzzle: p.rating, result, title: p.theme });
        player = { ...after.player, themes: recordTheme(before.themes, p.theme, result === 'win'), sinceRematch: (before.sinceRematch || 0) + (isDaily ? 0 : 1) };
        delta = after.delta;
        owed = result === 'loss' ? -delta : 0;
        await client.query('UPDATE eval_positions SET plays=plays+1,wins=wins+$2,rating=$3 WHERE id=$1',
          [p.id, result === 'win' ? 1 : 0, positionDrift({ rating: p.rating, player: before.rating, result, min: p.rating_min, max: p.rating_max })]);
      }
      await writePlayer(client, user.id, player);
      rating = { before: before.rating, after: player.rating, delta };
      await client.query(
        `INSERT INTO eval_attempts(position_id,user_id,client_id,daily,judgment,move_uci,mark,candidates,think_ms,score,delta,owed,answered_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW())
         ON CONFLICT (position_id,user_id) WHERE user_id IS NOT NULL DO UPDATE SET judgment=EXCLUDED.judgment,move_uci=EXCLUDED.move_uci,mark=EXCLUDED.mark,
           candidates=EXCLUDED.candidates,think_ms=EXCLUDED.think_ms,score=EXCLUDED.score,delta=eval_attempts.delta+EXCLUDED.delta,owed=EXCLUDED.owed,answered_at=NOW()
         WHERE eval_attempts.answered_at IS NULL`,
        [p.id, user.id, clientId || null, isDaily, judgment, move, grade.mark, candidates.slice(0, 3), thinkMs, score.total, delta, owed]);
    } else {
      await client.query(
        `INSERT INTO eval_attempts(position_id,client_id,daily,judgment,move_uci,mark,candidates,think_ms,score,answered_at)
         VALUES($1,$2,TRUE,$3,$4,$5,$6,$7,$8,NOW()) ON CONFLICT (position_id,client_id) WHERE user_id IS NULL DO NOTHING`,
        [p.id, clientId, judgment, move, grade.mark, candidates.slice(0, 3), thinkMs, score.total]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
  row = await attemptOf(p.id, user, clientId);
  const player = user ? playerSummary(await readPlayer(pool, user.id)) : null;
  return send(res, 200, { ...(await revealOf(p, row, { points: score, rematch })), rating, player, access: await accessOf(user) });
}

/** A fresh position near the player's rating, a missed one coming back now and then, or the one still open. */
async function nextPosition(res, user, today) {
  const access = await accessOf(user);
  if (!access.pro) return send(res, 402, { error: 'More positions come with Pro.', upgrade: 'pro', access });
  const open = (await pool.query(
    `SELECT ${COLUMNS}, a.owed FROM eval_attempts a JOIN eval_positions p ON p.id=a.position_id
     WHERE a.user_id=$1 AND NOT a.daily AND a.answered_at IS NULL ORDER BY a.created_at DESC LIMIT 1`, [user.id])).rows[0];
  const player = await readPlayer(pool, user.id) || freshEvaluator();
  if (open) return send(res, 200, { position: staked(open, player, {}, open.owed), access });
  if (access.left <= 0) return send(res, 429, { error: `That is ${EXTRA_PER_DAY} positions in a day. More open in a few hours.`, access });
  // a missed position comes back after a few new ones
  if ((player.sinceRematch || 0) >= REMATCH_EVERY) {
    const { rows: [missed] } = await pool.query(
      `UPDATE eval_attempts SET answered_at=NULL WHERE id=(SELECT id FROM eval_attempts WHERE user_id=$1 AND NOT daily AND owed>0 AND answered_at < NOW() - INTERVAL '10 minutes'
         ORDER BY answered_at LIMIT 1) RETURNING position_id, owed`, [user.id]);
    if (missed) {
      await writePlayer(pool, user.id, { ...player, sinceRematch: 0 });
      const { rows: [p] } = await pool.query(`SELECT ${COLUMNS} FROM eval_positions p WHERE p.id=$1`, [missed.position_id]);
      return send(res, 200, { position: staked(p, player, { rematch: true }, missed.owed), access });
    }
  }
  // never today's or the coming daily positions, never one already met
  const { rows: candidates } = await pool.query(
    `SELECT ${COLUMNS} FROM eval_positions p WHERE p.status='live'
       AND NOT EXISTS (SELECT 1 FROM eval_attempts a WHERE a.position_id=p.id AND a.user_id=$1)
       AND NOT EXISTS (SELECT 1 FROM eval_daily d WHERE d.position_id=p.id AND d.day >= $3::date - 1)
     ORDER BY ABS(p.rating - $2) + random() * 250 LIMIT 3`, [user.id, player.rating + 20, today]);
  for (const p of candidates) {
    const claimed = await pool.query('INSERT INTO eval_attempts(position_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [p.id, user.id]);
    if (claimed.rowCount) return send(res, 200, { position: staked(p, player), access: { ...access, left: access.left - 1 } });
  }
  return send(res, 503, { error: 'New positions are on their way. Try again later.', access });
}

// ---------------------------------------------------------------- Studio

let studioEngine = null, studioTimer = null;
/** One engine for Studio, closed again after a few idle minutes (it costs memory). */
function engineForStudio() {
  studioEngine ||= new EnginePool(1, 'evaluate-studio');
  clearTimeout(studioTimer);
  studioTimer = setTimeout(() => { studioEngine?.close(); studioEngine = null; }, 5 * 60_000);
  studioTimer.unref?.();
  return studioEngine;
}
let finding = null;
/** EVAL_FINDER=off: no engine on this server (one engine needs about 0.5 GB). Positions come in as an import file. */
const NO_ENGINE = 'The engine is turned off on this server. Find positions on a computer with scripts/eval-positions.mjs, then import the file here.';
const engineOff = () => process.env.EVAL_FINDER === 'off';

const adminRow = p => ({
  id: p.id, fen: p.fen, bestUci: p.best_uci, bestSan: sanOf(p.fen, p.best_uci), evalCp: p.eval_cp, theme: p.theme, explanation: p.explanation,
  quality: p.quality, status: p.status, source: p.source, rating: p.rating, plays: p.plays, wins: p.wins, route: p.route,
  master: p.master_uci ? { san: sanOf(p.fen, p.master_uci), white: p.white, black: p.black, event: p.event, year: p.year } : null,
  line: sanLine(p.fen, p.lines?.[0]?.pv || [], 8), createdAt: p.created_at,
});

/** One position from an import file, checked like Studio's import; null when it is not usable. */
export function validImport(x) {
  try {
    if (!x || typeof x.fen !== 'string' || !Array.isArray(x.lines) || !x.lines.length) return null;
    new Chess(x.fen);
    if (!legal(x.fen, x.bestUci) || !THEMES.includes(x.theme)) return null;
    const lines = x.lines.slice(0, 5).map(l => ({ move: String(l.move), cp: Math.round(Number(l.cp)), pv: (l.pv || []).slice(0, 8).map(String) }));
    if (lines.some(l => !legal(x.fen, l.move) || !Number.isFinite(l.cp))) return null;
    const r = x.rating || {};
    const num = (v, d) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : d);
    return {
      fen: x.fen, signature: x.fen.split(' ').slice(0, 4).join(' '), lines, evalCp: num(x.evalCp, 0), bestUci: x.bestUci, depth: num(x.depth, 0), theme: x.theme,
      explanation: String(x.explanation || '').slice(0, 300), route: (x.route || []).filter(s => /^[a-h][1-8]$/.test(s)).slice(0, 8), quality: num(x.quality, 0),
      status: x.status === 'live' ? 'live' : 'review', masterUci: x.masterUci && legal(x.fen, x.masterUci) ? x.masterUci : null,
      nextMoves: (x.nextMoves || []).map(String).filter(m => UCI.test(m)).slice(0, 7), source: 'import',
      rating: { rating: num(r.rating, 1500), min: num(r.min, 1100), max: num(r.max, 1900) },
      game: { white: String(x.white || '').slice(0, 80), black: String(x.black || '').slice(0, 80), whiteElo: num(x.whiteElo, null), blackElo: num(x.blackElo, null), event: String(x.event || '').slice(0, 120), year: num(x.year, null), url: /^https:\/\/lichess\.org\//.test(x.url || '') ? x.url : '' },
    };
  } catch { return null; }
}

async function handleAdmin(req, res, url) {
  const path = url.pathname;
  if (!await requireAdmin(req, res)) return;
  if (req.method === 'GET' && path === '/api/admin/evaluate') {
    const status = ['live', 'review', 'hidden'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : null;
    const { rows } = await pool.query(`SELECT ${COLUMNS} FROM eval_positions p WHERE ($1::text IS NULL OR p.status=$1) ORDER BY p.status='review' DESC, p.created_at DESC LIMIT 300`, [status]);
    const { rows: counts } = await pool.query('SELECT status,COUNT(*)::int AS n FROM eval_positions GROUP BY status');
    return send(res, 200, { positions: rows.map(adminRow), counts: Object.fromEntries(counts.map(c => [c.status, c.n])), settings: await evalSettings(pool, { fresh: true }), finding: Boolean(finding), engine: !engineOff() });
  }
  if (req.method === 'PUT' && path === '/api/admin/evaluate/settings') {
    const d = await body(req, { max: 2_000 });
    const current = await evalSettings(pool, { fresh: true });
    const next = {
      enabled: typeof d.enabled === 'boolean' ? d.enabled : current.enabled,
      target: Number.isInteger(d.target) && d.target >= 10 && d.target <= 5000 ? d.target : current.target,
      upkeepSeconds: Number.isInteger(d.upkeepSeconds) && d.upkeepSeconds >= 0 && d.upkeepSeconds <= 900 ? d.upkeepSeconds : current.upkeepSeconds,
    };
    await pool.query("INSERT INTO app_settings(key,value) VALUES('evaluate',$1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()", [JSON.stringify(next)]);
    forgetEvalSettings();
    return send(res, 200, next);
  }
  if (req.method === 'POST' && path === '/api/admin/evaluate/examine') {
    if (engineOff()) return send(res, 503, { error: NO_ENGINE });
    const d = await body(req, { max: 200_000 });
    let input;
    try {
      if (d.pgn) input = positionFromPgn(String(d.pgn), d.move, d.side === 'b' ? 'b' : 'w');
      else { const fen = new Chess(String(d.fen || '').trim()).fen(); input = { fen, masterUci: null, nextMoves: [], game: {} }; }
    } catch (error) { return send(res, 400, { error: error.message || 'That position could not be read.' }); }
    const found = await studioExamine(engineForStudio(), { ...input, depth: 18 });
    return send(res, 200, { ...found, game: input.game, bestSan: sanOf(found.fen, found.bestUci), line: sanLine(found.fen, found.lines[0]?.pv || [], 8) });
  }
  if (req.method === 'POST' && path === '/api/admin/evaluate/save') {
    const d = await body(req, { max: 200_000 });
    const src = d.position || {};
    const p = validImport({ ...src, ...(src.game || {}), status: d.status === 'live' ? 'live' : 'review', explanation: d.explanation });
    if (!p) return send(res, 400, { error: 'This position could not be saved.' });
    const id = await savePosition(pool, { ...p, source: 'studio' }, p.game);
    if (!id) return send(res, 409, { error: 'This position is already in the list.' });
    return send(res, 201, { id });
  }
  if (req.method === 'POST' && path === '/api/admin/evaluate/import') {
    const d = await body(req, { max: 20_000_000 });
    const list = Array.isArray(d.positions) ? d.positions : [];
    let added = 0, skipped = 0;
    for (const x of list.slice(0, 5000)) {
      const p = validImport(x);
      if (!p) { skipped++; continue; }
      if (await savePosition(pool, p, p.game)) added++; else skipped++;
    }
    return send(res, 200, { added, skipped });
  }
  if (req.method === 'POST' && path === '/api/admin/evaluate/find') {
    if (engineOff()) return send(res, 503, { error: NO_ENGINE });
    if (!finding) {
      const engine = new EnginePool(1, 'evaluate-find');
      finding = findPositions(pool, engine, { want: 10, deadline: Date.now() + 10 * 60_000, depth: 16 })
        .catch(error => console.error('Finding positions failed:', error.message))
        .finally(() => { engine.close(); finding = null; });
    }
    return send(res, 202, { finding: true });
  }
  const one = /^\/api\/admin\/evaluate\/([0-9a-f-]{36})$/i.exec(path);
  if (one && req.method === 'PATCH') {
    const d = await body(req, { max: 4_000 });
    const sets = [], values = [one[1]];
    if (['live', 'review', 'hidden'].includes(d.status)) { values.push(d.status); sets.push(`status=$${values.length}`); }
    if (THEMES.includes(d.theme)) { values.push(d.theme); sets.push(`theme=$${values.length}`); }
    if (typeof d.explanation === 'string') { values.push(d.explanation.trim().slice(0, 300)); sets.push(`explanation=$${values.length}`); }
    if (!sets.length) return send(res, 400, { error: 'Nothing to change.' });
    const { rows: [p] } = await pool.query(`UPDATE eval_positions SET ${sets.join(',')} WHERE id=$1 RETURNING *`, values);
    if (!p) return send(res, 404, { error: 'That position was not found.' });
    return send(res, 200, adminRow(p));
  }
  if (one && req.method === 'DELETE') {
    await pool.query('DELETE FROM eval_positions WHERE id=$1', [one[1]]);
    return send(res, 200, { deleted: true });
  }
  return send(res, 404, { error: 'API route not found.' });
}

export async function handleEvaluateRoute(req, res, url) {
  const { pathname } = url;
  if (pathname.startsWith('/api/admin/evaluate')) return handleAdmin(req, res, url);
  if (!pathname.startsWith('/api/evaluate/')) return NOT_HANDLED;
  const settings = await evalSettings(pool);
  const today = localDate(timeZoneOf(req));
  if (!settings.enabled) return send(res, 404, { error: 'Evaluate the Position is not open yet.' });

  if (req.method === 'GET' && pathname === '/api/evaluate/daily') {
    const user = await currentUser(req);
    const clientId = cleanClient(url.searchParams.get('clientId'));
    await adoptVisitor(user, clientId);
    const p = await dailyPosition(today);
    const access = await accessOf(user);
    const stored = user ? await readPlayer(pool, user.id) || freshEvaluator() : null;
    const player = playerSummary(stored);
    if (!p) return send(res, 200, { date: today, number: dailyNumber(today), position: null, preparing: true, access, player });
    const a = await attemptOf(p.id, user, clientId);
    const played = a?.answered_at ? await revealOf(p, a) : null;
    return send(res, 200, { date: today, number: dailyNumber(today), position: staked(p, played ? null : stored, { daily: true, date: today }), played, access, player });
  }
  if (req.method === 'POST' && pathname === '/api/evaluate/next') {
    const user = await requireUser(req, res); if (!user) return;
    return nextPosition(res, user, today);
  }
  if (req.method === 'GET' && pathname === '/api/evaluate/me') {
    const user = await requireUser(req, res); if (!user) return;
    return send(res, 200, { player: playerSummary(await readPlayer(pool, user.id) || freshEvaluator()), access: await accessOf(user) });
  }
  // a position this player already answered, opened again from their notebook
  const again = /^\/api\/evaluate\/([0-9a-f-]{36})$/i.exec(pathname);
  if (req.method === 'GET' && again) {
    const user = await currentUser(req);
    const clientId = cleanClient(url.searchParams.get('clientId'));
    const { rows: [p] } = await pool.query(`SELECT ${COLUMNS} FROM eval_positions p WHERE p.id=$1`, [again[1]]);
    const a = p ? await attemptOf(p.id, user, clientId) : null;
    if (!p || !a?.answered_at) return send(res, 404, { error: 'This position is not in your answers.' });
    return send(res, 200, { position: publicPosition(p), played: await revealOf(p, a), access: await accessOf(user) });
  }
  const match = UUID_PATH.exec(pathname);
  if (req.method === 'POST' && match) return answer(req, res, await currentUser(req), match[1], today);
  return NOT_HANDLED;
}
