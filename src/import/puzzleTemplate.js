/*
 * The single specification for puzzle import, like template.js for books. The parser (puzzleText.js),
 * the downloadable files and the reference in the Studio all read from here.
 */
import { DEFAULT_CATALOG } from '../puzzles/themes.js';

export const PUZZLE_TEMPLATE_VERSION = '1.0';
export const PUZZLE_TEMPLATE_HEADER = `TEMPLATE: Chess Arena Puzzle Template ${PUZZLE_TEMPLATE_VERSION}`;

export const PACK_LABELS = ['AUTHOR', 'DESCRIPTION', 'LANGUAGE', 'CATEGORY', 'ELO', 'SOURCE'];
export const PUZZLE_LABELS = ['CATEGORY', 'ELO', 'POSITION', 'OPPONENT PLAYS', 'QUESTION', 'CORRECT MOVES', 'CORRECT FEEDBACK', 'WRONG MOVES', 'WRONG FEEDBACK', 'LINE', 'HINT', 'EXPLANATION', 'NOTE', 'ARROWS', 'CIRCLES', 'SOLUTION ARROWS', 'SOLUTION CIRCLES', 'SOURCE'];
export const PUZZLE_ALIASES = {
  'CORRECT MOVE': 'CORRECT MOVES', ANSWER: 'CORRECT MOVES', 'WRONG MOVE': 'WRONG MOVES', CONTINUATION: 'LINE', MOVES: 'LINE', SOLUTION: 'EXPLANATION', WHY: 'EXPLANATION',
  REMEMBER: 'NOTE', NOTES: 'NOTE', CATEGORIES: 'CATEGORY', THEME: 'CATEGORY', RATING: 'ELO', LEVEL: 'ELO', 'LAST MOVE': 'OPPONENT PLAYS', FEN: 'POSITION', BOARD: 'POSITION',
  'INCORRECT FEEDBACK': 'WRONG FEEDBACK', CREDIT: 'SOURCE', EXERCISE: 'PUZZLE', BOOK: 'PACK',
};

/** The reference, with the site's own categories in it. */
export const puzzleSyntax = catalog => [
  {
    title: 'The shortest possible puzzle',
    items: [
      { label: 'Four lines are enough', use: '"## PUZZLE: A quick fork", then "CATEGORY: Forks", "ELO: 300-400", "POSITION: …" and "CORRECT MOVES: Nc7". Everything else below is optional and makes the puzzle better.' },
      { label: 'What happens when you import', use: 'Every move is replayed on a real board. If something is wrong you see the line number and what to change, and nothing is saved until the file is clean. Then you can try every puzzle yourself before you add the pack.' },
      { label: 'Importing the same file again', use: 'Safe. A puzzle with the same position and first move is updated, not added twice, so you can correct a file and import it again. Players keep their results.' },
    ],
  },
  {
    title: 'How the file works',
    items: [
      { label: 'TEMPLATE: line', use: `Keep the first line exactly as it is ("${PUZZLE_TEMPLATE_HEADER}").` },
      { label: 'Labels', use: 'A label is a word in CAPITALS at the start of a line, followed by a colon, e.g. "HINT:". Only capitals count: "Hint:" is ordinary text.' },
      { label: 'One line or several', use: 'CATEGORY, ELO, POSITION, OPPONENT PLAYS and the arrows and circles take their value on the same line. QUESTION, EXPLANATION, NOTE, HINT, LINE and the move lists can continue on the lines below.' },
      { label: '%% comment', use: 'Lines starting with %% are notes for yourself. They are not imported.' },
      { label: 'Limits', use: 'At most 2000 puzzles in one file.' },
    ],
  },
  {
    title: 'The pack (top of the file)',
    items: [
      { label: '# PACK: title', use: 'A name for this group of puzzles. Players do not see packs; you use them in the Studio to hide, download or delete a group at once.' },
      { label: 'AUTHOR: / DESCRIPTION:', use: 'Optional, for you and other admins.' },
      { label: 'LANGUAGE:', use: 'English or Arabic: the language of the texts in this file. Leave it out for English. See "Two languages" to write both.' },
      { label: 'CATEGORY: and ELO: under PACK', use: 'Used for every puzzle in the file that does not have its own. Handy for a file that is all "Forks" for "300-400".' },
      { label: 'SOURCE:', use: 'Optional. Where the puzzles come from. Shown in small text after a puzzle is solved.' },
    ],
  },
  {
    title: 'A puzzle',
    items: [
      { label: '## PUZZLE: title', use: 'Starts a puzzle. The title is shown to the player before they solve it, so do not give the answer away. It may be empty.' },
      { label: 'CATEGORY:', use: 'One to four categories, separated by commas, from the list below. The first one is the main idea.' },
      { label: 'ELO: 300-400', use: 'Who this puzzle is for. A range ("300-400"), one number ("350", read as 300-400) or a minimum ("2000+"). Players meet puzzles near their own rating, so this decides who sees it. See "Choosing the Elo".' },
      { label: 'POSITION:', use: 'Required. The board before the answer. See "Positions". The side to move is the player’s side.' },
      { label: 'OPPONENT PLAYS: Nxe5', use: 'Optional. One move by the opponent, played on the board when the puzzle opens, so the player sees what just happened. Then POSITION is the board before that move, with the opponent to move.' },
      { label: 'QUESTION:', use: 'Optional. What you ask, e.g. "Black just took the knight. Was it safe?". Left out, the player reads "Find the best move".' },
      { label: 'CORRECT MOVES:', use: 'The answer for a one-move puzzle: "Nc7+", or several accepted moves, "Nc7+, Qe8". To answer each with its own message, write one per line: "- Nc7+: The knight attacks king and rook."' },
      { label: 'LINE:', use: 'The answer when it takes more than one move: "1. Nc7+ {Fork!} Kd8 2. Nxa8". The player finds their own moves; the opponent’s replies are played automatically. Text in {braces} after a move is shown when that move is played. The line must start with the player’s move and should end with the player’s move. Number the moves any way you like, or not at all.' },
      { label: 'WRONG MOVES:', use: 'Tempting mistakes with the reason each fails, one per line: "- Nxe5: The queen on d8 takes back." The player loses the puzzle but learns why. This is where a puzzle becomes a lesson.' },
      { label: 'WRONG FEEDBACK:', use: 'Message for every other wrong move.' },
      { label: 'HINT:', use: 'Offered behind "Show a hint". Solving with a hint counts as a draw.' },
      { label: 'EXPLANATION:', use: 'Shown after the puzzle is solved: why it works. Blank line = new paragraph. **bold**, *italic* and "- " lists work.' },
      { label: 'NOTE:', use: 'One sentence to remember, shown on its own after the explanation, e.g. "Before you take, count the defenders."' },
      { label: 'SOURCE:', use: 'Optional. The game or book this puzzle comes from.' },
    ],
  },
  {
    title: 'Categories you can write',
    items: catalog.themes.map(theme => ({ label: theme.name, use: `${theme.use || theme.about || theme.name}${theme.names?.length ? ` Also accepted: ${theme.names.slice(0, 4).join(', ')}.` : ''}` })),
  },
  {
    title: 'Choosing the Elo',
    items: [
      { label: '100-400', use: 'Knows how the pieces move. Take a free piece, checkmate in one with few pieces on the board.' },
      { label: '400-800', use: 'One clear idea, one move: a simple fork, a pin, a back rank mate.' },
      { label: '800-1200', use: 'Two moves, or one idea hidden among several pieces. Checkmate in two with checks.' },
      { label: '1200-1600', use: 'Two or three moves with a small surprise: a sacrifice, a defender that must be removed first.' },
      { label: '1600-2000', use: 'Three moves or more, or a quiet move in the middle of an attack.' },
      { label: '2000+', use: 'Long lines, hard defence, precise endgames.' },
      { label: 'It corrects itself a little', use: 'Each puzzle has its own rating inside your range. It rises when players fail and falls when they solve, but never leaves the range you wrote.' },
    ],
  },
  {
    title: 'Positions: four ways to write one',
    items: [
      { label: 'White: Kg1, Nd5, f2; Black: Ke8, Ra8', use: 'List the pieces. K Q R B N = king, queen, rook, bishop, knight; a square on its own (f2) is a pawn. Separate the sides with ";". White moves first unless you add "; Black to move".' },
      { label: 'After 1. e4 e5 2. Nf3', use: 'The position after these moves from the start of a game.' },
      { label: 'A FEN', use: 'One line copied from any chess program or website ("Copy FEN").' },
      { label: 'Start', use: 'The normal starting position.' },
    ],
  },
  {
    title: 'Arrows and circles',
    items: [
      { label: 'SOLUTION ARROWS: c7-a8, c7-e8 red', use: 'Drawn when the puzzle is solved, next to your explanation. Two squares joined by "-", an optional colour, separated by commas.' },
      { label: 'SOLUTION CIRCLES: a8, e8 red', use: 'Circles on squares, drawn when the puzzle is solved.' },
      { label: 'ARROWS: / CIRCLES:', use: 'The same, but visible from the start, before the player answers. Use them to point at something ("this bishop is attacked"), not to show the answer.' },
      { label: '{[%cal Gc7a8,Gc7e8] [%csl Ra8]}', use: 'Inside a {comment} in LINE, or in the message of a right or wrong move: drawn at exactly that moment. [%cal …] draws arrows and [%csl …] circles. Each item is a colour letter, G green, R red, B blue, Y yellow, then the squares. "- Nxe5: The queen takes back. [%cal Rd8e5]" shows the punishment on the board.' },
      { label: 'Colours', use: 'green (the default), red, blue, yellow. A good habit: green for your idea, red for danger, blue for help from another piece.' },
    ],
  },
  {
    title: 'Two languages in one file',
    items: [
      { label: 'English || العربية', use: 'In any text (title, question, hint, explanation, note, move messages and {comments}) write the English, then ||, then the Arabic. Each player sees their own language. Moves, positions and arrows are written once.' },
      { label: 'Only one language', use: 'Fine too. Set LANGUAGE: at the top. Everyone can still play the puzzle; players of that language get it first.' },
    ],
  },
  {
    title: 'What makes a good puzzle',
    items: [
      { label: 'One answer', use: 'If two moves win equally, list both in CORRECT MOVES. A player who finds a good move and is told "wrong" stops trusting puzzles.' },
      { label: 'Explain the mistake', use: 'Add at least one tempting WRONG MOVE with its reason and an arrow. People remember why they were wrong.' },
      { label: 'Stop when it is clear', use: 'End the LINE when the win is obvious. Nobody needs to play out an extra queen.' },
      { label: 'Writing with an AI assistant', use: 'Give it this whole file and say: "Write 10 puzzles for 600-800 Elo in this format." Then import. Illegal moves and wrong checkmates are found for you, but an AI can still call a weak move the best one, so try each puzzle in the preview before adding the pack.' },
    ],
  },
  {
    title: 'What is checked for you',
    items: [
      { label: 'Moves', use: 'Every move must be legal in its position, right and wrong ones included.' },
      { label: 'Checkmates', use: '"Checkmate in one" must be checkmate on the first move, "Checkmate in two" on the second, "Longer checkmates" on the third or later.' },
      { label: 'Double check', use: 'Double check puzzles must contain a move that checks with two pieces.' },
      { label: 'Twins', use: 'The same puzzle twice in one file is reported.' },
    ],
  },
  { title: 'Other names the importer accepts', items: Object.entries(PUZZLE_ALIASES).map(([name, label]) => ({ label: `${name}:`, use: `Same as ${label}:` })) },
];

function wrap(text, width, indent) {
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    if (line && (line + ' ' + word).length > width) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.map((l, i) => (i ? indent : '') + l);
}
const RULE = '%% ================================================================';
const reference = catalog => [
  RULE, '%% HOW TO WRITE PUZZLES: the complete guide', RULE,
  '%% Lines starting with %% are notes for you. They are not imported, so you can keep', '%% this guide in your file or delete it.',
  ...puzzleSyntax(catalog).flatMap(group => ['%%', `%% ---- ${group.title.toUpperCase()} ----`, ...group.items.flatMap(item => [`%% ${item.label}`, ...wrap(item.use, 84, '%%     ').map((l, i) => (i ? l : `%%     ${l}`))])]),
  '%%', RULE, '%% The puzzles start here. Replace these with yours.', RULE,
].join('\n');

const PUZZLES = `# PACK: My first puzzles
AUTHOR: Your name
DESCRIPTION: Who this pack is for.
LANGUAGE: English
%% These two lines are used by every puzzle below that has no CATEGORY or ELO of its own.
CATEGORY: Forks
ELO: 300-400

%% 1) The shortest puzzle: a position and a move.
## PUZZLE: Two for one
POSITION: White: Kg1, Nd5; Black: Ke8, Ra8
CORRECT MOVES: Nc7+

%% 2) The same kind of puzzle with everything a player can learn from.
## PUZZLE: A knight with a plan || حصان لديه خطة
CATEGORY: Forks
ELO: 400-550
POSITION: White: Kg1, Nb5, f2, g2, h2; Black: Ke8, Ra8, d6, f7, g7, h7
QUESTION: White has one very good jump. Find it. || للأبيض قفزة ممتازة واحدة. اعثر عليها.
LINE: 1. Nc7+ {Check, and the rook on a8 is attacked too. || كش، والرخ في a8 مهدد أيضًا. [%cal Rc7e8,Rc7a8]} Kd7 2. Nxa8 {The king had to move, so the rook is yours. || اضطر الملك إلى التحرك، فالرخ لك.}
WRONG MOVES:
- Nxd6+: It wins a pawn, but a rook is worth five. || تكسب بيدقًا، لكن الرخ يساوي خمسة. [%cal Bb5c7]
WRONG FEEDBACK: Look at every square the knight can reach. || انظر إلى كل مربع يصل إليه الحصان.
HINT: Which jump gives check? || أي قفزة تعطي كشًا؟
EXPLANATION:
A knight attacks two pieces at once, and one of them is the king. || الحصان يهاجم قطعتين معًا، وإحداهما الملك.
NOTE: Look for checks first: the king must always answer. || ابحث عن الكش أولًا: على الملك أن يرد دائمًا.
SOLUTION CIRCLES: a8
SOURCE: Written for this template
`;

/** Example puzzles, all sound, one of each kind of feature. */
const EXAMPLE = `# PACK: Example pack
AUTHOR: Chess Arena
DESCRIPTION: One puzzle of each kind, to copy from.
LANGUAGE: English

%% ---- A one-move answer, a message for a tempting mistake, arrows when solved ----
## PUZZLE: Two for one || اثنان بضربة واحدة
CATEGORY: Forks
ELO: 300-400
POSITION: White: Kg1, Nd5, f2, g2, h2; Black: Ke8, Ra8, a7, f7, g7, h7
QUESTION: The knight can attack two pieces at once. Where? || يستطيع الحصان مهاجمة قطعتين معًا. أين؟
CORRECT MOVES:
- Nc7+: Check, and the rook is next. || كش، والرخ هو التالي. [%cal Gc7e8,Gc7a8]
WRONG MOVES:
- Nf6+: Check, but the pawn on g7 simply takes the knight. || كش، لكن البيدق في g7 يأخذ الحصان ببساطة. [%cal Rg7f6]
HINT: Look for a check that also looks at the corner. || ابحث عن كش ينظر أيضًا إلى الزاوية.
EXPLANATION: The king must move, and the rook on a8 falls. || يجب أن يتحرك الملك، فيسقط الرخ في a8.
NOTE: Knights love squares where they attack two things at once. || يحب الحصان المربعات التي يهاجم منها هدفين معًا.
SOLUTION ARROWS: c7-e8 red, c7-a8 red
SOLUTION CIRCLES: c7

%% ---- Checkmate in one ----
## PUZZLE: No way out || لا مخرج
CATEGORY: Checkmate in one, Back rank
ELO: 300-400
POSITION: White: Kg1, Rd1, f2, g2, h2; Black: Kg8, a7, f7, g7, h7
CORRECT MOVES: Rd8#
WRONG FEEDBACK: The black king is stuck behind its own pawns. Use that. || الملك الأسود عالق خلف بيادقه. استغل ذلك.
EXPLANATION: The pawns on f7, g7 and h7 that should protect the king are its prison. || البيادق في f7 وg7 وh7 التي يفترض أن تحمي الملك أصبحت سجنه.
NOTE: Give your own king a little window, with h3 or h6, before it is too late. || افتح لملكك نافذة صغيرة بـ h3 أو h6 قبل فوات الأوان.
SOLUTION CIRCLES: f7 red, g7 red, h7 red

%% ---- Two moves: LINE with the opponent's reply, comments and drawings in the comments ----
## PUZZLE: The ladder || السلّم
CATEGORY: Checkmate in two
ELO: 400-500
POSITION: White: Kg1, Ra6, Rb1; Black: Kg7
QUESTION: Checkmate in two. Let the rooks climb. || كش مات في نقلتين. دع الرخين يصعدان.
LINE: 1. Rb7+ {The king must step back to its last rank. || على الملك أن يتراجع إلى صفه الأخير. [%cal Gb7g7,Ba6g6]} Kg8 2. Ra8# {One rook holds the seventh rank, the other checks on the eighth. || رخ يغلق الصف السابع والآخر يعطي الكش على الثامن. [%cal Ga8g8,Bb7g7]}
EXPLANATION: Two rooks on neighbouring ranks push a king to the edge without any help. || رخان على صفين متجاورين يدفعان الملك إلى الحافة دون مساعدة.

%% ---- A position from an opening, and the opponent's last move shown first ----
## PUZZLE: Was that a mistake? || هل كان ذلك خطأ؟
CATEGORY: Opening traps, Checkmate in one
ELO: 350-450
POSITION: After 1. e4 e5 2. Bc4 Nc6 3. Qh5
OPPONENT PLAYS: Nf6
QUESTION: Black attacked your queen and forgot something. || هاجم الأسود وزيرك ونسي شيئًا.
CORRECT MOVES: Qxf7#
WRONG MOVES:
- Qxe5+: The knight on c6 takes the queen. || الحصان في c6 يأخذ الوزير. [%cal Rc6e5]
EXPLANATION: The bishop on c4 protects the queen, so the king cannot take it. || الفيل في c4 يحمي الوزير، فلا يستطيع الملك أخذه.
NOTE: Early in the game f7 is the weakest square: only the king guards it. || في بداية المباراة f7 هو أضعف مربع: لا يحرسه إلا الملك.
SOLUTION ARROWS: c4-f7 blue

%% ---- Black to play ----
## PUZZLE: The long diagonal || القطر الطويل
CATEGORY: Skewers
ELO: 600-700
POSITION: White: Kd4, Rb2, g2; Black: Kg8, Bd8, g7; Black to move
QUESTION: The king and the rook stand on the same line. || الملك والرخ على خط واحد.
%% When Black starts, number the first move 1... or leave all numbers out.
LINE: 1... Bf6+ {Check. The king must step aside. || كش. على الملك أن يبتعد. [%cal Gf6d4,Rd4b2]} 2. Kd3 Bxb2
EXPLANATION: A skewer is a pin turned around: the bigger piece stands in front. || السيخ هو تثبيت معكوس: القطعة الأكبر تقف في الأمام.

%% ---- A FEN copied from another program ----
## PUZZLE: One step from a queen || خطوة واحدة نحو الوزير
CATEGORY: Pawns that promote, Endgames
ELO: 300-400
POSITION: 8/2P5/8/8/8/6k1/8/K7 w - - 0 47
CORRECT MOVES: c8=Q
WRONG MOVES:
- c8=N: You may, but a queen wins and a knight does not. || مسموح، لكن الوزير يفوز والحصان لا.
EXPLANATION: A pawn on the last rank may become a queen, rook, bishop or knight. Almost always, choose the queen. || البيدق في الصف الأخير يصبح وزيرًا أو رخًا أو فيلًا أو حصانًا. اختر الوزير دائمًا تقريبًا.
`;
/** The template to download. Its two puzzles are in a category the site has. */
export const puzzleTemplateText = (catalog = DEFAULT_CATALOG) => `${PUZZLE_TEMPLATE_HEADER}\n${reference(catalog)}\n\n${PUZZLES}`;
export const PUZZLE_EXAMPLE_TEXT = `${PUZZLE_TEMPLATE_HEADER}\n%% Example puzzles. The full guide is at the top of the template file.\n\n${EXAMPLE}`;
