/* The climb: six ranks, from pawn to king, entered by rating. */
export const RANKS = [
  { key: 'pawn', from: 0, name: 'Pawn' },
  { key: 'knight', from: 500, name: 'Knight' },
  { key: 'bishop', from: 900, name: 'Bishop' },
  { key: 'rook', from: 1300, name: 'Rook' },
  { key: 'queen', from: 1700, name: 'Queen' },
  { key: 'king', from: 2100, name: 'King' },
];
export const rankIndex = rating => RANKS.reduce((found, rank, i) => (rating >= rank.from ? i : found), 0);
/** Where a rating stands: its rank, the next one, and how far across (0 to 1). */
export function placeOf(rating) {
  const i = rankIndex(rating), rank = RANKS[i], next = RANKS[i + 1] || null;
  const start = i ? rank.from : 200; // nobody starts below
  return { index: i, rank, next, left: next ? next.from - rating : 0, at: next ? Math.max(0.03, Math.min(1, (rating - start) / (next.from - start))) : 1 };
}
