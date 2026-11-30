/**
 * A five-puzzle level check for newcomers, easiest first. Each is a classic pattern with one
 * clear answer, so a solved-first-try count is a fair rough level signal.
 */
const puzzle = (id, title, startingFen, children, hint) => ({
  id,
  type: 'exercise',
  title,
  exercise: { version: 1, startingFen, userColor: 'w', incorrectFeedback: 'Not this one. Look for something forcing.', revealCorrectMove: false, revealAfter: 0, hint, root: { id: 'root', children } },
});

export const LEVEL_PUZZLES = [
  puzzle('lc-1', 'Checkmate in one', '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
    [{ id: 'a1', san: 'Rd8#', accepted: true, children: [] }], 'The black king is boxed in by its own pawns.'),
  puzzle('lc-2', 'Checkmate in one', 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    [{ id: 'b1', san: 'Qxf7#', accepted: true, children: [] }], 'f7 is defended only by the king.'),
  puzzle('lc-3', 'Win material', '3q3k/6pp/8/4N3/8/8/6PP/6K1 w - - 0 1',
    [{ id: 'c1', san: 'Nf7+', accepted: true, children: [] }], 'One knight move can attack two pieces at once.'),
  puzzle('lc-4', 'Checkmate in one', '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1',
    [{ id: 'd1', san: 'Nf7#', accepted: true, children: [] }], 'The king has no squares. Which piece can still reach it?'),
  puzzle('lc-5', 'Checkmate in two', '5r1k/6pp/7N/8/2Q5/8/6PP/6K1 w - - 0 1',
    [{ id: 'e1', san: 'Qg8+', accepted: true, children: [
      { id: 'e2', san: 'Rxg8', accepted: true, automatic: true, children: [
        { id: 'e3', san: 'Nf7#', accepted: true, children: [] },
      ] },
    ] }], 'Give up the queen to make the black rook block its own king.'),
];

/** Level from the number of puzzles solved on the first try. */
export function levelFromScore(solved) {
  if (solved >= 4) return 'Advanced';
  if (solved >= 2) return 'Intermediate';
  return 'Beginner';
}
