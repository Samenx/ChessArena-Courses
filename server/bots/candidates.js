/*
 * Candidate generation, shared by training and live play so both see the same kind of choices.
 * Candidates come from Stockfish MultiPV, the player's exact-position history, similar-position
 * history, forcing tactical moves (sacrifices, forks, pins, f7/f2 strikes...), and in training the
 * move actually played. Anything Stockfish did not list is evaluated separately with
 * `searchmoves`, so a historical move is scored, never discarded.
 */
import { createHash } from 'node:crypto';
import { legalMoves, materialKey, moveFacts, posKey, structKey, uciOf } from './chessFeatures.js';
import { qualify } from './model.js';

const memory = new Map();
const MEMORY_LIMIT = 5000;

/** Engine search with a shared cache (PostgreSQL when a database is given, plus memory). */
export async function cachedAnalyse(engines, db, fen, options) {
  const key = createHash('sha1').update(JSON.stringify([posKey(fen), options.depth, options.multipv, [...(options.searchmoves || [])].sort()])).digest('hex');
  if (memory.has(key)) return memory.get(key);
  if (db) {
    const { rows } = await db.query('SELECT result FROM engine_cache WHERE key=$1', [key]);
    if (rows.length) { remember(key, rows[0].result); return rows[0].result; }
  }
  const result = await engines.analyse(fen, options);
  remember(key, result);
  if (db) await db.query('INSERT INTO engine_cache(key,result) VALUES($1,$2::jsonb) ON CONFLICT(key) DO NOTHING', [key, JSON.stringify(result)]);
  return result;
}
function remember(key, value) {
  memory.set(key, value);
  if (memory.size > MEMORY_LIMIT) memory.delete(memory.keys().next().value);
}

const TACTICAL = ['greek_gift', 'f7_strike', 'knight_fork', 'fork', 'exchange_sac', 'piece_sac', 'discovered_check', 'discovered_attack', 'back_rank', 'pin'];

/** Compact facts kept in the database. */
const compact = f => ({ ...f, motifs: f.motifs });

/**
 * Evaluate the candidates for one position.
 * - `history` + `excludeGame`: the player's history (excluding one game while training)
 * - `include`: moves that must be evaluated (the played move during analysis)
 */
export async function evaluateCandidates({ fen, ply = 0, previous = null, engines, db, history = null, excludeGame = null, include = [], depth = 12, multipv = 4, tacticalExtras = 2, randomExtras = 3 }) {
  const { chess, moves } = legalMoves(fen);
  if (!moves.length) return { candidates: [], found: null };
  const byUci = new Map(moves.map(m => [uciOf(m), m]));
  const facts = new Map();
  const factsOf = uci => { if (!facts.has(uci)) facts.set(uci, compact(moveFacts(chess, byUci.get(uci), previous, ply))); return facts.get(uci); };

  const lines = (await cachedAnalyse(engines, db, fen, { multipv: Math.min(multipv, moves.length), depth })).filter(l => byUci.has(l.move));
  const inLines = new Set(lines.map(l => l.move));
  const sources = new Map(lines.map((l, i) => [l.move, new Set([i === 0 ? 'engine_best' : 'engine'])]));
  const tag = (uci, source) => { if (!sources.has(uci)) sources.set(uci, new Set()); sources.get(uci).add(source); };

  const extras = new Set();
  for (const uci of include) if (byUci.has(uci)) { extras.add(uci); tag(uci, 'played'); }
  let found = null;
  if (history) {
    found = history.lookup(posKey(fen), `${structKey(chess)}#${materialKey(chess)}`, excludeGame);
    const top = history.topMoves(found);
    for (const uci of top.exact) if (byUci.has(uci)) { extras.add(uci); tag(uci, 'history'); }
    for (const uci of top.similar) if (byUci.has(uci)) { extras.add(uci); tag(uci, 'similar'); }
  }
  // forcing tactical ideas the engine may not list (the player's sacrifices live here)
  let added = 0;
  const forcing = moves.filter(m => m.captured || m.san.includes('+')).map(uciOf).filter(u => !inLines.has(u) && !extras.has(u));
  const scored = forcing.map(u => ({ u, rank: Math.min(...factsOf(u).motifs.map(m => TACTICAL.indexOf(m)).filter(i => i >= 0), 99) })).filter(x => x.rank < 99).sort((a, b) => a.rank - b.rank);
  for (const { u } of scored) { if (added >= tacticalExtras) break; extras.add(u); tag(u, 'tactic'); added++; }

  // A few other legal moves, picked the same way every time for a position. Without them the
  // only "unlisted" move in training would be the one actually played, and the model would learn
  // that unlisted moves are the answer.
  const others = moves.map(uciOf).filter(u => !inLines.has(u) && !extras.has(u));
  const seed = createHash('sha1').update(posKey(fen)).digest();
  for (let i = 0; i < randomExtras && others.length; i++) { const u = others.splice(seed[i] % others.length, 1)[0]; extras.add(u); tag(u, 'other'); }

  const missing = [...extras].filter(u => !inLines.has(u));
  const extraLines = missing.length ? (await cachedAnalyse(engines, db, fen, { multipv: missing.length, depth, searchmoves: missing })).filter(l => byUci.has(l.move)) : [];
  const all = [
    ...lines.map((l, i) => ({ uci: l.move, cp: l.cp, pv: l.pv, rank: i + 1 })),
    ...extraLines.filter(l => !inLines.has(l.move)).map(l => ({ uci: l.move, cp: l.cp, pv: l.pv, rank: null })),
  ];
  // a requested move the engine somehow did not return still has to be present
  for (const uci of missing) if (!all.some(c => c.uci === uci)) all.push({ uci, cp: (lines[0]?.cp ?? 0) - 300, pv: [uci], rank: null, estimated: true });

  // Rank by evaluation among everything evaluated, never by where a move came from, so training
  // and live play describe a move the same way.
  const order = [...all].sort((a, b) => b.cp - a.cp);
  for (const c of all) c.rank = order.findIndex(o => o.cp === c.cp) + 1;
  const candidates = qualify(all).map(c => ({
    ...c,
    san: byUci.get(c.uci).san,
    facts: factsOf(c.uci),
    sources: [...(sources.get(c.uci) || [])],
    hist: history && found ? history.featuresFor(found, c.uci, excludeGame) : { exact: 0, exactShare: 0, similar: 0, similarShare: 0, trap: false },
  }));
  return { candidates, found, chess, byUci };
}
