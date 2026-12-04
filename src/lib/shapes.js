/*
 * Board drawings: arrows and circles, as on Lichess.
 * Stored shape: arrows [{ from, to, color }], circles [{ square, color }], color one of SHAPE_COLOR_NAMES.
 */

export const SHAPE_COLOR_NAMES = ['green', 'red', 'blue', 'yellow'];
export const SHAPE_COLORS = {
  green: '#15781b',
  red: '#b32424',
  blue: '#003088',
  yellow: '#e68f00',
};
export const MAX_SHAPES = 64;
const SQUARE = /^[a-h][1-8]$/;
const LETTER = { G: 'green', R: 'red', B: 'blue', Y: 'yellow' };

/** The drawing colour for the modifier keys held, as on Lichess. */
export function colorForEvent(event) {
  const alt = event.altKey || event.ctrlKey || event.metaKey;
  if (event.shiftKey && alt) return 'yellow';
  if (event.shiftKey) return 'red';
  if (alt) return 'blue';
  return 'green';
}

/** Accepts the stored form or the older [from, to, cssColor] tuples. */
export function normalizeArrows(list) {
  if (!Array.isArray(list)) return [];
  return list.map(a => (Array.isArray(a) ? { from: a[0], to: a[1], color: a[2] } : a))
    .filter(a => a && SQUARE.test(a.from) && SQUARE.test(a.to) && a.from !== a.to);
}

export function normalizeCircles(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(c => c && SQUARE.test(c.square));
}

/** CSS colour for a stored colour name; other values (older callers pass rgba) pass through. */
export function cssColor(color) {
  return SHAPE_COLORS[color] || color || SHAPE_COLORS.green;
}

/** Drawing a shape again removes it; drawing it in another colour recolours it. */
export function toggleArrow(arrows, from, to, color) {
  const same = arrows.find(a => a.from === from && a.to === to);
  const rest = arrows.filter(a => a !== same);
  return same && same.color === color ? rest : [...rest, { from, to, color }];
}

export function toggleCircle(circles, square, color) {
  const same = circles.find(c => c.square === square);
  const rest = circles.filter(c => c !== same);
  return same && same.color === color ? rest : [...rest, { square, color }];
}

/** Problems with stored shapes, for validation on the server. */
export function shapeProblems(arrows, circles) {
  const problems = [];
  if (arrows !== undefined) {
    if (!Array.isArray(arrows) || arrows.length > MAX_SHAPES) problems.push(`Arrows must be a list of at most ${MAX_SHAPES}.`);
    else for (const a of arrows) if (!a || !SQUARE.test(a.from) || !SQUARE.test(a.to) || a.from === a.to || !SHAPE_COLOR_NAMES.includes(a.color)) problems.push('An arrow has an invalid square or colour.');
  }
  if (circles !== undefined) {
    if (!Array.isArray(circles) || circles.length > MAX_SHAPES) problems.push(`Circles must be a list of at most ${MAX_SHAPES}.`);
    else for (const c of circles) if (!c || !SQUARE.test(c.square) || !SHAPE_COLOR_NAMES.includes(c.color)) problems.push('A circle has an invalid square or colour.');
  }
  return [...new Set(problems)];
}

function colorWord(word) {
  const w = String(word || '').toLowerCase();
  return SHAPE_COLOR_NAMES.includes(w) ? w : null;
}

/** "e2-e4, g1-f3 red" → { arrows, errors }. */
export function parseArrowList(text) {
  const arrows = [];
  const errors = [];
  for (const raw of String(text || '').split(/[,;]/).map(s => s.trim()).filter(Boolean)) {
    const m = raw.match(/^([a-h][1-8])\s*(?:-|–|—|>|->|→)?\s*([a-h][1-8])(?:\s+([a-z]+))?$/i);
    if (!m) { errors.push(`“${raw}” is not an arrow. Write it like “e2-e4” or “e2-e4 red”.`); continue; }
    const color = m[3] ? colorWord(m[3]) : 'green';
    if (!color) { errors.push(`“${m[3]}” is not a drawing colour. Use green, red, blue or yellow.`); continue; }
    const from = m[1].toLowerCase(), to = m[2].toLowerCase();
    if (from === to) { errors.push(`The arrow “${raw}” starts and ends on the same square. Use CIRCLES for one square.`); continue; }
    arrows.push({ from, to, color });
  }
  return { arrows, errors };
}

/** "e4, f7 red" → { circles, errors }. */
export function parseCircleList(text) {
  const circles = [];
  const errors = [];
  for (const raw of String(text || '').split(/[,;]/).map(s => s.trim()).filter(Boolean)) {
    const m = raw.match(/^([a-h][1-8])(?:\s+([a-z]+))?$/i);
    if (!m) { errors.push(`“${raw}” is not a square to circle. Write it like “e4” or “e4 red”.`); continue; }
    const color = m[2] ? colorWord(m[2]) : 'green';
    if (!color) { errors.push(`“${m[2]}” is not a drawing colour. Use green, red, blue or yellow.`); continue; }
    circles.push({ square: m[1].toLowerCase(), color });
  }
  return { circles, errors };
}

/**
 * Lichess-style tags inside a PGN comment: [%cal Ge2e4,Rd1h5] and [%csl Re4].
 * Returns the comment without the tags, plus the shapes and any errors.
 */
export function extractCommentShapes(comment) {
  const arrows = [];
  const circles = [];
  const errors = [];
  const text = String(comment || '').replace(/\[%(cal|csl)\s+([^\]]*)\]/gi, (_, kind, body) => {
    for (const item of body.split(',').map(s => s.trim()).filter(Boolean)) {
      const color = LETTER[item[0]?.toUpperCase()];
      const squares = item.slice(1).toLowerCase();
      if (kind.toLowerCase() === 'cal') {
        if (!color || !/^[a-h][1-8][a-h][1-8]$/.test(squares) || squares.slice(0, 2) === squares.slice(2)) { errors.push(`“${item}” in [%cal] is not an arrow. Write a colour letter (G, R, B or Y) and two squares, e.g. Ge2e4.`); continue; }
        arrows.push({ from: squares.slice(0, 2), to: squares.slice(2), color });
      } else {
        if (!color || !/^[a-h][1-8]$/.test(squares)) { errors.push(`“${item}” in [%csl] is not a circle. Write a colour letter (G, R, B or Y) and a square, e.g. Re4.`); continue; }
        circles.push({ square: squares, color });
      }
    }
    return ' ';
  }).replace(/\s+/g, ' ').trim();
  return { text, arrows, circles, errors };
}

/** Adds arrows/circles to an object only when there are any, so stored steps stay small. */
export function withShapes(target, arrows, circles) {
  const out = { ...target };
  delete out.arrows; delete out.circles;
  if (arrows?.length) out.arrows = arrows;
  if (circles?.length) out.circles = circles;
  return out;
}
