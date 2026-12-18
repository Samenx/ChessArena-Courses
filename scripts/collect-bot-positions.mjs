/*
 * Self-play data for scripts/calibrate-bots.mjs: games played with a rough chooser at several looseness
 * levels; every position's candidate list (Stockfish's lines plus a few other legal moves) is written as a line.
 *
 *   GAMES=100 POOL=4 CONC=4 DEPTH=12 MULTIPV=14 OUT=data.jsonl node scripts/collect-bot-positions.mjs
 *   (weaker levels: DEPTH=10 MULTIPV=24 TS=60,120,250,500)
 */
import fs from 'fs';
import { Chess } from 'chess.js';
import { EnginePool } from '../server/bots/engine.js';
import { evaluateCandidates } from '../src/botcore/candidates.js';
import { naturalness } from '../src/botcore/humanize.js';
const GAMES = Number(process.env.GAMES || 120), CONC = Number(process.env.CONC || 12), POOL = Number(process.env.POOL || 10);
const out = fs.createWriteStream(process.env.OUT || 'data.jsonl', { flags: 'a' });
const pool = new EnginePool(POOL, 'cal');
const clip = x => Math.max(-1000, Math.min(1000, x));
const Ts = (process.env.TS || '10,20,40,80,150,300').split(',').map(Number);
let next = 0, done = 0;
const rnd = Math.random;
async function game(id) {
  const T = Ts[id % Ts.length]; const k = 3;
  const chess = new Chess(); const own = { w: [], b: [] }; let winning = 0, prev = null;
  for (let ply = 0; ply < 170 && !chess.isGameOver(); ply++) {
    const fen = chess.fen();
    const { candidates } = await evaluateCandidates({ fen, ply, previous: prev, engines: pool, depth: Number(process.env.DEPTH||12), multipv: Number(process.env.MULTIPV||14), randomExtras: 3 });
    if (!candidates.length) break;
    const color = chess.turn(); const legal = new Map(chess.moves({ verbose: true }).map(m => [m.from + m.to + (m.promotion || ''), m]));
    const best = Math.max(...candidates.map(c => clip(c.cp)));
    const moveNumber = Number(fen.split(' ')[5]) || 1;
    const rows = candidates.map(c => {
      const m = legal.get(c.uci); const loss = Math.max(0, best - clip(c.cp));
      return { u: c.uci, cp: Math.round(clip(c.cp)), loss: Math.round(loss), sev: Math.round(c.severity * 10) / 10, nat: Math.round(naturalness(m, { moveNumber, own: own[color] }) * 100) / 100, rank: c.rank, san: c.san, mate: c.cp <= -99000 };
    });
    if (ply >= 10) out.write(JSON.stringify({ g: id, ply, fen, side: color, rows }) + '\n');
    const eff = ply < 8 ? 6 : T;
    const w = rows.map(r => r.mate ? 0 : r.nat * Math.pow(1 + (r.sev * 11) / (k * eff), -k));
    let x = rnd() * w.reduce((a, b) => a + b, 0), pick = 0; for (let i = 0; i < w.length; i++) { x -= w[i]; if (x <= 0) { pick = i; break; } }
    const mv = legal.get(rows[pick].u); prev = chess.move(mv); own[color].push(rows[pick].u);
    const ev = clip(candidates[pick].cp) * (color === 'w' ? 1 : -1);
    winning = Math.abs(ev) > 900 ? winning + 1 : 0; if (winning >= 8) break;
  }
}
async function worker() { while (next < GAMES) { const id = next++; try { await game(id); } catch (e) { console.error('game', id, e.message); } done++; if (done % 5 === 0) console.log('games', done); } }
await Promise.all(Array.from({ length: CONC }, worker));
out.end(); pool.close(); console.log('finished');
