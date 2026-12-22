/**
 * The page's background: a territory map of the position. Every square is held by White, by Black, or
 * contested (who attacks it more); the map smooths that into a landscape and draws its contour lines,
 * like a topographic map. The zero line is the front between the two sides' territory.
 * Pure: (fen) → SVG path data, in board units (0–8, a8 at the top left for White).
 */
import { Chess } from 'chess.js';
import { uciMove } from './themes.js';

const FILES = 'abcdefgh';
const SIGMA = 1.05; // how far one square's control spreads, in squares
const LEVELS = [0.14, 0.32, 0.52, 0.74]; // contour heights, as fractions of the strongest control
const DOMAIN = [-1.5, 9.5]; // a little past the board, so lines run off the edges instead of closing on them

/** Control of every square: White's attackers minus Black's, plus a little for the pieces standing there. */
export function controlOf(fen) {
  const chess = new Chess(fen);
  const field = [];
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const square = FILES[f] + (8 - r);
      const piece = chess.get(square);
      const own = piece ? (piece.color === 'w' ? 0.6 : -0.6) : 0;
      field.push({ x: f + 0.5, y: r + 0.5, v: chess.attackers(square, 'w').length - chess.attackers(square, 'b').length + own });
    }
  }
  return field;
}

/** The position after the first moves of a line (to show how the plan changes the map). */
export function fenAfterLine(fen, pv = [], plies = 4) {
  const chess = new Chess(fen);
  for (const uci of pv.slice(0, plies)) { try { chess.move(uciMove(uci)); } catch { break; } }
  return chess.fen();
}

/** The smooth landscape sampled on an n×n grid over the domain. */
function sample(field, n) {
  const [lo, hi] = DOMAIN;
  const step = (hi - lo) / (n - 1);
  const k = 1 / (2 * SIGMA * SIGMA);
  const grid = new Float64Array(n * n);
  let max = 0;
  for (let j = 0; j < n; j++) {
    const y = lo + j * step;
    for (let i = 0; i < n; i++) {
      const x = lo + i * step;
      let sum = 0;
      for (const p of field) { const dx = x - p.x, dy = y - p.y; sum += p.v * Math.exp(-(dx * dx + dy * dy) * k); }
      grid[j * n + i] = sum;
      max = Math.max(max, Math.abs(sum));
    }
  }
  return { grid, max, step, lo };
}

/** Marching squares: one path of short segments where the landscape crosses `level`. */
function contour({ grid, step, lo }, n, level) {
  const out = [];
  const at = (i, j) => grid[j * n + i];
  const px = (i, j, a, b) => { // the point between two corners where the value crosses the level
    const t = (level - a) / (b - a || 1e-9);
    return [i, j, t];
  };
  const fmt = v => (Math.round(v * 100) / 100).toString();
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
      const idx = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0);
      if (idx === 0 || idx === 15) continue;
      const x0 = lo + i * step, y0 = lo + j * step;
      const top = () => { const [, , t] = px(i, j, a, b); return [x0 + t * step, y0]; };
      const right = () => { const [, , t] = px(i, j, b, c); return [x0 + step, y0 + t * step]; };
      const bottom = () => { const [, , t] = px(i, j, d, c); return [x0 + t * step, y0 + step]; };
      const left = () => { const [, , t] = px(i, j, a, d); return [x0, y0 + t * step]; };
      const pairs = {
        1: [[left, bottom]], 2: [[bottom, right]], 3: [[left, right]], 4: [[top, right]], 5: [[left, top], [bottom, right]],
        6: [[top, bottom]], 7: [[left, top]], 8: [[left, top]], 9: [[top, bottom]], 10: [[top, right], [left, bottom]],
        11: [[top, right]], 12: [[left, right]], 13: [[bottom, right]], 14: [[left, bottom]],
      }[idx];
      for (const [p, q] of pairs) { const [x1, y1] = p(), [x2, y2] = q(); out.push(`M${fmt(x1)} ${fmt(y1)}L${fmt(x2)} ${fmt(y2)}`); }
    }
  }
  return out.join('');
}

/**
 * The map of a position: { lines: [{ side: 'w' | 'b' | 'front', level, d }] } (level 1 is the outer ring). Seen from Black, the map is
 * turned round like the board. Heights are relative to the strongest control, so every position
 * draws a full map.
 */
export function terrainOf(fen, { orientation = 'white', n = 56 } = {}) {
  let field;
  try { field = controlOf(fen); } catch { return { lines: [] }; }
  if (orientation === 'black') field = field.map(p => ({ ...p, x: 8 - p.x, y: 8 - p.y }));
  const s = sample(field, n);
  if (!s.max) return { lines: [] };
  const lines = [{ side: 'front', level: 0, d: contour(s, n, 0) }];
  LEVELS.forEach((f, i) => {
    lines.push({ side: 'w', level: i + 1, d: contour(s, n, f * s.max) });
    lines.push({ side: 'b', level: i + 1, d: contour(s, n, -f * s.max) });
  });
  return { lines: lines.filter(l => l.d) };
}
