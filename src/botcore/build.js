/*
 * Building a bot from a player's games, passes 2–7 of the pipeline. Runs on the player's own device
 * (the browser, with Stockfish in Web Workers) and in Node for tests; the server only fetches the games
 * (pass 1) and stores what this returns.
 *  2 positions  replay every game; the position before each of the player's moves; mark known opening
 *               theory (no engine needed) and, for In-depth bots, the sample of positions to analyse
 *  3 engine     evaluate Stockfish candidates plus the played, historical and tactical moves. One game
 *               runs on one engine, in order, so the engine reuses what it just worked out; a quick
 *               look first and a deeper one only when it matters; decided games get a short look
 *  4 classify   motifs attempted / missed / allowed, mistake categories
 *  5 behaviour  history index with per-game counts and repeated dubious favourites (traps)
 *  6 model      train the move model on the train games, calibrate temperature, build the profile
 *  7 validate   measure agreement and mistake rates on held-out games the model never saw
 * Master bots analyse their newest 200 games in full; older games are "light" (see markLight).
 */
import { Chess } from 'chess.js';
import { materialKey, moveFacts, positionContext, posKey, structKey } from './chessFeatures.js';
import { replayGame } from './pgn.js';
import { cachedAnalyse, evaluateCandidates, hashBytes } from './candidates.js';
import { HistoryIndex } from './history.js';
import { calibrateTemperature, choiceProbs, features, guardLimits, qualify, severityOf, train, weightsByName } from './model.js';
import { personalKinds } from './humanize.js';
import { personalAcpl } from './level.js';
import { buildProfile } from './profile.js';
import { obviousIndex, personalObviousMiss, ratingsFromGames, strengthFor } from './strength.js';

/** Gives the page a moment to draw and answer clicks between chunks of heavy work. */
const breathe = () => new Promise(resolve => setTimeout(resolve, 0));

/** Analysis settings. The same defaults on every device, so every bot is built the same way. */
export const BUILD_DEFAULTS = Object.freeze({ depth: 12, quickDepth: 10, decidedDepth: 6, multipv: 4, iterations: 250 });

/**
 * What each kind of bot does. Fast: 50 games, every position, with the shortcuts, at a lower depth.
 * In-depth: 200 games, a sample of the train positions, deeper. Master: up to 2,000 games, the newest 200 in full at the greatest depth.
 * Fast's depths (7, then 9 near a threshold) build about 3× faster than 10/12 and imitate the player as
 * well, measured on held-out games of a casual and a top player; depth 6 starts to lose the strong player.
 * A tier's `settings` also set the depth the bot searches at when it plays.
 */
export const TIERS = Object.freeze({
  fast: { sample: null, adaptive: true, decided: true, settings: { quickDepth: 7, depth: 9, decidedDepth: 5 } },
  // In-depth: a deeper look than Fast (12, then 14 near a threshold), so its moves are judged as a strong engine sees them
  deep: { sample: { train: 1500, test: 600 }, adaptive: true, decided: true, settings: { quickDepth: 12, depth: 14 } },
  // Master: the newest 200 games in full and deepest (13, then 16); older games give openings (no engine) and a tactical check
  master: { sample: null, adaptive: true, decided: false, core: 200, settings: { quickDepth: 13, depth: 16 }, light: { depth: 9, multipv: 2, maxPly: 80 } },
});
/** Opening theory: a named opening position in the first moves needs no engine (the move still counts). */
export const BOOK_MAX_PLY = 30;
/** A game is decided once the best line is this far ahead for either side. */
export const DECIDED_CP = 600;

/** Marks decisions in known opening positions (`book`: a Set of FEN keys, as in /openings.json). */
export function markBook(decisions, book) {
  if (!book) return;
  for (const d of decisions) if (!d.forced && d.ply < BOOK_MAX_PLY && book.has(d.posKey)) d.book = true;
}

/**
 * In-depth bots analyse a sample: up to `limits.train` positions of the train games and `limits.test` of
 * the held-out test games (enough to measure the bot honestly), spread over phase × time control in
 * proportion and picked by a hash, so a rebuild picks the same ones. The others still count for history
 * and the profile; they just get no engine search.
 */
export function markSample(decisions, limits) {
  if (!limits) return;
  const rank = d => hashBytes(`${d.gameId}:${d.ply}`, 4).reduce((n, b) => n * 256 + b, 0);
  for (const split of ['train', 'test']) {
    const pool = decisions.filter(d => d.split === split && !d.forced && !d.book);
    const limit = limits[split];
    if (!limit || pool.length <= limit) continue;
    const groups = new Map();
    for (const d of pool) { const k = `${d.phase}|${d.timeClass}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(d); }
    for (const list of groups.values()) {
      const keep = Math.max(1, Math.round((limit * list.length) / pool.length));
      list.sort((x, y) => rank(x) - rank(y)).forEach((d, i) => { if (i >= keep) d.skipped = true; });
    }
  }
}

/**
 * A result worth a second, deeper look: the played move's drop in winning chances sits within 3 points
 * of a quality threshold (10 inaccuracy, 20 mistake, 30 blunder), where a deeper search could change it.
 */
export function borderline(candidates, uci) {
  const played = candidates.find(c => c.uci === uci);
  if (!played) return false;
  return [10, 20, 30].some(t => Math.abs(played.winDrop - t) <= 3);
}

const LOW_CLOCK_MS = 20000;
export const lowClock = d => d.clockMs != null && d.clockMs < (d.timeClass === 'bullet' ? 10000 : LOW_CLOCK_MS);

/**
 * Master bots: games beyond the newest `core` (and not held out for testing) are light. Their moves feed
 * the opening repertoire and habits with no engine; only a move that is itself a tactic (a motif or a
 * sacrifice, read from the position) gets one quick check, to know whether it worked.
 */
export function coreGames(games, plan) {
  if (!plan?.core) return null;
  const newest = games.map((g, i) => ({ g, i })).sort((a, b) => String(b.g.playedAt || '').localeCompare(String(a.g.playedAt || '')) || b.i - a.i);
  const core = new Set(newest.slice(0, plan.core).map(x => x.g.id));
  for (const g of games) if (g.split === 'test') core.add(g.id);
  return core;
}

/** The played move's facts (motifs, sacrifice), by making the move and taking it back. */
function playedFacts(d) {
  try {
    const chess = new Chess(d.fen);
    const move = chess.move({ from: d.uci.slice(0, 2), to: d.uci.slice(2, 4), promotion: d.uci[4] });
    chess.undo();
    return moveFacts(chess, move, d.previous, d.ply);
  } catch { return null; }
}

export function markLight(decisions, games, plan) {
  const core = coreGames(games, plan);
  if (!core) return;
  for (const d of decisions) {
    if (core.has(d.gameId)) continue;
    d.light = true;
    if (d.forced || d.book || d.ply >= plan.light.maxPly) { d.skipped = true; continue; }
    if (d.lightFacts === undefined) d.lightFacts = playedFacts(d);
    if (!d.lightFacts || !(d.lightFacts.motifs.length || d.lightFacts.sacrifice)) d.skipped = true;
  }
}

/**
 * The quick check of a light position: the two best moves and the played move at a low depth. Enough to
 * grade the move (loss, drop in winning chances); no history, extras or replies. Returns the candidates
 * in the same shape a full analysis has, the best line first.
 */
export async function lightCheck(engine, d, { depth, multipv }, store = null) {
  const lines = await cachedAnalyse(engine, d.fen, { multipv, depth }, store);
  if (!lines.length) return [];
  let played = lines.find(l => l.move === d.uci);
  if (!played) played = (await cachedAnalyse(engine, d.fen, { multipv: 1, depth, searchmoves: [d.uci] }, store))[0] || { move: d.uci, cp: lines[0].cp - 300, pv: [d.uci] };
  const best = lines[0];
  const list = best.move === d.uci ? [best] : [best, played];
  const chess = new Chess(d.fen);
  const sanOf = uci => chess.moves({ square: uci.slice(0, 2), verbose: true }).find(m => m.from + m.to + (m.promotion || '') === uci)?.san || uci;
  return qualify(list.map((l, i) => ({ uci: l.move, cp: l.cp, pv: (l.pv || [l.move]).slice(0, 4), rank: i + 1 }))).map(c => ({
    ...c, san: sanOf(c.uci),
    facts: c.uci === d.uci ? (d.lightFacts || { motifs: [] }) : { motifs: [] }, // missed tactics are counted in full games only
    sources: c.uci === d.uci ? ['played'] : ['engine_best'],
  }));
}

/** Quality class from the drop in winning chances (Lichess thresholds). */
export function quality(winDrop, loss) {
  if (winDrop >= 30) return 'blunder';
  if (winDrop >= 20) return 'mistake';
  if (winDrop >= 10) return 'inaccuracy';
  return loss <= 10 ? 'best' : 'good';
}

/** Tags for one analysed decision: motifs attempted, missed and allowed, and the mistake category. */
export function classify(d) {
  const played = d.candidates.find(c => c.uci === d.uci);
  const best = d.candidates.find(c => c.rank === 1) || played;
  const tags = [`q:${quality(played.winDrop, played.loss)}`];
  for (const m of played.facts.motifs) tags.push(`m:${m}`);
  if (played.facts.sacrifice) tags.push('m:sacrifice');
  const missing = played.winDrop >= 10;
  if (missing && best && best.uci !== played.uci) for (const m of best.facts.motifs) if (!played.facts.motifs.includes(m)) tags.push(`missed:${m}`);
  if (missing) for (const m of played.replyMotifs || []) tags.push(`allowed:${m}`);
  if (missing) {
    let kind = 'positional';
    if (lowClock(d)) kind = 'time';
    else if (played.facts.sacrifice) kind = 'risky_sac';
    else if ((played.replyMotifs || []).length || (best && best.uci !== played.uci && best.facts.motifs.length)) kind = 'tactical';
    else if (played.facts.capture || played.facts.check) kind = 'calculation';
    else if (d.context.myKingExposed || d.context.inCheck || (best && best.facts.retreat) || (played.replyCapture)) kind = 'defensive';
    tags.push(`mk:${kind}`);
    if (d.phase !== 'middlegame') tags.push(`mk:${d.phase}`);
  }
  return tags;
}

/** Pass 2: the position before every move the player made. */
export function extractDecisions(game, { facts = false } = {}) {
  const out = [];
  let replay;
  try { replay = replayGame(game.pgn); } catch { return out; }
  for (const m of replay) {
    if (m.color !== game.playerColor) continue;
    const chess = new Chess(m.before);
    const prev = m.ply > 0 ? replay[m.ply - 1] : null;
    const context = positionContext(chess, m.ply);
    out.push({
      gameId: game.id, ply: m.ply, fen: m.before, posKey: posKey(m.before), structKey: structKey(chess), materialKey: materialKey(chess),
      uci: m.uci, san: m.san, timeClass: game.timeClass, clockMs: m.clockMs, split: game.split,
      context, forced: context.legal === 1,
      previous: prev ? { to: prev.to, captured: prev.captured } : null,
    });
    if (facts) { try { out[out.length - 1].lightFacts = moveFacts(chess, m.move, out[out.length - 1].previous, m.ply); } catch { out[out.length - 1].lightFacts = null; } }
    out[out.length - 1].phase = out[out.length - 1].context.phase;
  }
  return out;
}

/** Feature rows for training/evaluation, with history from `index` (leave-one-game-out when asked). */
export function designRows(decisions, index, { leaveOut }) {
  const rows = [];
  for (const d of decisions) {
    if (d.forced || d.book || d.decided || d.light || !d.candidates?.length) continue;
    const found = index.lookup(d.posKey, `${d.structKey}#${d.materialKey}`, leaveOut ? d.gameId : null);
    const cands = d.candidates.map(c => ({ ...c, hist: index.featuresFor(found, c.uci, leaveOut ? d.gameId : null) }));
    const y = cands.findIndex(c => c.uci === d.uci);
    if (y < 0) continue;
    rows.push({ d, cands, y, xs: cands.map(c => features(c, d.context, { lowClock: lowClock(d) })), losses: cands.map(c => c.loss), blunders: cands.map(c => (c.winDrop >= 30 ? 1 : 0)) });
  }
  return rows;
}

/** Pass 7: how well the model predicts the player's moves in games it never saw. */
export function validate(weights, temperatureFor, rows, guard = null, strengthOf = null) {
  const obvious = { positions: 0, playerMissed: 0, botMiss: 0 };
  const out = { decisions: rows.length, top1: 0, top3: 0, engineTop1: 0, logLikelihood: 0, unusual: { count: 0, top1: 0, top3: 0 }, traps: { count: 0, top1: 0 }, byPhase: {}, actualLoss: 0, expectedLoss: 0, actualBlunders: 0, expectedBlunders: 0 };
  for (const r of rows) {
    const p = choiceProbs(weights, r.xs, r.cands, temperatureFor(r.d), guard?.[r.d.phase] ?? 40, strengthOf ? strengthOf(r.d) : null);
    const oi = obviousIndex(r.cands);
    if (oi >= 0) { obvious.positions++; obvious.playerMissed += oi !== r.y; obvious.botMiss += 1 - p[oi]; }
    const order = p.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
    const pos = order.indexOf(r.y);
    const hit1 = pos === 0, hit3 = pos < 3;
    out.top1 += hit1; out.top3 += hit3;
    const engineMove = c => (c.sources || []).includes('engine_best');
    out.engineTop1 += engineMove(r.cands[r.y]);
    out.logLikelihood += Math.log(Math.max(p[r.y], 1e-12));
    if (!(r.cands[r.y].sources || []).some(x => x.startsWith('engine'))) { out.unusual.count++; out.unusual.top1 += hit1; out.unusual.top3 += hit3; }
    if (r.cands[r.y].hist.trap) { out.traps.count++; out.traps.top1 += hit1; }
    const ph = (out.byPhase[r.d.phase] ||= { decisions: 0, top1: 0, engineTop1: 0 });
    ph.decisions++; ph.top1 += hit1; ph.engineTop1 += engineMove(r.cands[r.y]);
    out.actualLoss += r.losses[r.y];
    out.expectedLoss += p.reduce((s, pc, c) => s + pc * r.losses[c], 0);
    out.actualBlunders += r.blunders[r.y];
    out.expectedBlunders += p.reduce((s, pc, c) => s + pc * r.blunders[c], 0);
  }
  const n = rows.length || 1;
  const pct = x => Math.round((x / n) * 1000) / 10;
  const result = {
    decisions: rows.length,
    agreement: pct(out.top1), agreementTop3: pct(out.top3), engineAgreement: pct(out.engineTop1),
    logLikelihood: Math.round((out.logLikelihood / n) * 1000) / 1000,
    unusualMoves: { count: out.unusual.count, top1: out.unusual.count ? Math.round((out.unusual.top1 / out.unusual.count) * 1000) / 10 : null, top3: out.unusual.count ? Math.round((out.unusual.top3 / out.unusual.count) * 1000) / 10 : null },
    traps: { count: out.traps.count, top1: out.traps.count ? Math.round((out.traps.top1 / out.traps.count) * 1000) / 10 : null },
    byPhase: Object.fromEntries(Object.entries(out.byPhase).map(([k, v]) => [k, { decisions: v.decisions, agreement: Math.round((v.top1 / v.decisions) * 1000) / 10, engineAgreement: Math.round((v.engineTop1 / v.decisions) * 1000) / 10 }])),
    averageLoss: { player: Math.round(out.actualLoss / n), bot: Math.round(out.expectedLoss / n) },
    blunderRate: { player: pct(out.actualBlunders), bot: pct(out.expectedBlunders) },
    obvious: { positions: obvious.positions, playerMissRate: obvious.positions ? Math.round((obvious.playerMissed / obvious.positions) * 1000) / 10 : null, botMissRate: obvious.positions ? Math.round((obvious.botMiss / obvious.positions) * 1000) / 10 : null },
  };
  // The model must predict this player better than plain Stockfish does, on unseen games.
  result.passed = rows.length < 30 ? true : result.agreement >= result.engineAgreement;
  result.lowConfidence = rows.length < 30;
  return result;
}

/**
 * Passes 2–7 for games already fetched (each { id, pgn, playerColor, timeClass, split, ... }).
 * `onProgress(stage, percent)` reports progress; `signal` (AbortSignal) stops the build.
 * Returns what the server stores: { profile, model, validation, decisions, gameCount, decisionCount }.
 */
export async function runBuild({ games, engines, tier = 'deep', book = null, store = null, settings = {}, plan: planOverride = null, onProgress = () => {}, signal = null }) {
  const plan = planOverride || TIERS[tier] || TIERS.deep;
  const cfg = { ...BUILD_DEFAULTS, ...(plan.settings || {}), ...settings };
  const stopIfAsked = () => { if (signal?.aborted) throw new Error('The build was stopped.'); };

  // Pass 2: a few games at a time, so the page stays responsive while thousands of games are read
  await onProgress('positions', 6);
  const core = coreGames(games, plan);
  const decisions = [];
  for (let i = 0; i < games.length; i++) {
    decisions.push(...extractDecisions(games[i], { facts: Boolean(core && !core.has(games[i].id)) }));
    if (i % 10 === 9) { stopIfAsked(); await breathe(); if (i % 50 === 49) await onProgress('positions', 6 + 2 * (i / games.length)); }
  }
  if (!decisions.length) throw new Error('No moves could be read from these games.');
  const gameById = new Map(games.map(g => [g.id, g]));
  const trainIndex = new HistoryIndex(decisions.filter(d => d.split === 'train'));
  markBook(decisions, book);
  markSample(decisions, plan.sample);
  markLight(decisions, games, plan);

  // Pass 3 (+ the motif facts of pass 4, computed alongside). Whole games go to one engine each,
  // largest first, so the work spreads evenly and each engine keeps what it learned about the game.
  await onProgress('engine', 8);
  const needsEngine = d => !d.forced && !d.book && !d.skipped;
  const byGame = new Map();
  for (const d of decisions) { if (!byGame.has(d.gameId)) byGame.set(d.gameId, []); byGame.get(d.gameId).push(d); }
  const todoCount = decisions.filter(needsEngine).length;
  const queue = [...byGame.values()].sort((x, y) => y.filter(needsEngine).length - x.filter(needsEngine).length);
  let done = 0;
  const workers = Math.max(1, engines.size || 1);
  const session = fn => (engines.session ? engines.session(fn) : fn(engines));

  const analyseOne = async (engine, d, decided) => {
    const base = { fen: d.fen, ply: d.ply, previous: d.previous, engines: engine, history: trainIndex, excludeGame: d.split === 'train' ? d.gameId : null, include: [d.uci], store };
    let result;
    if (decided) {
      result = await evaluateCandidates({ ...base, depth: cfg.decidedDepth, multipv: 2, tacticalExtras: 0, randomExtras: 0, history: null });
    } else if (plan.adaptive) {
      result = await evaluateCandidates({ ...base, depth: cfg.quickDepth, multipv: cfg.multipv });
      if (borderline(result.candidates, d.uci)) result = await evaluateCandidates({ ...base, depth: cfg.depth, multipv: cfg.multipv });
    } else {
      result = await evaluateCandidates({ ...base, depth: cfg.depth, multipv: cfg.multipv });
    }
    return result;
  };

  await Promise.all(Array.from({ length: workers }, () => session(async engine => {
    for (let list = queue.shift(); list; list = queue.shift()) {
      let decided = false;
      for (const d of list) {
        if (!needsEngine(d)) continue;
        stopIfAsked();
        if (d.light) {
          d.candidates = await lightCheck(engine, d, plan.light, store);
          d.played = d.candidates.find(c => c.uci === d.uci);
          d.cpLoss = d.played?.loss ?? null;
          if (++done % 10 === 0 || done === todoCount) await onProgress('engine', 8 + 72 * (done / todoCount));
          continue;
        }
        const { candidates, chess, byUci } = await analyseOne(engine, d, decided);
        if (decided) d.decided = true;
        const played = candidates.find(c => c.uci === d.uci);
        if (played) {
          // what the opponent could do next: the first reply in the played move's principal variation
          const reply = played.pv?.[1];
          if (reply) {
            chess.move(byUci.get(d.uci));
            const replyMove = chess.moves({ verbose: true }).find(m => m.from + m.to + (m.promotion || '') === reply);
            if (replyMove) { const f = moveFacts(chess, replyMove, null, d.ply + 1); played.replyMotifs = f.motifs; played.replyCapture = f.capture && f.net > 0; }
            chess.undo();
          }
        }
        d.candidates = candidates.map(c => ({ uci: c.uci, san: c.san, cp: c.cp, rank: c.rank, loss: c.loss, winDrop: c.winDrop, pv: c.pv?.slice(0, 4), facts: c.facts, sources: c.sources, replyMotifs: c.replyMotifs, replyCapture: c.replyCapture }));
        d.played = d.candidates.find(c => c.uci === d.uci);
        d.cpLoss = d.played?.loss ?? null;
        // once either side is far ahead, the rest of the game says little about style
        const best = Math.max(...candidates.map(c => c.cp));
        if (plan.decided && Number.isFinite(best) && Math.abs(best) >= DECIDED_CP) decided = true;
        if (++done % 10 === 0 || done === todoCount) await onProgress('engine', 8 + 72 * (done / todoCount));
      }
    }
  })));
  stopIfAsked();

  // Pass 4
  await onProgress('classifying', 81);
  for (const d of decisions) if (d.played) d.tags = [...classify(d), ...(d.decided ? ['decided'] : [])];
  for (const d of decisions) if (d.book) d.tags = ['book'];
  // light positions without a search: the tactics the move attempted need no engine
  for (const d of decisions) {
    if (!d.light || d.played || d.forced || d.book) continue;
    const f = d.lightFacts;
    d.tags = f ? [...f.motifs.map(m => `m:${m}`), ...(f.sacrifice ? ['m:sacrifice'] : []), 'light'] : ['light'];
  }

  // Pass 5: behaviour index with losses (train games only, for honest validation)
  await onProgress('behaviour', 84);
  // every position the player reached counts for history; only analysed ones carry evaluations
  const analysed = decisions;
  const trainDecisions = analysed.filter(d => d.split === 'train'), testDecisions = analysed.filter(d => d.split === 'test');
  const index = new HistoryIndex(trainDecisions);

  // Pass 6: model
  await onProgress('model', 88);
  const trainRows = designRows(trainDecisions, index, { leaveOut: true });
  const fit = train(trainRows, { iterations: cfg.iterations });
  const guard = guardLimits(trainRows);
  const byClass = {};
  for (const r of trainRows) (byClass[r.d.timeClass] ||= []).push(r);
  // Strength: never below the player's rating; their own obvious-move miss rate when it is lower.
  const ratings = ratingsFromGames(games);
  const obviousMiss = { all: personalObviousMiss(trainRows) };
  // how often the player plays the best move, a good one, an inaccuracy, a mistake or a blunder (all their analysed games)
  const kinds = personalKinds(designRows(analysed, index, { leaveOut: false }).map(r => ({ phase: r.d.phase, severity: severityOf(r.cands[r.y]) })));
  // how many centipawns the player's moves give away on average (the level the bot plays at, see level.js)
  const lossRows = designRows(analysed, index, { leaveOut: false }).map(r => ({ phase: r.d.phase, timeClass: r.d.timeClass, loss: r.cands[r.y].loss }));
  const acpl = {};
  const acplAll = personalAcpl(lossRows);
  if (acplAll) acpl.all = acplAll;
  for (const cls of new Set(lossRows.map(r => r.timeClass))) { const own = personalAcpl(lossRows.filter(r => r.timeClass === cls)); if (own) acpl[cls] = own; }
  for (const [cls, rows] of Object.entries(byClass)) { const rate = personalObviousMiss(rows); if (rate !== null) obviousMiss[cls] = rate; }
  const strengthOf = d => strengthFor(ratings, d.timeClass, obviousMiss[d.timeClass] ?? obviousMiss.all);
  const temperatures = { all: calibrateTemperature(fit.weights, trainRows, guard, strengthOf) };
  for (const [cls, rows] of Object.entries(byClass)) if (rows.length >= 150) temperatures[cls] = calibrateTemperature(fit.weights, rows, guard, strengthOf);
  const temperatureFor = d => temperatures[d.timeClass] || temperatures.all;

  // Pass 7
  await onProgress('validating', 93);
  const testRows = designRows(testDecisions, index, { leaveOut: false });
  const validation = validate(fit.weights, temperatureFor, testRows, guard, strengthOf);
  validation.trainDecisions = trainRows.length;

  const profile = buildProfile({ games, decisions: analysed, gameById });
  const model = { weights: weightsByName(fit.weights), temperatures, guard, strength: { ratings, obviousMiss, ...(Object.keys(acpl).length ? { acpl } : {}), ...(kinds ? { kinds } : {}) }, depth: cfg.depth, multipv: cfg.multipv, analysis: plan.adaptive ? `adaptive-${cfg.quickDepth}/${cfg.depth}` : `full-${cfg.depth}`, tier, trainLogLoss: fit.logLoss, timeClasses: Object.keys(byClass).sort((a, b) => byClass[b].length - byClass[a].length), version: 3 };

  // What live play needs from each decision (the server stores these; full candidate lists stay here)
  const rows = analysed.map(d => {
    const best = d.candidates?.find(c => c.rank === 1);
    return {
      gameId: d.gameId, ply: d.ply, fen: d.fen, posKey: d.posKey, structKey: d.structKey, materialKey: d.materialKey,
      uci: d.uci, san: d.san, phase: d.phase, timeClass: d.timeClass, clockMs: d.clockMs ?? null, split: d.split,
      context: d.context, playedEval: d.played?.cp ?? null, bestEval: best?.cp ?? null, cpLoss: d.cpLoss ?? null,
      tags: d.tags || (d.forced ? ['forced'] : []),
    };
  });
  await onProgress('saving', 97);
  return { profile, model, validation, decisions: rows, gameCount: games.length, decisionCount: rows.length };
}
