/*
 * Building a bot from a player's games, passes 2–7 of the pipeline. Runs on the player's own device
 * (the browser, with Stockfish in Web Workers) and in Node for tests; the server only fetches the games
 * (pass 1) and stores what this returns.
 *  2 positions  replay every game; the position before each of the player's moves
 *  3 engine     evaluate Stockfish candidates plus the played, historical and tactical moves
 *  4 classify   motifs attempted / missed / allowed, mistake categories
 *  5 behaviour  history index with per-game counts and repeated dubious favourites (traps)
 *  6 model      train the move model on the train games, calibrate temperature, build the profile
 *  7 validate   measure agreement and mistake rates on held-out games the model never saw
 */
import { Chess } from 'chess.js';
import { materialKey, moveFacts, positionContext, posKey, structKey } from './chessFeatures.js';
import { replayGame } from './pgn.js';
import { evaluateCandidates } from './candidates.js';
import { HistoryIndex } from './history.js';
import { calibrateTemperature, choiceProbs, features, guardLimits, train, weightsByName } from './model.js';
import { buildProfile } from './profile.js';
import { obviousIndex, personalObviousMiss, ratingsFromGames, strengthFor } from './strength.js';

/** Analysis settings. The same defaults on every device, so every bot is built the same way. */
export const BUILD_DEFAULTS = Object.freeze({ depth: 12, multipv: 4, iterations: 250 });

const LOW_CLOCK_MS = 20000;
export const lowClock = d => d.clockMs != null && d.clockMs < (d.timeClass === 'bullet' ? 10000 : LOW_CLOCK_MS);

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
export function extractDecisions(game) {
  const out = [];
  let replay;
  try { replay = replayGame(game.pgn); } catch { return out; }
  for (const m of replay) {
    if (m.color !== game.playerColor) continue;
    const chess = new Chess(m.before);
    const prev = m.ply > 0 ? replay[m.ply - 1] : null;
    const prevMove = prev ? new Chess(prev.before).move(prev.san) : null;
    out.push({
      gameId: game.id, ply: m.ply, fen: m.before, posKey: posKey(m.before), structKey: structKey(chess), materialKey: materialKey(chess),
      uci: m.uci, san: m.san, timeClass: game.timeClass, clockMs: m.clockMs, split: game.split,
      context: positionContext(chess, m.ply), forced: chess.moves().length === 1,
      previous: prevMove ? { to: prevMove.to, captured: prevMove.captured || null } : null,
    });
    out[out.length - 1].phase = out[out.length - 1].context.phase;
  }
  return out;
}

/** Feature rows for training/evaluation, with history from `index` (leave-one-game-out when asked). */
export function designRows(decisions, index, { leaveOut }) {
  const rows = [];
  for (const d of decisions) {
    if (d.forced || !d.candidates?.length) continue;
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
export async function runBuild({ games, engines, settings = {}, onProgress = () => {}, signal = null }) {
  const cfg = { ...BUILD_DEFAULTS, ...settings };
  const stopIfAsked = () => { if (signal?.aborted) throw new Error('The build was stopped.'); };

  // Pass 2
  await onProgress('positions', 6);
  const decisions = games.flatMap(extractDecisions);
  if (!decisions.length) throw new Error('No moves could be read from these games.');
  const gameById = new Map(games.map(g => [g.id, g]));
  const trainIndex = new HistoryIndex(decisions.filter(d => d.split === 'train'));

  // Pass 3 (+ the motif facts of pass 4, computed alongside), spread over every engine
  await onProgress('engine', 8);
  const todo = decisions.filter(d => !d.forced);
  let done = 0;
  const workers = Math.max(1, engines.size || 1);
  const queue = [...todo];
  await Promise.all(Array.from({ length: workers }, async () => {
    for (let d = queue.shift(); d; d = queue.shift()) {
      stopIfAsked();
      const { candidates, chess, byUci } = await evaluateCandidates({
        fen: d.fen, ply: d.ply, previous: d.previous, engines, history: trainIndex,
        excludeGame: d.split === 'train' ? d.gameId : null, include: [d.uci], depth: cfg.depth, multipv: cfg.multipv,
      });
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
      if (++done % 10 === 0 || done === todo.length) await onProgress('engine', 8 + 72 * (done / todo.length));
    }
  }));
  stopIfAsked();

  // Pass 4
  await onProgress('classifying', 81);
  for (const d of todo) if (d.played) d.tags = classify(d);

  // Pass 5: behaviour index with losses (train games only, for honest validation)
  await onProgress('behaviour', 84);
  const analysed = decisions.filter(d => d.forced || d.played);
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
  const model = { weights: weightsByName(fit.weights), temperatures, guard, strength: { ratings, obviousMiss }, depth: cfg.depth, multipv: cfg.multipv, trainLogLoss: fit.logLoss, timeClasses: Object.keys(byClass).sort((a, b) => byClass[b].length - byClass[a].length), version: 3 };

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
