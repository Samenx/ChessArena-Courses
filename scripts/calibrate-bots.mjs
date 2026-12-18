/*
 * Finds SCALE (src/botcore/level.js): for each rating, the scale T for which a bot's average loss per move
 * (ACPL) equals the table's, with the cap on how much one move may give away.
 *
 *   node scripts/calibrate-bots.mjs data.jsonl [...] [--low low.jsonl ...] [--play played.jsonl ...]
 *
 *   data.jsonl   self-play positions (scripts/collect-bot-positions.mjs), used for ratings above 1200
 *   --low        the same with more lines at a lower depth (what the weaker levels compare), for 1200 and below
 *   --play       positions the bots reached in their own games (DUMP=played.jsonl node scripts/bot-match.mjs);
 *                when a rating has enough of them they are used instead. Repeat play + calibrate until the
 *                ACPL that bot-match.mjs measures is the table's (two or three rounds).
 */
import fs from 'node:fs';
import { ACPL_TABLE, levelProbs, targetAcpl } from '../src/botcore/level.js';
import { obviousSet, ratingLimits } from '../src/botcore/strength.js';

const all = process.argv.slice(2), playAt = all.indexOf('--play');
const args = playAt < 0 ? all : all.slice(0, playAt), playFiles = playAt < 0 ? [] : all.slice(playAt + 1);
const cut = args.indexOf('--low');
const files = cut < 0 ? args : args.slice(0, cut), lowFiles = cut < 0 ? [] : args.slice(cut + 1);
// positions the bots themselves reached when playing (scripts/bot-match.mjs with DUMP=...), per rating: the
// calibration is repeated on them until the bot's measured loss in its own games is the table's
const played = playFiles.flatMap(f => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)));
if (!files.length) { console.error('usage: calibrate-bots.mjs data.jsonl ...'); process.exit(2); }
const load = list => list.flatMap(f => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))).filter(p => p.ply >= 12 && p.rows.length > 1);
const highData = load(files), lowData = lowFiles.length ? load(lowFiles) : highData;
let positions = highData;
console.log(`${highData.length} positions (rating 1600 and up), ${lowData.length} (below)`);

/** What a bot of this setting gives away on average, and how often it gives away 200 cp or more. */
function measure({ k, T, cap, rating }) {
  let loss = 0, blunders = 0;
  const miss = ratingLimits(rating).obviousMiss;
  for (const p of positions) {
    p.obvious ??= obviousSet(p.rows.map(r => ({ cp: r.cp, san: r.san })));
    const pr = levelProbs(p.rows.map(r => ({ sev: r.sev, natural: r.nat, mated: r.mate })), { obvious: p.obvious, miss, override: { k, T, cap } });
    p.rows.forEach((r, i) => { loss += pr[i] * Math.min(500, r.loss); if (r.loss >= 200) blunders += pr[i]; });
  }
  return { acpl: loss / positions.length, blunder: blunders / positions.length };
}

function solveT(target, k, cap, rating) {
  let lo = 0.5, hi = 4000;
  for (let i = 0; i < 40; i++) { const mid = Math.sqrt(lo * hi); if (measure({ k, T: mid, cap, rating }).acpl < target) lo = mid; else hi = mid; }
  return Math.sqrt(lo * hi);
}

// The most a move may give away (win-chance points: 11 points is about a pawn, 27 about a piece, 45 a queen).
// A 1200 player may drop a piece, a 2000 player an exchange at most; nobody plays a move that loses more.
const CAP = { 400: 50, 800: 45, 1200: 40, 1600: 32, 2000: 26, 2400: 18, 2800: 10 };
const K = 4;
const scale = [];
for (const [rating] of ACPL_TABLE) {
  const own = played.filter(p => p.rating === rating && p.rows.length > 1);
  positions = own.length >= 80 ? own : rating <= 1200 ? lowData : highData;
  console.log(`  (${positions === own ? 'its own games' : 'self-play data'}: ${positions.length} positions)`);
  const target = targetAcpl(rating), cap = CAP[rating];
  const T = solveT(target, K, cap, rating), m = measure({ k: K, T, cap, rating });
  const pts = [0.6, 1, 1.7].map(f => [Math.log(target * f), Math.log(solveT(target * f, K, cap, rating))]);
  const b = (pts[2][1] - pts[0][1]) / (pts[2][0] - pts[0][0]);
  const a = pts[1][1] - b * pts[1][0];
  scale.push([rating, K, cap, Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000]);
  console.log(`rating ${rating}: obvious in ${Math.round(100 * positions.filter(p => p.obvious.length).length / positions.length)}% of positions; target ACPL ${Math.round(target)}  T ${Math.round(T)}  cap ${cap} pts  moves losing 200+ cp ${(m.blunder * 100).toFixed(1)}%  measured ACPL ${Math.round(m.acpl)}`);
}
console.log('\nexport const SCALE = [\n' + scale.map(r => `  [${r.join(', ')}],`).join('\n') + '\n];');
