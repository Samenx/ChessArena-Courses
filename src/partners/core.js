/*
 * Our partners: each partner stands on a square of a chessboard, and the squares follow a knight's
 * tour, so the next partner is always one real knight move away. Shared by the page, the Studio
 * and the API.
 */

/** Knight's tours from a square in the middle. The knight waits on the first one; partners fill the rest in order. */
const TOURS = [
  [5, 'c3 b5 d4 e2 c1 a2 b4 d5 e3 d1 b2 a4 c5 e4 d2 b1 a3 c4 a5 b3 a1 c2 e1 d3 e5'],
  [6, 'c3 a2 c1 e2 f4 e6 d4 c6 a5 b3 a1 c2 e1 f3 e5 d3 b4 a6 c5 a4 b6 d5 f6 e4 f2 d1 b2 c4 a3 b1 d2 f1 e3 f5 d6 b5'],
  [8, 'd4 e6 g7 h5 f4 g2 e1 c2 a1 b3 a5 b7 d8 c6 b8 a6 b4 a2 c1 e2 g1 h3 g5 h7 f8 g6 h8 f7 h6 g8 e7 c8 a7 b5 a3 b1 d2 f3 h4 f5 g3 h1 f2 d1 b2 d3 e5 g4 h2 f1 e3 c4 d6 e8 c7 a8 b6 a4 c3 d5 f6 d7 c5 e4'],
].map(([size, squares]) => ({ size, squares: squares.split(' ') }));

export const MAX_PARTNERS = 63;
export const PARTNER_LIMITS = { name: 80, info: 600 };

/** The smallest board that holds `count` partners: { size, home, squares } with one square per partner. */
export function boardFor(count) {
  const tour = TOURS.find(item => item.squares.length > count) || TOURS.at(-1);
  return { size: tour.size, home: tour.squares[0], squares: tour.squares.slice(1, count + 1) };
}

/** Column and row of a square, counted from the top left of the board. */
export function placeOf(square, size) {
  return { col: square.charCodeAt(0) - 97, row: size - Number(square[1]) };
}

const JUMPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];

/** The shortest way for a knight between two squares, without the starting square. */
export function knightPath(from, to, size) {
  const cameFrom = new Map([[from, null]]);
  const queue = [from];
  while (queue.length && !cameFrom.has(to)) {
    const square = queue.shift();
    for (const [x, y] of JUMPS) {
      const file = square.charCodeAt(0) - 97 + x, rank = Number(square[1]) + y;
      if (file < 0 || file >= size || rank < 1 || rank > size) continue;
      const next = String.fromCharCode(97 + file) + rank;
      if (!cameFrom.has(next)) { cameFrom.set(next, square); queue.push(next); }
    }
  }
  const path = [];
  for (let square = to; square && square !== from; square = cameFrom.get(square)) path.unshift(square);
  return path;
}

/** Up to two letters that stand in for a missing image. */
export function initials(name) {
  const letters = String(name || '').trim().split(/\s+/).slice(0, 2).map(word => [...word][0] || '');
  // Arabic letters would join into something that reads like a word, so they stay apart
  return letters.join(/[\u0600-\u06ff]/.test(letters[0]) ? ' ' : '').toLocaleUpperCase();
}

/** An error that names the partner it is about, so the Studio can open it. */
function problem(message, index) { return Object.assign(new Error(message), { index }); }

function text(value) { return typeof value === 'string' ? value.trim() : ''; }

function linkOf(value, index) {
  const raw = text(value);
  if (!raw) return '';
  let url = null;
  try { url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`); } catch { /* reported below */ }
  if (!url || !['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.') || url.href.length > 500) throw problem('A partner’s link must be a website address, like https://example.com.', index);
  return url.href;
}

/** Checks and cleans the partner list. Throws an error with a message for the admin. */
export function normalizePartners(input) {
  if (!Array.isArray(input)) throw new Error('The partner list is not valid.');
  if (input.length > MAX_PARTNERS) throw new Error('The board is full: it holds at most 63 partners.');
  const ids = new Set();
  return input.map((item, index) => {
    const name = text(item?.name), info = text(item?.info), infoAr = text(item?.infoAr), image = text(item?.image);
    if (!name) throw problem('Every partner needs a name.', index);
    if (name.length > PARTNER_LIMITS.name) throw problem('A partner’s name can be up to 80 characters.', index);
    if (info.length > PARTNER_LIMITS.info || infoAr.length > PARTNER_LIMITS.info) throw problem('The text about a partner can be up to 600 characters.', index);
    if (image && !/^\/media\/[\w.-]{1,200}$/.test(image)) throw problem('A partner’s image must be an uploaded picture.', index);
    let id = /^[\w-]{1,40}$/.test(item?.id || '') ? item.id : `p${index + 1}`;
    while (ids.has(id)) id = `${id.slice(0, 36)}-${index + 1}`;
    ids.add(id);
    return { id, name, image, link: linkOf(item.link, index), info, infoAr };
  });
}
