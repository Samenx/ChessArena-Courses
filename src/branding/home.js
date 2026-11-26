import { validateExercise } from '../chess/exercise.js';

export const HOME_TARGETS = {
  store: 'Course catalogue',
  signup: 'Create an account',
  signin: 'Sign in',
  library: 'My library',
  review: 'Practice',
};

export const DEFAULT_HOME = Object.freeze({
  title: 'Chess books you can *play*.',
  subtitle: 'Read the explanation, then make the move yourself. Every lesson answers your moves, right and wrong, the way a good coach would.',
  primaryLabel: 'Browse the courses',
  primaryTarget: 'store',
  secondaryLabel: 'Create a free account',
  secondaryTarget: 'signup',
  showPuzzle: true,
  puzzle: {
    title: 'Try it: White to play',
    explanation: 'Every book here is interactive. Find the strongest move for White.',
    exercise: {
      version: 1,
      startingFen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
      userColor: 'w',
      incorrectFeedback: 'Not quite. Look at the squares around Black’s king.',
      revealCorrectMove: false,
      revealAfter: 3,
      hint: 'Black’s own pawns are boxing the king in.',
      root: { id: 'root', children: [
        { id: 'd8', san: 'Rd8#', automatic: false, accepted: true, explanation: 'Checkmate. The pawns on f7, g7 and h7 take away every escape square: the classic **back-rank mate**.', feedback: '', children: [] },
        { id: 'd7', san: 'Rd7', automatic: false, accepted: false, explanation: '', feedback: 'Good instinct to use the open file — but the rook can go one square further.', children: [] },
      ] },
    },
  },
});

function text(value, label, max, { required = false } = {}) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw new Error(`${label} must be text.`);
  const trimmed = value.trim();
  if (required && !trimmed) throw new Error(`${label} is required.`);
  if (trimmed.length > max) throw new Error(`${label} must be at most ${max} characters.`);
  return trimmed;
}

function target(value, label) {
  if (!Object.hasOwn(HOME_TARGETS, value)) throw new Error(`${label} must link to a known page.`);
  return value;
}

/** Validate admin-edited home page settings (hero text, buttons, and the hero puzzle). */
export function normalizeHome(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Home page settings must be an object.');
  const showPuzzle = input.showPuzzle !== false;
  let puzzle = DEFAULT_HOME.puzzle;
  if (input.puzzle !== undefined) {
    if (!input.puzzle || typeof input.puzzle !== 'object') throw new Error('The home page puzzle is invalid.');
    try { validateExercise(input.puzzle.exercise); } catch (error) { throw new Error(`Home page puzzle: ${error.message}`); }
    if (!input.puzzle.exercise.root.children.some(node => node.accepted !== false && !node.automatic)) {
      throw new Error('Home page puzzle: add at least one correct move.');
    }
    puzzle = {
      title: text(input.puzzle.title, 'Puzzle heading', 180),
      explanation: text(input.puzzle.explanation, 'Puzzle question', 2000),
      exercise: input.puzzle.exercise,
    };
  }
  return {
    title: text(input.title, 'Headline', 160, { required: true }),
    subtitle: text(input.subtitle, 'Introduction', 600),
    primaryLabel: text(input.primaryLabel, 'Main button text', 60, { required: true }),
    primaryTarget: target(input.primaryTarget ?? 'store', 'Main button'),
    secondaryLabel: text(input.secondaryLabel, 'Second button text', 60),
    secondaryTarget: target(input.secondaryTarget ?? 'signup', 'Second button'),
    showPuzzle,
    puzzle,
  };
}
