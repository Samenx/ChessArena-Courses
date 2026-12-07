/*
 * The practice computer's move: the book's move while the book has one for the position, then the
 * engine's move chosen at the student's level.
 */
import { api, enc } from '../app/api.js';
import { pickBookMove, positionKey } from './tree.js';
import { depthFor, linesFor, pickAtStrength } from './strength.js';
import { loadOpenings } from '../bots/openingBook.js';

/** Fetches the book's moves for positions, remembering each answer for the game. */
export function bookSource(bookId, clientId = '', lineId = null) {
  const line = lineId ? `&line=${enc(lineId)}` : '';
  const known = new Map();
  return async fen => {
    const key = positionKey(fen);
    if (!known.has(key)) {
      known.set(key, api(`/api/books/${enc(bookId)}/practice/moves?fen=${enc(fen)}&clientId=${enc(clientId)}${line}`)
        .then(data => data.moves || [])
        .catch(error => { known.delete(key); throw error; }));
    }
    return known.get(key);
  };
}

/** { uci, fromBook } for the side to move in `fen`. */
export async function chooseComputerMove({ fen, book, rating, engines, history = [], random = Math.random }) {
  const moves = await book(fen);
  const fromBook = pickBookMove(moves, random);
  if (fromBook) return { uci: fromBook.uci, fromBook: true };
  const lines = await engines.analyse(fen, { depth: depthFor(rating), multipv: linesFor(rating) });
  const openings = await loadOpenings().catch(() => null);
  const chosen = pickAtStrength(lines, rating, random, { fen, history, openings });
  if (!chosen) throw new Error('The computer found no move.');
  return { uci: chosen.move, fromBook: false };
}
