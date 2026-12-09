/*
 * Candidate generation, shared by training and live play so both see the same kind of choices.
 * Candidates come from Stockfish MultiPV, the player's exact-position history, similar-position
 * history, forcing tactical moves (sacrifices, forks, pins, f7/f2 strikes...), and in training the
 * move actually played. Anything Stockfish did not list is evaluated separately with
 * `searchmoves`, so a historical move is scored, never discarded.
 * Pure: runs in the browser (bot building and live play happen on the player's device) and in Node.
 */
import { legalMoves, materialKey, moveFacts, posKey, structKey, uciOf } from './chessFeatures.js';
import { qualify } from './model.js';

const memory = new Map();
const MEMORY_LIMIT = 20000;

/**
 * Engine search with a memory cache: the same position in many games is analysed once. `store`
 * ({ get(key), set(key, value) }) keeps results between sessions, so an interrupted build resumes.
 */
export async function cachedAnalyse(engines, fen, options, store = null) {
  const key = JSON.stringify([posKey(fen), options.depth, options.multipv, [...(options.searchmoves || [])].sort()]);
  if (memory.has(key)) return memory.get(key);
  const saved = store?.get(key);
  if (saved) return saved;
  const pending = engines.analyse(fen, options);
  memory.set(key, pending); // parallel callers asking for the same position share one search
  try {
    const result = await pending;
    memory.set(key, result);
    store?.set(key, result);
    if (memory.size > MEMORY_LIMIT) memory.delete(memory.keys().next().value);
    return result;
  } catch (error) { memory.delete(key); throw error; }
}

/** `n` bytes derived from a string (FNV-1a), the same everywhere: browser and server agree. */
export function hashBytes(text, n = 8) {
  const out = [];
  for (let salt = 0; out.length < n; salt++) {
    let h = 0x811c9dc5 ^ salt;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    out.push(h & 255, (h >>> 8) & 255, (h >>> 16) & 255, (h >>> 24) & 255);
  }
  return out.slice(0, n);
}

const TACTICAL = ['greek_gift', 'f7_strike', 'knight_fork', 'fork', 'exchange_sac', 'piece_sac', 'discovered_check', 'discovered_attack', 'back_rank', 'pin'];

/** Compact facts kept in the database. */
const compact = f => ({ ...f, motifs: f.motifs });

/**
 * Evaluate the candidates for one position.
 * - `history` + `excludeGame`: the player's history (excluding one game while training)
 * - `include`: moves that must be evaluated (the played move during analysis)
 * - `habits`: the player's usual opening moves, evaluated too so their setup can be played
 */
export async function evaluateCandidates({ fen, ply = 0, previous = null, engines, history = null, excludeGame = null, include = [], habits = [], depth = 12, multipv = 4, tacticalExtras = 2, randomExtras = 3, store = null }) {
  const { chess, moves } = legalMoves(fen);
  if (!moves.length) return { candidates: [], found: null };
  const byUci = new Map(moves.map(m => [uciOf(m), m]));
  const facts = new Map();
  const factsOf = uci => { if (!facts.has(uci)) facts.set(uci, compact(moveFacts(chess, byUci.get(uci), previous, ply))); return facts.get(uci); };

  const lines = (await cachedAnalyse(engines, fen, { multipv: Math.min(multipv, moves.length), depth }, store)).filter(l => byUci.has(l.move));
  const inLines = new Set(lines.map(l => l.move));
  const sources = new Map(lines.map((l, i) => [l.move, new Set([i === 0 ? 'engine_best' : 'engine'])]));
  const tag = (uci, source) => { if (!sources.has(uci)) sources.set(uci, new Set()); sources.get(uci).add(source); };

  const extras = new Set();
  for (const uci of include) if (byUci.has(uci)) { extras.add(uci); tag(uci, 'played'); }
  for (const uci of habits) if (byUci.has(uci)) { extras.add(uci); tag(uci, 'habit'); }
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
  const seed = hashBytes(posKey(fen), randomExtras);
  for (let i = 0; i < randomExtras && others.length; i++) { const u = others.splice(seed[i] % others.length, 1)[0]; extras.add(u); tag(u, 'other'); }

  const missing = [...extras].filter(u => !inLines.has(u));
  const extraLines = missing.length ? (await cachedAnalyse(engines, fen, { multipv: missing.length, depth, searchmoves: missing }, store)).filter(l => byUci.has(l.move)) : [];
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
