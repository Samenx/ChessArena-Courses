/*
 * The bot build pipeline (one job per bot version):
 *  1 ingest     fetch and normalize the latest games, chronological train/test split
 *  2 positions  replay every game; store the position before each of the player's moves
 *  3 engine     evaluate Stockfish candidates plus the played, historical and tactical moves
 *  4 classify   motifs attempted / missed / allowed, mistake categories
 *  5 behaviour  history index with per-game counts and repeated dubious favourites (traps)
 *  6 model      train the move model on the train games, calibrate temperature, build the profile
 *  7 validate   measure agreement and mistake rates on held-out games the model never saw
 */
import { Chess } from 'chess.js';
import { materialKey, moveFacts, positionContext, posKey, structKey } from './chessFeatures.js';
import { fetchGames } from './importers.js';
import { replayGame } from './pgn.js';
import { evaluateCandidates } from './candidates.js';
import { HistoryIndex } from './history.js';
import { calibrateTemperature, choiceProbs, features, guardLimits, train, weightsByName } from './model.js';
import { buildProfile } from './profile.js';
import { obviousIndex, personalObviousMiss, ratingsFromGames, strengthFor } from './strength.js';

export const settings = () => ({
  maxGames: Math.min(200, Number(process.env.BOT_MAX_GAMES || 200)),
  minGames: Number(process.env.BOT_MIN_GAMES || 20),
  depth: Number(process.env.BOT_ANALYSIS_DEPTH || 12),
  multipv: Number(process.env.BOT_MULTIPV || 4),
  testShare: 0.2,
});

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

async function setStage(db, versionId, stage, progress) {
  await db.query('UPDATE bot_versions SET stage=$2,progress=$3 WHERE id=$1', [versionId, stage, Math.round(progress)]);
}

async function insertGames(db, versionId, games) {
  const rows = [];
  for (const g of games) {
    const { rows: [row] } = await db.query(
      `INSERT INTO bot_source_games(version_id,platform,external_id,played_at,time_class,player_color,player_rating,opponent_rating,result,split,pgn)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(version_id,external_id) DO NOTHING RETURNING id`,
      [versionId, g.platform, g.externalId, g.playedAt, g.timeClass, g.playerColor, g.playerRating, g.opponentRating, g.result, g.split, g.pgn]);
    if (row) rows.push({ ...g, id: row.id });
  }
  return rows;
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

/** Run the whole pipeline for one bot version. */
export async function buildVersion(db, engines, versionId, { log = () => {}, heartbeat = async () => {} } = {}) {
  const cfg = settings();
  const { rows: [version] } = await db.query('SELECT v.*,b.source_platform,b.source_username FROM bot_versions v JOIN bots b ON b.id=v.bot_id WHERE v.id=$1', [versionId]);
  if (!version) throw new Error('Bot version not found.');
  await db.query("UPDATE bot_versions SET status='analysing',error=NULL WHERE id=$1", [versionId]);
  // a retried job starts clean
  await db.query('DELETE FROM bot_source_games WHERE version_id=$1', [versionId]);

  // Pass 1
  await setStage(db, versionId, 'fetching', 2);
  const platform = version.source === 'upload' ? 'pgn' : version.source_platform;
  const { games, skipped } = await fetchGames(platform, version.source_username, { limit: cfg.maxGames, pgn: version.upload_pgn });
  if (games.length < cfg.minGames) throw new Error(`Only ${games.length} standard games were found for this player. At least ${cfg.minGames} are needed.`);
  games.sort((a, b) => String(a.playedAt || '').localeCompare(String(b.playedAt || '')));
  const testCount = Math.max(1, Math.round(games.length * cfg.testShare));
  games.forEach((g, i) => { g.split = i >= games.length - testCount ? 'test' : 'train'; });
  const stored = await insertGames(db, versionId, games);
  log(`${stored.length} games stored`);

  // Pass 2
  await setStage(db, versionId, 'positions', 6);
  const decisions = stored.flatMap(extractDecisions);
  if (!decisions.length) throw new Error('No moves could be read from these games.');
  const gameById = new Map(stored.map(g => [g.id, g]));
  const trainIndex = new HistoryIndex(decisions.filter(d => d.split === 'train'));

  // Pass 3 (+ the motif facts of pass 4, computed alongside)
  await setStage(db, versionId, 'engine', 8);
  const todo = decisions.filter(d => !d.forced);
  let done = 0;
  const workers = Math.max(1, engines.size || 1);
  const queue = [...todo];
  await Promise.all(Array.from({ length: workers }, async () => {
    for (let d = queue.shift(); d; d = queue.shift()) {
      const { candidates, chess, byUci } = await evaluateCandidates({
        fen: d.fen, ply: d.ply, previous: d.previous, engines, db, history: trainIndex,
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
      if (++done % 25 === 0) { await setStage(db, versionId, 'engine', 8 + 72 * (done / todo.length)); await heartbeat(); }
    }
  }));
  log(`${done} positions analysed`);

  // Pass 4
  await setStage(db, versionId, 'classifying', 81);
  for (const d of todo) if (d.played) d.tags = classify(d);

  // Pass 5: behaviour index with losses (train games only, for honest validation)
  await setStage(db, versionId, 'behaviour', 84);
  const analysed = decisions.filter(d => d.forced || d.played);
  const trainDecisions = analysed.filter(d => d.split === 'train'), testDecisions = analysed.filter(d => d.split === 'test');
  const index = new HistoryIndex(trainDecisions);

  // Pass 6: model
  await setStage(db, versionId, 'model', 88);
  const trainRows = designRows(trainDecisions, index, { leaveOut: true });
  const fit = train(trainRows, { iterations: Number(process.env.BOT_TRAIN_ITERATIONS || 250) });
  const guard = guardLimits(trainRows);
  const byClass = {};
  for (const r of trainRows) (byClass[r.d.timeClass] ||= []).push(r);
  // Strength: never below the player's rating; their own obvious-move miss rate when it is lower.
  const ratings = ratingsFromGames(stored);
  const obviousMiss = { all: personalObviousMiss(trainRows) };
  for (const [cls, rows] of Object.entries(byClass)) { const rate = personalObviousMiss(rows); if (rate !== null) obviousMiss[cls] = rate; }
  const strengthOf = d => strengthFor(ratings, d.timeClass, obviousMiss[d.timeClass] ?? obviousMiss.all);
  const temperatures = { all: calibrateTemperature(fit.weights, trainRows, guard, strengthOf) };
  for (const [cls, rows] of Object.entries(byClass)) if (rows.length >= 150) temperatures[cls] = calibrateTemperature(fit.weights, rows, guard, strengthOf);
  const temperatureFor = d => temperatures[d.timeClass] || temperatures.all;

  // Pass 7
  await setStage(db, versionId, 'validating', 93);
  const testRows = designRows(testDecisions, index, { leaveOut: false });
  const validation = validate(fit.weights, temperatureFor, testRows, guard, strengthOf);
  validation.trainDecisions = trainRows.length;
  validation.skipped = skipped;

  const profile = buildProfile({ games: stored, decisions: analysed, gameById });
  const model = { weights: weightsByName(fit.weights), temperatures, guard, strength: { ratings, obviousMiss }, depth: cfg.depth, multipv: cfg.multipv, trainLogLoss: fit.logLoss, timeClasses: Object.keys(byClass).sort((a, b) => byClass[b].length - byClass[a].length), version: 3 };

  // Store decisions for live play (exact and similar position lookup)
  await setStage(db, versionId, 'saving', 97);
  for (let i = 0; i < analysed.length; i += 300) {
    const chunk = analysed.slice(i, i + 300);
    const cols = ['version_id', 'game_id', 'ply', 'fen', 'pos_key', 'struct_key', 'material_key', 'move_uci', 'move_san', 'phase', 'time_class', 'clock_ms', 'split', 'context', 'candidates', 'played_eval', 'best_eval', 'cp_loss', 'tags'];
    const values = [], params = [];
    for (const d of chunk) {
      const best = d.candidates?.find(c => c.rank === 1);
      const row = [versionId, d.gameId, d.ply, d.fen, d.posKey, d.structKey, d.materialKey, d.uci, d.san, d.phase, d.timeClass, d.clockMs, d.split, JSON.stringify(d.context), d.candidates ? JSON.stringify(d.candidates) : null, d.played?.cp ?? null, best?.cp ?? null, d.cpLoss, d.tags || (d.forced ? ['forced'] : [])];
      values.push(`(${row.map((_, j) => `$${params.length + j + 1}`).join(',')})`);
      params.push(...row);
    }
    await db.query(`INSERT INTO bot_decisions(${cols.join(',')}) VALUES ${values.join(',')}`, params);
  }

  return { profile, model, validation, gameCount: stored.length, decisionCount: analysed.length };
}
