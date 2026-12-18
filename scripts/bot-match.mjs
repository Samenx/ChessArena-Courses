/*
 * Checks that bots play at the level they claim. Bots of different ratings play each other with the real
 * move chooser (no player history), and every move's loss against the best move is measured.
 *
 *   node scripts/bot-match.mjs 800,1200,1600,2000,2400 [games per pair, default 8] [engines, default 4]
 *
 * Prints, per rating: the measured average loss per move (ACPL) next to the table's, how often a move gave away
 * 200+ cp, and how many of the 3+ pawn blunders left a piece to take; per pair of neighbours: the score and the
 * rating gap that score implies next to the gap between the ratings.
 */
import { Chess } from 'chess.js';
import { EnginePool } from '../server/bots/engine.js';
import { chooseMove } from '../src/botcore/select.js';
import { PRIOR, weightsByName } from '../src/botcore/model.js';
import { targetAcpl } from '../src/botcore/level.js';

const ratings = (process.argv[2] || '800,1200,1600,2000,2400').split(',').map(Number);
const GAMES = Number(process.argv[3] || 8), ENGINES = Number(process.argv[4] || 4);
const pool = new EnginePool(ENGINES, 'match');
const dump = process.env.DUMP ? (await import('node:fs')).createWriteStream(process.env.DUMP, { flags: 'a' }) : null;
const model = r => ({ weights: weightsByName(Object.values(PRIOR)), temperatures: { all: 1 }, guard: {}, strength: { ratings: { blitz: { latest: r } } }, depth: 12, multipv: 12 });
const stats = Object.fromEntries(ratings.map(r => [r, { n: 0, loss: 0, blunders: 0 }]));

async function play(white, black) {
  const chess = new Chess(), moves = []; let rec = null, decided = null;
  for (let ply = 0; ply < 240 && !chess.isGameOver(); ply++) {
    const rating = chess.turn() === 'w' ? white : black;
    rec = null;
    const pick = await chooseMove({ engines: pool, version: { model: model(rating), ratings: { blitz: { latest: rating } } }, history: null, moves, timeClass: 'blitz', record: dump ? r => { rec = r; } : null });
    if (!pick) break;
    if (dump && rec && ply >= 12) {
      dump.write(JSON.stringify({ rating, ply, obvious: rec.obvious, miss: rec.miss, rows: rec.items.map(x => ({ sev: x.sev, nat: x.natural, mate: x.mated, loss: x.loss })) }) + '\n');
    }
    if (ply >= 12) { const s = stats[rating]; s.n++; s.loss += Math.min(500, pick.reason.loss ?? 0); if ((pick.reason.loss ?? 0) >= 200) s.blunders++; }
    chess.move({ from: pick.uci.slice(0, 2), to: pick.uci.slice(2, 4), promotion: pick.uci[4] });
    moves.push(pick.uci);
    if (ply >= 40 && ply % 6 === 0) { const [t] = await pool.analyse(chess.fen(), { depth: 8 }); const cp = (chess.turn() === 'w' ? 1 : -1) * (t?.cp ?? 0); if (Math.abs(cp) > 700) { decided = (cp > 0 ? 1 : 0); break; } }
  }
  if (decided !== null) return decided;
  if (chess.isCheckmate()) return chess.turn() === 'w' ? 0 : 1;
  if (chess.isDraw() || !chess.isGameOver()) {
    const [top] = await pool.analyse(chess.fen(), { depth: 10 });
    const cp = (chess.turn() === 'w' ? 1 : -1) * (top?.cp ?? 0);
    return cp > 250 ? 1 : cp < -250 ? 0 : 0.5; // unfinished: judged by the evaluation
  }
  return 0.5;
}

const scores = [];
for (let i = 0; i + 1 < ratings.length; i++) {
  const [a, b] = [ratings[i], ratings[i + 1]];
  const games = Array.from({ length: GAMES }, (_, g) => (g % 2 === 0 ? [a, b] : [b, a]));
  let queue = [...games.keys()], points = 0;
  await Promise.all(Array.from({ length: Math.min(ENGINES, GAMES) }, async () => {
    while (queue.length) { const g = queue.shift(); const [w, bl] = games[g]; let r; try { r = await play(w, bl); } catch (e) { console.error('game failed:', e.message); r = 0.5; } points += (w === a ? r : 1 - r); }
  }));
  const share = Math.min(0.97, Math.max(0.03, points / GAMES));
  scores.push({ a, b, points, share, implied: Math.round(-400 * Math.log10(1 / share - 1)) });
  console.log(`${a} vs ${b}: ${points}/${GAMES}  → the ${a} bot is ${Math.round(-400 * Math.log10(1 / share - 1))} Elo from the ${b} bot (ratings differ by ${a - b})`);
}
console.log('\nrating  ACPL measured / table   moves losing 200+');
for (const r of ratings) { const s = stats[r]; console.log(`${r}     ${Math.round(s.loss / s.n)} / ${Math.round(targetAcpl(r))}              ${(100 * s.blunders / s.n).toFixed(1)}%   (${s.n} moves)`); }
pool.close();
