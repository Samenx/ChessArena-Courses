/**
 * Evaluate the Position: finding positions. Real classical games from Lichess broadcasts (over-the-board
 * tournaments, with names, events and years) are read, calm middlegame positions are picked, and
 * Stockfish keeps only those whose best move is a quiet move with a real, lasting strategic idea:
 *
 *   cheap filters (no check, level material, enough pieces, Lichess's own eval calm)
 *   → a shallow search (the best move is quiet and stands out)
 *   → a deep search (multipv 5): one clearly best quiet idea, game not decided (core.judgeLines)
 *   → the opponent's threat (a null-move search), the idea (themes.classifyMove), the line keeps the
 *     material level, the master's own move → a quality score: live, review, or dropped.
 *
 * Used by the hourly upkeep (one engine, a short time budget) and by scripts/eval-positions.js (several
 * engines, for a big first batch that is imported in Studio).
 */
import crypto from 'node:crypto';
import { Chess } from 'chess.js';
import { userAgent } from '../bots/importers.js';
import { EnginePool } from '../bots/engine.js';
import { posKey } from '../../src/botcore/chessFeatures.js';
import { classifyMove, materialBalance, materialLoss, materialSwing, uciMove } from '../../src/evaluate/themes.js';
import { addDays, judgeLines, positionRating, qualityScore, statusFor, whiteCp, winChance } from '../../src/evaluate/core.js';

const LICHESS = 'https://lichess.org';
export const MIN_ELO = 2300; // both players: masters only
export const MAX_ELO = 2900; // above this the players are engines, not people
/** Broadcasts of engine leagues and chess variants: no human master's idea to learn from. */
const FAST_CHESS = /\b(rapid|blitz|bullet|armageddon|tiebreaks?)\b/i;
const SEARCH_WORDS = ['Championship', 'Olympiad', 'Open', 'Memorial', 'League', 'Masters', 'Cup', 'Grand Prix'];
export const NOT_HUMAN_CHESS = /\b(tcec|ccc|computer|engines?|bots?|freestyle|chess ?960|fischer random)\b/i;
const FIRST_PLY = 24, LAST_PLY = 70;
const PER_GAME = 6; // candidate positions tried per game
export const DEEP_DEPTH = Number(process.env.EVAL_DEPTH || 18);

// ---------------------------------------------------------------- reading PGN

/** Games of a PGN file: [{ headers, sans, evals }], `evals[i]` = Lichess's eval (pawns, White) after move i. */
export function parsePgnGames(text) {
  const games = [];
  for (const chunk of String(text || '').split(/\n\s*\n(?=\[)/)) {
    const headers = {};
    for (const m of chunk.matchAll(/^\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm)) headers[m[1]] = m[2];
    const body = chunk.replace(/^\[.*\]\s*$/gm, '');
    const sans = [], evals = [];
    let depth = 0, i = 0;
    while (i < body.length) {
      const c = body[i];
      if (c === '{') {
        const end = body.indexOf('}', i);
        const comment = body.slice(i + 1, end < 0 ? body.length : end);
        const ev = /\[%eval\s+(#?-?[\d.]+)\]/.exec(comment);
        if (ev && depth === 0 && sans.length) evals[sans.length - 1] = ev[1].startsWith('#') ? (ev[1].includes('-') ? -99 : 99) : Number(ev[1]);
        i = end < 0 ? body.length : end + 1; continue;
      }
      if (c === '(') { depth++; i++; continue; }
      if (c === ')') { depth = Math.max(0, depth - 1); i++; continue; }
      if (/\s/.test(c)) { i++; continue; }
      let j = i; while (j < body.length && !/[\s{}()]/.test(body[j])) j++;
      const token = body.slice(i, j); i = j;
      if (depth) continue;
      if (/^\d+\.+$/.test(token) || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(token) || token.startsWith('$')) continue;
      const san = token.replace(/^\d+\.+/, '').replace(/[?!]+$/, '');
      if (san) sans.push(san);
    }
    if (sans.length) games.push({ headers, sans, evals });
  }
  return games;
}

/** A game's moves as UCI and the position before each one; stops at the first move chess.js refuses. */
export function replay(sans) {
  const chess = new Chess();
  const fens = [], ucis = [];
  for (const san of sans) {
    fens.push(chess.fen());
    let m; try { m = chess.move(san); } catch { break; }
    ucis.push(m.from + m.to + (m.promotion || ''));
  }
  return { fens: fens.slice(0, ucis.length), ucis };
}

const pieceCount = chess => chess.board().flat().filter(p => p && p.type !== 'p' && p.type !== 'k').length;

/** Plies of a game worth a closer look (cheap checks only), spread over the middlegame. */
export function candidatePlies(game, { fens, ucis }) {
  const out = [];
  for (let ply = FIRST_PLY; ply < Math.min(LAST_PLY, ucis.length - 2); ply++) {
    const chess = new Chess(fens[ply]);
    if (chess.inCheck()) continue;
    if (Math.abs(materialBalance(chess)) > 1) continue;
    if (pieceCount(chess) < 5) continue;
    // Lichess's eval of this position (after the previous move) is calm, and the master's move kept it calm
    const before = game.evals[ply - 1], after = game.evals[ply];
    if (typeof before === 'number' && Math.abs(before) > 2.5) continue;
    if (typeof before === 'number' && typeof after === 'number' && Math.abs(after - before) > 1.2) continue;
    out.push(ply);
  }
  // spread: every few plies, a mix of both colours
  const step = Math.max(1, Math.floor(out.length / PER_GAME));
  return out.filter((_, i) => i % step === 0).slice(0, PER_GAME);
}

// ---------------------------------------------------------------- the engine checks

const movesOf = (fen, uci) => { try { return new Chess(fen).move(uciMove(uci)); } catch { return null; } };
const factsOf = move => ({ capture: Boolean(move?.captured), check: Boolean(move?.san?.includes('+') || move?.san?.includes('#')), promotion: Boolean(move?.promotion) });

/** The position with the other side to move, or null when that is not legal (the side to move is in check). */
function nullMove(fen) {
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w'; parts[3] = '-';
  try { const c = new Chess(parts.join(' ')); return c.inCheck() ? null : c.fen(); } catch { return null; }
}

/**
 * Everything the engine says about one position. Returns null (with `why`) when it is not a good
 * position, else the record to save. `engine` has analyse(fen, options).
 */
export async function examinePosition(engine, { fen, masterUci = null, nextMoves = [], depth = DEEP_DEPTH }) {
  const chess = new Chess(fen);
  // quick look first: most positions fail here, cheaply
  const quick = await engine.analyse(fen, { multipv: 3, depth: 10 });
  if (quick.length < 3) return { why: 'too few moves' };
  const quickBest = movesOf(fen, quick[0].move);
  const qf = factsOf(quickBest);
  if (qf.capture || qf.check || qf.promotion) return { why: 'the best move is forcing' };
  if (Math.abs(quick[0].cp) > 300) return { why: 'already decided' };
  if (winChance(quick[0].cp) - winChance(quick[2].cp) < 4) return { why: 'no move stands out' };

  const lines = await engine.analyse(fen, { multipv: 5, depth });
  const best = lines[0];
  if (!best) return { why: 'no answer' };
  const bestMove = movesOf(fen, best.move);
  const verdict = judgeLines(lines, factsOf(bestMove));
  if (!verdict.ok) return { why: verdict.reason };
  // the other moves must be worse for positional reasons, not because they lose material
  if (materialLoss(fen, lines[verdict.strong.length]?.pv || [], 8) > 1) return { why: 'the other moves lose material (tactics)' };

  // the opponent's idea, if they could move twice: what prophylaxis would stop
  let threat = null;
  const flipped = nullMove(fen);
  if (flipped) {
    const [t] = await engine.analyse(flipped, { multipv: 1, depth: 12 });
    // a real threat: it would gain them at least 0.8 over the position's score
    if (t && t.cp - -best.cp >= 80) threat = t.move;
  }

  const idea = classifyMove(fen, best.move, { pv: best.pv, threat });
  const swing = materialSwing(fen, best.pv, 8);

  // the master's own move: the same move, or the same plan played well enough
  let human = false, sameTheme = false;
  if (masterUci) {
    human = verdict.strong.includes(masterUci);
    if (!human) {
      let masterCp = lines.find(l => l.move === masterUci)?.cp;
      if (masterCp === undefined) masterCp = (await engine.analyse(fen, { multipv: 1, depth: 12, searchmoves: [masterUci] }))[0]?.cp;
      const masterIdea = classifyMove(fen, masterUci, { pv: [masterUci], threat });
      sameTheme = masterIdea.theme === idea.theme && typeof masterCp === 'number' && winChance(best.cp) - winChance(masterCp) <= 6;
    }
  }

  const quality = qualityScore({ confidence: idea.confidence, lasts: idea.lasts, swing, human, sameTheme, gap: verdict.gap, theme: idea.theme });
  const status = statusFor(quality);
  if (!status) return { why: idea.theme === 'improve' ? 'no named idea' : swing > 1 ? 'the line wins material (tactics)' : `quality ${quality}`, quality, theme: idea.theme };

  const rating = positionRating({ gap: verdict.gap, theme: idea.theme, masterFound: human, strongCount: verdict.strong.length, quickAgrees: quick[0].move === best.move, evalCp: whiteCp(best.cp, chess.turn()) });
  return {
    fen,
    signature: posKey(fen),
    lines,
    evalCp: whiteCp(best.cp, chess.turn()),
    bestUci: best.move,
    depth,
    theme: idea.theme,
    route: idea.route,
    quality,
    status,
    masterUci,
    nextMoves,
    rating,
    gap: verdict.gap,
    swing,
    lasts: idea.lasts,
    human,
    sameTheme,
  };
}

/**
 * A position an admin pastes in Studio: the same checks, but nothing is dropped. Returns the record
 * and `warnings` (the reasons the finder would have skipped it), so the admin decides.
 */
export async function studioExamine(engine, { fen, masterUci = null, nextMoves = [], depth = DEEP_DEPTH }) {
  const chess = new Chess(fen);
  const lines = await engine.analyse(fen, { multipv: 5, depth });
  const best = lines[0];
  if (!best) throw new Error('This position has no legal moves.');
  const warnings = [];
  const verdict = judgeLines(lines, factsOf(movesOf(fen, best.move)));
  if (!verdict.ok) warnings.push(verdict.reason);
  else if (materialLoss(fen, lines[verdict.strong.length]?.pv || [], 8) > 1) warnings.push('the other moves lose material (tactics)');
  let threat = null;
  const flipped = nullMove(fen);
  if (flipped) {
    const [t] = await engine.analyse(flipped, { multipv: 1, depth: 12 });
    if (t && t.cp - -best.cp >= 80) threat = t.move;
  }
  const idea = classifyMove(fen, best.move, { pv: best.pv, threat });
  const swing = materialSwing(fen, best.pv, 8);
  if (swing > 1) warnings.push('the line wins material (tactics)');
  if (idea.theme === 'improve') warnings.push('no named idea');
  else if (!idea.lasts) warnings.push('the idea does not last in the engine line');
  const human = Boolean(masterUci) && (verdict.strong || [best.move]).includes(masterUci);
  const gap = verdict.gap ?? (lines[1] ? Math.round((winChance(best.cp) - winChance(lines[1].cp)) * 10) / 10 : 0);
  const quality = qualityScore({ confidence: idea.confidence, lasts: idea.lasts, swing, human, gap, theme: idea.theme });
  return {
    fen, signature: posKey(fen), lines, evalCp: whiteCp(best.cp, chess.turn()), bestUci: best.move, depth,
    theme: idea.theme, route: idea.route, quality, status: 'review', masterUci, nextMoves,
    rating: positionRating({ gap, theme: idea.theme, masterFound: human, strongCount: verdict.strong?.length || 1 }),
    warnings, source: 'studio',
  };
}

/** The position before a move of a PGN: `move` is the move number, `side` 'w' or 'b'. */
export function positionFromPgn(pgn, move, side = 'w') {
  const [game] = parsePgnGames(pgn);
  if (!game) throw new Error('No game was found in this PGN.');
  const played = replay(game.sans);
  const ply = (Number(move) - 1) * 2 + (side === 'b' ? 1 : 0);
  if (!Number.isInteger(ply) || ply < 0 || ply >= played.ucis.length) throw new Error('That move is not in the game.');
  return { fen: played.fens[ply], masterUci: played.ucis[ply], nextMoves: played.ucis.slice(ply, ply + 7), game: gameInfo(game.headers) };
}

// ---------------------------------------------------------------- storing

/** Saves one examined position; false when it is already there. */
export async function savePosition(db, p, game = {}) {
  const { rows } = await db.query(
    `INSERT INTO eval_positions(fen,signature,lines,eval_cp,best_uci,depth,theme,explanation,route,quality,master_uci,next_moves,
       white,black,white_elo,black_elo,event,year,game_url,source,status,rating,rating_min,rating_max)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)
     ON CONFLICT (signature) DO NOTHING RETURNING id`,
    [p.fen, p.signature, JSON.stringify(p.lines), p.evalCp, p.bestUci, p.depth || 0, p.theme, p.explanation || '', p.route || [], p.quality || 0,
      p.masterUci || null, p.nextMoves || [], game.white || '', game.black || '', game.whiteElo || null, game.blackElo || null,
      game.event || '', game.year || null, game.url || '', p.source || 'broadcast', p.status || 'review', p.rating.rating, p.rating.min, p.rating.max],
  );
  return rows[0]?.id || null;
}

const gameInfo = headers => ({
  white: (headers.White || '').slice(0, 80),
  black: (headers.Black || '').slice(0, 80),
  whiteElo: Number(headers.WhiteElo) || null,
  blackElo: Number(headers.BlackElo) || null,
  event: (headers.BroadcastName || headers.Event || '').slice(0, 120),
  year: Number((headers.Date || headers.UTCDate || '').slice(0, 4)) || null,
  url: /^https:\/\/lichess\.org\//.test(headers.GameURL || headers.Site || '') ? (headers.GameURL || headers.Site) : '',
});

/** Positions of one game, examined one after the other. Returns how many were saved. */
export async function scanGame(db, engine, game, { depth, deadline = Infinity, log = () => {}, accept = null } = {}) {
  const info = gameInfo(game.headers);
  if (!(info.whiteElo >= MIN_ELO && info.blackElo >= MIN_ELO) || info.whiteElo > MAX_ELO || info.blackElo > MAX_ELO) return 0;
  // standard chess from the usual start only
  if ((game.headers.Variant && !/^standard$/i.test(game.headers.Variant)) || game.headers.FEN || NOT_HUMAN_CHESS.test(info.event)) return 0;
  const played = replay(game.sans);
  let saved = 0;
  for (const ply of candidatePlies(game, played)) {
    if (Date.now() > deadline) break;
    const fen = played.fens[ply];
    const { rows: [seen] } = await db.query('SELECT 1 FROM eval_positions WHERE signature=$1', [posKey(fen)]);
    if (seen) continue;
    const found = await examinePosition(engine, { fen, masterUci: played.ucis[ply], nextMoves: played.ucis.slice(ply, ply + 7), depth });
    if (found.why) { log(`  - ${info.white} vs ${info.black}, ply ${ply}: ${found.why}`); continue; }
    if (accept && !(await accept(found))) { log(`  = ${found.theme}: enough of this idea already`); continue; }
    if (await savePosition(db, found, info)) {
      saved++;
      log(`  + ${found.status} q${found.quality} ${found.theme} ${found.bestUci} (${info.white} vs ${info.black}, ${info.event})`);
    }
  }
  return saved;
}

// ---------------------------------------------------------------- the broadcasts

/** Classical tournaments on Lichess broadcasts, most interesting first, not read before. */
// Lichess asks for one request at a time, and a minute's pause after it answers 429 (too many requests)
let lichessQueue = Promise.resolve();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
function politely(request) {
  const run = lichessQueue.then(async () => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const response = await request();
      if (response.status !== 429) return response;
      await sleep(65_000);
    }
    throw new Error('Lichess is busy (429). Try again later.');
  });
  lichessQueue = run.catch(() => {});
  return run;
}

// the list of tournaments, read once for finders running side by side
let tourList = null;
async function broadcastTours(pages) {
  if (tourList && tourList.pages >= pages && Date.now() - tourList.at < (pages > 5 ? 6 * 3600_000 : 15 * 60_000)) return tourList.tours;
  const tours = [];
  for (let page = 1; page <= pages; page++) {
    const data = await politely(() => fetch(`${LICHESS}/api/broadcast/top?page=${page}`, { headers: { accept: 'application/json', 'user-agent': userAgent() }, signal: AbortSignal.timeout(20000) }))
      .then(r => (r.ok ? r.json() : null)).catch(() => null);
    if (!data) break;
    for (const x of [...(page === 1 ? data.active || [] : []), ...(data.past?.currentPageResults || [])]) {
      const tour = x.tour;
      if (!tour?.id || (tour.info?.fideTC && tour.info.fideTC !== 'standard') || NOT_HUMAN_CHESS.test(tour.name || '')) continue;
      tours.push({ id: tour.id, name: tour.name || '', tier: tour.tier || 0 });
    }
  }
  // the top list ends after a few pages: past that, older tournaments come from the broadcast search
  if (pages > 5) {
    const seen = new Set(tours.map(t => t.id));
    for (const q of SEARCH_WORDS) {
      for (let page = 1; page <= Math.min(pages, 12); page++) {
        await sleep(3000); // the search is limited more strictly than the other calls
        const data = await politely(() => fetch(`${LICHESS}/api/broadcast/search?q=${encodeURIComponent(q)}&page=${page}`, { headers: { accept: 'application/json', 'user-agent': userAgent() }, signal: AbortSignal.timeout(20000) }))
          .then(r => (r.ok ? r.json() : null)).catch(() => null);
        const results = data?.currentPageResults || [];
        for (const x of results) {
          const tour = x.tour;
          if (!tour?.id || seen.has(tour.id)) continue;
          if ((tour.info?.fideTC && tour.info.fideTC !== 'standard') || NOT_HUMAN_CHESS.test(tour.name || '') || FAST_CHESS.test(tour.name || '')) continue;
          seen.add(tour.id);
          tours.push({ id: tour.id, name: tour.name || '', tier: tour.tier || 0 });
        }
        if (results.length < 20) break;
      }
    }
  }
  tourList = { at: Date.now(), pages, tours };
  return tours;
}

export async function freshTours(db, { pages = 3 } = {}) {
  const tours = await broadcastTours(pages);
  const { rows } = await db.query('SELECT tour_id FROM eval_sources WHERE tour_id = ANY($1)', [tours.map(t => t.id)]);
  const done = new Set(rows.map(r => r.tour_id));
  // finished tours of the strongest tier first (active ones may still grow, they are read later)
  return tours.filter(t => !done.has(t.id)).sort((a, b) => b.tier - a.tier);
}

export async function tourGames(tourId) {
  const response = await politely(() => fetch(`${LICHESS}/api/broadcast/${encodeURIComponent(tourId)}.pgn`, { headers: { 'user-agent': userAgent() }, signal: AbortSignal.timeout(60000) }));
  if (!response.ok) throw new Error(`Lichess answered ${response.status}.`);
  return parsePgnGames(await response.text());
}

/**
 * Reads tournaments until `deadline` or `want` new positions. `engine` has analyse(); `log` gets a line per
 * position; `claimed` is shared by finders running side by side. Returns { saved, tours }.
 */
export async function findPositions(db, engine, { want = 20, deadline = Infinity, depth = DEEP_DEPTH, pages = 3, log = () => {}, claimed = new Set(), accept = null } = {}) {
  let saved = 0, read = 0;
  for (const tour of await freshTours(db, { pages })) {
    if (saved >= want || Date.now() > deadline) break;
    if (claimed.has(tour.id)) continue; // another finder running at the same time took it
    claimed.add(tour.id);
    let games;
    try { games = await tourGames(tour.id); } catch (error) { log(`${tour.name}: ${error.message}`); continue; }
    log(`${tour.name}: ${games.length} games`);
    let found = 0;
    // games in a random order, so a short budget does not always look at the first round
    let complete = true;
    for (const game of games.sort(() => Math.random() - 0.5)) {
      if (saved + found >= want || Date.now() > deadline) { complete = false; break; }
      found += await scanGame(db, engine, game, { depth, deadline, log, accept });
    }
    saved += found;
    read++;
    // a tour is marked read only when it was gone through completely
    if (complete && Date.now() <= deadline) await db.query('INSERT INTO eval_sources(tour_id,name,games,found) VALUES($1,$2,$3,$4) ON CONFLICT (tour_id) DO UPDATE SET found=eval_sources.found+EXCLUDED.found,scanned_at=NOW()', [tour.id, tour.name.slice(0, 200), games.length, found]);
  }
  return { saved, tours: read };
}

// ---------------------------------------------------------------- settings, the daily position, upkeep

export const DEFAULT_EVAL_SETTINGS = Object.freeze({ enabled: true, target: 300, upkeepSeconds: 120 });

// read on every request of the page, so kept for half a minute instead of asking the database each time
let settingsCache = null;
export const forgetEvalSettings = () => { settingsCache = null; };
export async function evalSettings(db, { fresh = false } = {}) {
  if (!fresh && settingsCache && Date.now() - settingsCache.at < 30_000) return settingsCache.value;
  const { rows: [r] } = await db.query("SELECT value FROM app_settings WHERE key='evaluate'");
  const v = r?.value || {};
  const value = {
    enabled: v.enabled !== false,
    target: Number.isInteger(v.target) && v.target >= 10 && v.target <= 5000 ? v.target : DEFAULT_EVAL_SETTINGS.target,
    upkeepSeconds: Number.isInteger(v.upkeepSeconds) && v.upkeepSeconds >= 0 && v.upkeepSeconds <= 900 ? v.upkeepSeconds : DEFAULT_EVAL_SETTINGS.upkeepSeconds,
  };
  settingsCache = { at: Date.now(), value };
  return value;
}

/** The daily position for `date`, chosen once: a live position of a middle rating that was never a daily one. */
export async function ensureDaily(db, date) {
  const { rows: [have] } = await db.query('SELECT position_id FROM eval_daily WHERE day=$1', [date]);
  if (have) return have.position_id;
  // a stable choice per day: the hash of the date orders the candidates
  const seed = crypto.createHash('sha256').update(String(date)).digest('hex').slice(0, 8);
  const { rows: [p] } = await db.query(
    `SELECT id FROM eval_positions p WHERE status='live' AND NOT EXISTS (SELECT 1 FROM eval_daily d WHERE d.position_id=p.id)
     ORDER BY (rating BETWEEN 1300 AND 1900) DESC, md5(id::text || $1) LIMIT 1`, [seed]);
  if (!p) return null;
  await db.query('INSERT INTO eval_daily(day,position_id) VALUES($1,$2) ON CONFLICT (day) DO NOTHING', [date, p.id]);
  return (await db.query('SELECT position_id FROM eval_daily WHERE day=$1', [date])).rows[0]?.position_id || null;
}

let upkeepRunning = false;
/** Hours (UTC) when the site is quiet: 0:00 to 5:00, which is 3:00 to 8:00 in Arabia. */
export const QUIET_HOURS = [0, 1, 2, 3, 4];
const MIN_LIVE = 14;
/** Hourly: the next week's daily positions, and a few new positions while the pool is below its target. */
export async function evalUpkeep(db, { now = new Date() } = {}) {
  const settings = await evalSettings(db);
  if (!settings.enabled) return;
  const today = now.toISOString().slice(0, 10);
  for (let i = -1; i <= 7; i++) await ensureDaily(db, addDays(today, i));
  if (process.env.EVAL_FINDER === 'off' || !settings.upkeepSeconds || upkeepRunning) return;
  // positions waiting in the Studio review count too: the finder stops once there are enough to choose from
  const { rows: [c] } = await db.query("SELECT COUNT(*) FILTER (WHERE status='live')::int AS live, COUNT(*) FILTER (WHERE status<>'hidden')::int AS kept FROM eval_positions");
  if (c.kept >= settings.target) return;
  // the server has one processor, shared with the visitors: Stockfish runs in the night hours only,
  // unless there are not yet two weeks of daily positions
  if (c.live >= MIN_LIVE && !QUIET_HOURS.includes(now.getUTCHours())) return;
  upkeepRunning = true;
  const engines = new EnginePool(1, 'evaluate');
  try {
    await findPositions(db, engines, { want: 5, deadline: Date.now() + settings.upkeepSeconds * 1000, depth: Math.min(DEEP_DEPTH, 16), pages: 2 });
  } finally { engines.close(); upkeepRunning = false; }
}
