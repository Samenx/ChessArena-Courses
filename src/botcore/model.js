/*
 * The personalized move model: P(move | position, player) ∝ exp(w · f(move, position) / τ).
 *
 * Every candidate, whether Stockfish suggested it or it came from the player's history, gets the
 * same feature vector: engine quality, historical frequency (exact and similar positions, traps),
 * move style, tactical motifs, and style-by-context interactions. The weights are learned per
 * player by conditional logistic regression on their own decisions, shrunk towards a neutral
 * prior so thin evidence does not dominate. τ (temperature) is calibrated on held-out games so the
 * bot's mistake rate matches the player's.
 */

import { obviousIndex } from './strength.js';

export const FEATURES = [
  'loss', 'loss_open', 'loss_end', 'loss_low_clock', 'win_drop', 'drop_small', 'drop_medium', 'blunder', 'engine_best', 'engine_top3', 'engine_best_open', 'engine_best_end',
  'hist_exact', 'hist_exact_share', 'hist_similar', 'hist_similar_share', 'hist_trap',
  'capture', 'capture_gain', 'capture_loss', 'recapture', 'check', 'sacrifice', 'toward', 'retreat', 'pawn', 'king', 'queen_early', 'castle', 'development', 'trade', 'promotion',
  'fork', 'pin', 'discovered', 'greek_gift', 'f7_strike', 'back_rank', 'exchange_sac', 'pawn_break', 'pawn_storm', 'zwischenzug',
  'sac_attacking', 'check_attacking', 'capture_ahead', 'trade_ahead', 'trade_behind', 'king_endgame', 'pawn_endgame',
  'toward_exposed', 'retreat_exposed',
];

/** Neutral starting point: prefer good moves and the player's known moves, nothing else. */
export const PRIOR = Object.fromEntries(FEATURES.map(f => [f, 0]));
Object.assign(PRIOR, {
  loss: -1.0, win_drop: -0.3, blunder: -1.0, engine_best: 0.6, engine_top3: 0.3,
  hist_exact: 1.0, hist_exact_share: 1.5, hist_similar: 0.3, hist_similar_share: 0.5, hist_trap: 0.5,
  castle: 0.3, development: 0.2,
});

export const CP_CAP = 1500;
const clampCp = cp => Math.max(-CP_CAP, Math.min(CP_CAP, cp));
/** Lichess win-percentage curve. */
export const winPct = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clampCp(cp))) - 1);

/**
 * Turn engine scores for a set of candidates into quality numbers. `cp` is the evaluation for the
 * mover after playing the candidate. Rank is the Stockfish MultiPV rank, or null when the move was
 * only evaluated because the player's history suggested it.
 */
export function qualify(candidates) {
  const best = Math.max(...candidates.map(c => c.cp));
  return candidates.map(c => {
    const q = { ...c, loss: Math.max(0, Math.min(1000, clampCp(best) - clampCp(c.cp))), winDrop: Math.max(0, winPct(best) - winPct(c.cp)) };
    q.severity = severityOf(q);
    return q;
  });
}

/**
 * How bad a move is for a person, in win-chance points as if the position were level. Win chance
 * alone says that leaving a piece hanging costs nothing when one side is already far ahead (99% →
 * 98%); a player still recaptures. Near equality the two agree: 100 centipawns ≈ 9 points.
 */
export const SEVERITY_CP = 11;
export const severityOf = c => c.severity ?? Math.max(c.winDrop ?? 0, (c.loss ?? 0) / SEVERITY_CP);

const has = (facts, ...names) => names.some(n => facts.motifs?.includes(n));

/** Feature vector for one candidate in one position. */
export function features(c, ctx, { lowClock = false } = {}) {
  const f = c.facts || { motifs: [] };
  const h = c.hist || {};
  const loss = c.loss / 100;
  const v = {
    loss,
    loss_open: ctx.phase === 'opening' ? loss : 0,
    loss_end: ctx.phase === 'endgame' ? loss : 0,
    loss_low_clock: lowClock ? loss : 0,
    win_drop: c.winDrop / 10,
    drop_small: c.winDrop >= 5 && c.winDrop < 12 ? 1 : 0,
    drop_medium: c.winDrop >= 12 && c.winDrop < 25 ? 1 : 0,
    blunder: c.winDrop >= 25 ? 1 : 0,
    engine_best: c.rank === 1 ? 1 : 0,
    engine_top3: c.rank && c.rank <= 3 ? 1 : 0,
    engine_best_open: c.rank === 1 && ctx.phase === 'opening' ? 1 : 0,
    engine_best_end: c.rank === 1 && ctx.phase === 'endgame' ? 1 : 0,
    hist_exact: Math.log1p(h.exact || 0),
    hist_exact_share: h.exactShare || 0,
    hist_similar: Math.log1p(h.similar || 0),
    hist_similar_share: h.similarShare || 0,
    hist_trap: h.trap ? 1 : 0,
    capture: +f.capture, capture_gain: f.capture && f.net > 0 ? 1 : 0, capture_loss: f.capture && f.net < 0 ? 1 : 0, recapture: +Boolean(f.recapture), check: +f.check, sacrifice: +f.sacrifice, toward: +f.toward, retreat: +f.retreat,
    pawn: +f.pawn, king: +f.king, queen_early: f.queen && ctx.phase === 'opening' ? 1 : 0, castle: +f.castle,
    development: +f.development, trade: +f.trade, promotion: +f.promotion,
    fork: +has(f, 'fork', 'knight_fork'), pin: +has(f, 'pin'), discovered: +has(f, 'discovered_attack', 'discovered_check'),
    greek_gift: +has(f, 'greek_gift'), f7_strike: +has(f, 'f7_strike'), back_rank: +has(f, 'back_rank'),
    exchange_sac: +has(f, 'exchange_sac'), pawn_break: +has(f, 'pawn_break'), pawn_storm: +has(f, 'pawn_storm'), zwischenzug: +has(f, 'zwischenzug'),
    sac_attacking: f.sacrifice && ctx.attacking ? 1 : 0,
    check_attacking: f.check && ctx.attacking ? 1 : 0,
    capture_ahead: f.capture && ctx.materialState === 'ahead' ? 1 : 0,
    trade_ahead: f.trade && ctx.materialState === 'ahead' ? 1 : 0,
    trade_behind: f.trade && ctx.materialState === 'behind' ? 1 : 0,
    king_endgame: f.king && ctx.phase === 'endgame' ? 1 : 0,
    pawn_endgame: f.pawn && ctx.phase === 'endgame' ? 1 : 0,
    toward_exposed: f.toward && ctx.theirKingExposed ? 1 : 0,
    retreat_exposed: f.retreat && ctx.myKingExposed ? 1 : 0,
  };
  return FEATURES.map(name => Number(v[name]) || 0);
}

const dot = (w, x) => { let s = 0; for (let i = 0; i < x.length; i++) s += w[i] * x[i]; return s; };

function softmax(scores) {
  const max = Math.max(...scores);
  const e = scores.map(s => Math.exp(s - max));
  const z = e.reduce((a, b) => a + b, 0);
  return e.map(x => x / z);
}

const QUALITY = new Set(['loss', 'loss_open', 'loss_end', 'loss_low_clock', 'win_drop', 'drop_small', 'drop_medium', 'blunder', 'engine_best', 'engine_top3', 'engine_best_open', 'engine_best_end']);

/**
 * How much each candidate fits the player's own taste, between 0.2 and 1: the learned weights without the
 * ones that measure move quality (strength is set separately, in level.js), so the player's liking for
 * checks, captures, their own lines and so on shapes the choice without making the bot stronger or weaker.
 */
export function styleFactors(weights, xs) {
  const z = xs.map(x => { let s = 0; for (let i = 0; i < x.length; i++) if (!QUALITY.has(FEATURES[i])) s += weights[i] * x[i]; return s; });
  const top = Math.max(...z);
  return z.map(v => Math.exp(Math.max(-1.6, Math.min(0, v - top))));
}

/** Probabilities over a decision's candidates. */
export function probabilities(weights, xs, temperature = 1) {
  return softmax(xs.map(x => dot(weights, x) / temperature));
}

/**
 * Fit weights on decisions [{ xs: number[][], y: index of the played move }] with Adam.
 * `strength` is the pull towards the prior, so a player with few games stays close to it.
 */
export function train(decisions, { iterations = 250, rate = 0.05, strength = 4 } = {}) {
  const prior = FEATURES.map(f => PRIOR[f]);
  const w = [...prior];
  const n = decisions.length;
  if (!n) return { weights: w, iterations: 0, logLoss: null };
  const m = new Array(w.length).fill(0), v = new Array(w.length).fill(0);
  const b1 = 0.9, b2 = 0.999, eps = 1e-8;
  let logLoss = 0;
  for (let t = 1; t <= iterations; t++) {
    const g = new Array(w.length).fill(0);
    logLoss = 0;
    for (const d of decisions) {
      const p = probabilities(w, d.xs);
      logLoss -= Math.log(Math.max(p[d.y], 1e-12));
      for (let c = 0; c < d.xs.length; c++) {
        const coef = p[c] - (c === d.y ? 1 : 0);
        if (!coef) continue;
        const x = d.xs[c];
        for (let i = 0; i < x.length; i++) g[i] += coef * x[i];
      }
    }
    for (let i = 0; i < w.length; i++) {
      const grad = g[i] / n + (strength / n) * (w[i] - prior[i]);
      m[i] = b1 * m[i] + (1 - b1) * grad;
      v[i] = b2 * v[i] + (1 - b2) * grad * grad;
      w[i] -= rate * (m[i] / (1 - b1 ** t)) / (Math.sqrt(v[i] / (1 - b2 ** t)) + eps);
    }
  }
  return { weights: w, iterations, logLoss: logLoss / n };
}

export const MATE_LOSS = -99000;
export const MIN_CHOICE = 0.03;

/**
 * The 95th percentile of how much winning chance the player gives away with a move, per game
 * stage. The bot never goes beyond that unless the player repeated the move in that position.
 */
export function guardLimits(rows) {
  const out = {};
  for (const phase of ['opening', 'middlegame', 'endgame']) {
    const drops = rows.filter(r => r.d.phase === phase).map(r => r.cands[r.y].winDrop).sort((a, b) => a - b);
    const p95 = drops.length >= 20 ? drops[Math.floor(drops.length * 0.95)] : 25;
    out[phase] = Math.round(Math.max(8, Math.min(40, p95)) * 10) / 10;
  }
  return out;
}

/**
 * What the bot would actually do: model probabilities, minus moves past the player's own mistake
 * limit (or into a forced mate) unless repeated here, minus choices under 3%. Used for play,
 * calibration and validation alike, so the measured behaviour is the played behaviour.
 *
 * `strength` ({ maxDrop, obviousMiss }, from strength.js) holds the bot to its rating: the mistake
 * limit is never looser than the rating allows, and an obvious move (free material, mate in one,
 * the only saving move) is played except for the rating's small miss chance.
 */
export function choiceProbs(weights, xs, cands, temperature = 1, limit = 40, strength = null) {
  const cap = strength ? Math.min(limit, strength.maxDrop) : limit;
  const allowed = cands.map(c => !((c.cp <= MATE_LOSS || severityOf(c) > cap) && !((c.hist?.exact || 0) >= 2)));
  if (!allowed.some(Boolean)) allowed[cands.reduce((bi, c, i) => (c.cp > cands[bi].cp ? i : bi), 0)] = true;
  const raw = probabilities(weights, xs, temperature).map((p, i) => (allowed[i] ? p : 0));
  let z = raw.reduce((a, b) => a + b, 0);
  let p = raw.map(x => x / z);
  const top = p.indexOf(Math.max(...p));
  p = p.map((x, i) => (x >= MIN_CHOICE || i === top ? x : 0));
  z = p.reduce((a, b) => a + b, 0);
  p = p.map(x => x / z);
  if (!strength) return p;
  const obvious = obviousIndex(cands);
  if (obvious < 0 || p[obvious] >= 1 - strength.obviousMiss) return p;
  // The rest share the small miss chance in their own proportions (all within the mistake limit).
  const rest = 1 - p[obvious];
  const keep = 1 - strength.obviousMiss;
  return p.map((x, i) => (i === obvious ? keep : rest > 0 ? (x / rest) * (1 - keep) : 0));
}

const limitFor = (guard, d) => guard?.[d.phase] ?? 40;
const strengthOf = (strength, d) => (typeof strength === 'function' ? strength(d) : strength);

/** Expected centipawn loss of the bot over decisions at a temperature. */
export function expectedLoss(weights, decisions, temperature, guard = null, strength = null) {
  let total = 0;
  for (const d of decisions) {
    const p = d.cands ? choiceProbs(weights, d.xs, d.cands, temperature, limitFor(guard, d.d), strengthOf(strength, d.d)) : probabilities(weights, d.xs, temperature);
    total += p.reduce((s, pc, c) => s + pc * d.losses[c], 0);
  }
  return decisions.length ? total / decisions.length : 0;
}

/** Average log-likelihood of the played moves under the bot's actual choice rule. */
export function choiceLikelihood(weights, decisions, temperature, guard = null, strength = null) {
  let total = 0;
  for (const d of decisions) {
    const p = choiceProbs(weights, d.xs, d.cands, temperature, limitFor(guard, d.d), strengthOf(strength, d.d));
    total += Math.log(Math.max(p[d.y], 1e-4));
  }
  return decisions.length ? total / decisions.length : 0;
}

/**
 * Choose τ (temperature) as the value under which the player's real moves are most likely, with
 * the guard and the 3% floor applied. This keeps the bot's spread of choices close to the player's
 * instead of forcing an average loss, which would make it pick mediocre moves at random.
 */
export function calibrateTemperature(weights, decisions, guard = null, strength = null) {
  if (decisions.length < 20) return 1;
  let best = 1, bestLl = -Infinity;
  for (let t = 0.5; t <= 2.0001; t += 0.1) {
    const ll = choiceLikelihood(weights, decisions, t, guard, strength);
    if (ll > bestLl) { bestLl = ll; best = t; }
  }
  return Math.round(best * 100) / 100;
}

/** Sample an index from probabilities. `random` returns a number in [0, 1). */
export function sample(probs, random = Math.random) {
  let r = random();
  for (let i = 0; i < probs.length; i++) { r -= probs[i]; if (r <= 0) return i; }
  return probs.length - 1;
}

export const weightsByName = weights => Object.fromEntries(FEATURES.map((f, i) => [f, Math.round(weights[i] * 1000) / 1000]));
export const weightsFromNames = named => FEATURES.map(f => Number(named?.[f] ?? PRIOR[f]));
