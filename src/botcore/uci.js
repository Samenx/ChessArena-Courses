/**
 * Reading Stockfish's UCI output: shared by the browser engine (src/engine/pool.js) and the Node engine
 * used by tests and the self-test (server/bots/engine.js), so both describe a search the same way.
 */
export const MATE = 100000;

/** A UCI score as centipawns for the side to move. Mates become ±(100000 − distance). */
export function scoreToCp(kind, value) {
  if (kind === 'mate') return value > 0 ? MATE - value : -MATE - value;
  return value;
}
export const isMateScore = cp => Math.abs(cp) > MATE - 1000;

/** Parse one `info` line into { multipv, depth, cp, pv } or null. */
export function parseInfo(line) {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  const depth = Number(/ depth (\d+)/.exec(line)?.[1]);
  const score = / score (cp|mate) (-?\d+)/.exec(line);
  if (!score || / (lowerbound|upperbound)/.test(line)) return null;
  const multipv = Number(/ multipv (\d+)/.exec(line)?.[1] || 1);
  const pv = line.slice(line.indexOf(' pv ') + 4).trim().split(/\s+/);
  return { multipv, depth, cp: scoreToCp(score[1], Number(score[2])), pv };
}

/** The `go` command for a search. */
export const goCommand = ({ depth = 12, movetime, searchmoves } = {}) =>
  `go ${movetime ? `movetime ${movetime}` : `depth ${depth}`}${searchmoves?.length ? ` searchmoves ${searchmoves.join(' ')}` : ''}`;

/** Lines collected from `info` output, best first: [{ move, cp, pv }]. */
export function linesFrom(byMultipv, bestmove) {
  const result = [...byMultipv.values()].sort((a, b) => a.multipv - b.multipv).map(l => ({ move: l.pv[0], cp: l.cp, pv: l.pv.slice(0, 8) }));
  if (!result.length && bestmove && bestmove !== '(none)') result.push({ move: bestmove, cp: 0, pv: [bestmove] });
  return result;
}
