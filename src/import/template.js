/*
 * The single specification for text book import.
 * The parser (bookText.js), the downloadable files, and the in-app reference all read from here.
 */
export const TEMPLATE_VERSION = '1.3';
export const TEMPLATE_HEADER = `TEMPLATE: Chess Arena Book Template ${TEMPLATE_VERSION}`;

/** Labels that start a step inside a lesson, with the labels each step accepts. */
export const STEP_LABELS = {
  TEXT: ['TITLE'],
  MOVES: ['TITLE', 'START', 'PLAYER', 'EXPLANATION', 'ARROWS', 'CIRCLES'],
  BOARD: ['TITLE', 'PLAYER', 'EXPLANATION', 'ARROWS', 'CIRCLES'],
  EXERCISE: ['TITLE', 'POSITION', 'QUESTION', 'CORRECT MOVES', 'CORRECT FEEDBACK', 'WRONG MOVES', 'WRONG FEEDBACK', 'LINE', 'HINT', 'SOLUTION', 'RETRY', 'CONTINUE'],
  QUIZ: ['TITLE', 'POSITION', 'QUESTION', 'OPTIONS', 'CORRECT ANSWER', 'EXPLANATION', 'WRONG FEEDBACK', 'OPTION FEEDBACK', 'HINT', 'CONTINUE'],
  IMAGE: ['TITLE', 'EXPLANATION'],
  VIDEO: ['TITLE', 'EXPLANATION'],
  CONTINUE: [],
};
export const STRUCTURE_LABELS = ['BOOK', 'CHAPTER', 'LESSON', 'SECTION'];
export const BOOK_LABELS = ['AUTHOR', 'DESCRIPTION', 'CATEGORY', 'LEVEL', 'LANGUAGE', 'PRICE', 'HOURS', 'LEARN'];
export const LESSON_LABELS = ['INTRO'];
export const OTHER_LABELS = ['TEMPLATE'];
/** Friendly alternatives authors naturally write. */
export const LABEL_ALIASES = {
  CONTENT: 'TEXT', PARAGRAPH: 'TEXT', 'CORRECT MOVE': 'CORRECT MOVES', 'WRONG MOVE': 'WRONG MOVES', CONTINUATION: 'LINE',
  'CORRECT ANSWERS': 'CORRECT ANSWER', ANSWER: 'CORRECT ANSWER', ANSWERS: 'CORRECT ANSWER', FROM: 'START', CAPTION: 'EXPLANATION',
  DIAGRAM: 'BOARD', PUZZLE: 'EXERCISE', 'INCORRECT FEEDBACK': 'WRONG FEEDBACK', OBJECTIVES: 'LEARN', 'WHAT YOU WILL LEARN': 'LEARN', SUBSECTION: 'SECTION',
};

export const SYNTAX = [
  {
    title: 'How the file works',
    items: [
      { label: 'TEMPLATE: line', use: `Keep the first line exactly as it is ("${TEMPLATE_HEADER}"). It tells the importer which version of the template you wrote.` },
      { label: 'Labels', use: 'A label is a word in CAPITALS at the start of a line, followed by a colon, e.g. "QUESTION:". Only capitals count: "Question:" in normal case is ordinary text.' },
      { label: 'Steps', use: 'A lesson is a list of steps, shown to the student one after another. A step starts with its label (TEXT, MOVES, BOARD, EXERCISE, QUIZ, IMAGE, VIDEO, CONTINUE). The step’s options follow on the next lines, in any order, until the next step begins.' },
      { label: 'One line or several', use: 'TITLE, POSITION, START, PLAYER, RETRY, CORRECT ANSWER, ARROWS, CIRCLES and the book details take their value on the same line. TEXT, DESCRIPTION, EXPLANATION, QUESTION, HINT, SOLUTION, LINE, CONTINUE and the lists can also continue on the lines below. Text written under a BOARD, IMAGE or VIDEO is shown with it.' },
      { label: 'Checking', use: 'Every move, position and answer is checked when you import. Each problem is listed with its line number, and nothing is created until the file is clean.' },
      { label: 'Limits', use: 'A lesson can have at most 200 steps. Split longer lessons in two.' },
    ],
  },
  {
    title: 'Structure',
    items: [
      { label: '# BOOK: title', use: 'First line of the book (after TEMPLATE). One per file.' },
      { label: '## CHAPTER: title', use: 'Starts a chapter. Chapters hold lessons only.' },
      { label: '### LESSON: title', use: 'Starts a lesson. Text written straight under it becomes the lesson introduction.' },
      { label: 'INTRO:', use: 'Optional. Another way to write the lesson introduction.' },
      { label: '#### SECTION: title', use: 'A sub-heading inside a lesson. Text under it becomes its own step.' },
      { label: '%% comment', use: 'Lines starting with %% are notes for yourself and are not imported.' },
    ],
  },
  {
    title: 'Book information (under BOOK, before the first chapter)',
    items: [
      { label: 'AUTHOR:', use: 'Name as it appears on the cover.' },
      { label: 'DESCRIPTION:', use: 'One or more paragraphs for the book page.' },
      { label: 'CATEGORY:', use: 'Openings, Middlegame, Tactics, Strategy, Endgames, or your own. Several are allowed, separated by commas.' },
      { label: 'LEVEL:', use: 'Beginner, Intermediate or Advanced.' },
      { label: 'LANGUAGE:', use: 'English or Arabic.' },
      { label: 'PRICE:', use: 'A number in USD. 0 or empty means free.' },
      { label: 'HOURS:', use: 'Optional. Honest hours to finish the book, e.g. 6 or 2.5: reading, playing every line, exercises and quizzes, plus some review. The importer works out its own estimate and warns you when yours is far off.' },
      { label: 'LEARN:', use: 'What students will learn — one "- item" per line.' },
    ],
  },
  {
    title: 'Lesson steps',
    items: [
      { label: 'TEXT:', use: 'Explanation text. Blank line = new paragraph. **bold**, *italic*, "- " bullets, "1) " numbered lists, "#### " sub-headings.' },
      { label: 'MOVES:', use: 'Moves in normal notation (SAN/PGN). {comments} after a move become notes on that move; (parentheses) are variations. Options: START: (the position to start from; the normal start if left out), PLAYER: (White/Black — the student plays that side, the other side moves automatically), TITLE:, EXPLANATION:, ARROWS:, CIRCLES: (see "Arrows and circles").' },
      { label: 'BOARD: position', use: 'Shows a position with text. Text under it (or EXPLANATION) is shown beside the board. Options: TITLE:, PLAYER: (White/Black: the side shown at the bottom; by default the side to move), ARROWS:, CIRCLES: (see "Arrows and circles").' },
      { label: 'EXERCISE:', use: 'The student finds a move. See "Exercises" below.' },
      { label: 'QUIZ:', use: 'A multiple-choice question. See "Quizzes" below.' },
      { label: 'IMAGE: https://… / VIDEO: https://youtu.be/…', use: 'An image by link, or a video on YouTube. Text under it is the caption.' },
      { label: 'CONTINUE:', use: 'Text that follows an exercise or quiz, shown as the next step.' },
      { label: 'TITLE:', use: 'Heading for the step that follows (or the step it is inside).' },
    ],
  },
  {
    title: 'Positions — you never write FEN unless you want to',
    items: [
      { label: 'After 3...Bc5', use: 'The position after that move in an earlier MOVES block: first this lesson is searched, then the chapter, then the whole book. If the move appears more than once, write the full sequence instead. 3. Bc4 is White’s move, 3...Bc5 Black’s.' },
      { label: 'After 1. e4 e5 2. Nf3', use: 'Several moves are played from the starting position.' },
      { label: 'Start', use: 'The normal starting position.' },
      { label: 'White: Ke1, e4; Black: Ke8', use: 'Set up the board yourself: only the pieces you list are placed. K Q R B N = king, queen, rook, bishop, knight; a square on its own (e4) is a pawn. You may also write words: "White: King g1, Rook d1, Pawns f2 g2 h2". Separate the sides with ";". A side can be left out or written "Black: none".' },
      { label: 'Black to move', use: 'Add it to a set-up ("White: Ra1; Black: Kh8; Black to move"). Without it White moves first, unless only Black has pieces.' },
      { label: 'Board above', use: 'The position of the last BOARD in this lesson. Use it in POSITION: so the student studies a board and then solves it, without repeating the set-up.' },
      { label: 'Empty board', use: 'A board with no pieces at all, to show the squares, files and ranks.' },
      { label: 'A FEN', use: 'Any FEN, for endgames or composed positions.' },
    ],
  },
  {
    title: 'Arrows and circles — draw on the board to explain',
    items: [
      { label: 'ARROWS: e2-e4, g1-f3 red', use: 'Under a BOARD or MOVES. Each arrow is two squares joined by "-", separated by commas. Add a colour after an arrow, or leave it green.' },
      { label: 'CIRCLES: e4, f7 red', use: 'Under a BOARD or MOVES. Circles one or more squares, separated by commas, each with an optional colour.' },
      { label: 'Colours', use: 'green (the default), red, blue and yellow. A habit that helps students: green for good ideas, red for threats and weaknesses, blue and yellow for anything else.' },
      { label: 'On MOVES', use: 'ARROWS and CIRCLES on a MOVES block are shown on the starting position, before the first move. When the student plays the first move they disappear.' },
      { label: '{[%cal Gc4f7] [%csl Rf7]}', use: 'Drawings after a particular move go inside that move’s {comment}, written as on Lichess: [%cal …] for arrows and [%csl …] for circles. Each item is a colour letter — G green, R red, B blue, Y yellow — then the squares: "Gc4f7" is a green arrow from c4 to f7, "Rf7" a red circle on f7. Several items are separated by commas: [%cal Gc4f7,Rd8h4]. The tags are not shown in the note text. PGN exported from a Lichess study already contains them.' },
      { label: 'In the Studio', use: 'You can also draw after importing: open the step, choose the "Arrows & circles" tab, then right-click a square for a circle or right-drag for an arrow (Shift = red, Alt = blue, Shift+Alt = yellow).' },
    ],
  },
  {
    title: 'Plan boards — show the plan with arrows',
    items: [
      { label: 'What it is', use: 'Whenever a lesson explains a plan (where the pieces should go, which pawn to push, what to attack), the plan paragraph is followed by a BOARD that shows the position the plan starts from, with arrows. The board has no moves: the student reads the plan and sees it drawn on the position.' },
      { label: 'Same page', use: 'The board must be on the same page as the plan paragraph. Do not write the paragraph as a TEXT block followed by a separate BOARD: write one BOARD and put the whole paragraph (strengths, the opponent’s chances and "Your plan:") under EXPLANATION:. The student then reads the plan with the arrows beside it.' },
      { label: 'The plan paragraph', use: 'Plain words: your strengths, the opponent’s chances, and then "Your plan:" with the general idea and the concrete steps in order (for example: develop the bishop, castle, put a rook on the open file).' },
      { label: 'The board', use: 'BOARD: with the position the plan starts from (no moves), TITLE: The plan on the board, PLAYER: the side the plan is for, ARROWS: one arrow per step, CIRCLES: for the squares that matter, and EXPLANATION: the plan paragraph, then one or two sentences that name each arrow.' },
      { label: 'Arrow colours', use: 'Green: your own plan, one arrow from where the piece stands now to where it should go (a piece with two steps gets two arrows, the second starting where the first ends). Red: the opponent’s idea or a target. Blue: a later step or an alternative. Use three to five arrows; more than that is hard to read.' },
      { label: 'Circles', use: 'CIRCLES: marks the squares that matter: a weak pawn or the enemy king in red, a pawn or square you want to keep in green.' },
      { label: 'Plan inside a MOVES block', use: 'If the plan is written in the EXPLANATION of a MOVES block, keep it there and draw the arrows after the last move with [%cal ...] and [%csl ...] in that move’s {comment}, so the arrows appear on the same page when the student plays the last move.' },
      { label: 'Check it', use: 'Every arrow must start on a piece of the right side (or where the previous arrow ended). Do not draw arrows for moves that are impossible or lose material.' },
    ],
  },
  {
    title: 'Set-up boards — any pieces, kings optional',
    items: [
      { label: 'BOARD: White: e2', use: 'A board with a single white pawn. Kings are not required: lessons about one piece, the squares or a simple pattern can show only what matters.' },
      { label: 'Without kings', use: 'Pieces move by the normal rules. A side without a king can never be in check. Use both kings when check or checkmate matters.' },
      { label: 'Only one side', use: 'If one side has no pieces at all, it simply skips its turn, so "START: White: e2" followed by "1. e4 2. e5 3. e6" walks one pawn up the board. Number the moves 1. 2. 3. as usual.' },
      { label: 'Not allowed', use: 'Two kings of the same colour, two pieces on one square, or a pawn on the first or last rank (it would have promoted).' },
      { label: 'Works everywhere', use: 'BOARD:, START: (for MOVES), and POSITION: (for EXERCISE and QUIZ) all accept a set-up.' },
    ],
  },
  {
    title: 'Exercises',
    items: [
      { label: 'POSITION:', use: 'Required. Any position (see "Positions"): After a move, a set-up, a FEN, Start, or Board above. The side to move is the student’s side, so write "Black to move" in a set-up for a Black exercise.' },
      { label: 'QUESTION:', use: 'What you ask the student.' },
      { label: 'CORRECT MOVES:', use: 'One or more accepted moves: "c3, O-O" or "- c3: message for this move".' },
      { label: 'CORRECT FEEDBACK:', use: 'Message for correct moves that have no message of their own.' },
      { label: 'WRONG MOVES:', use: 'Specific mistakes, each with its own message: "- Ng5: why it fails".' },
      { label: 'WRONG FEEDBACK:', use: 'Message for any other wrong move.' },
      { label: 'LINE:', use: 'Continue after the answer: "4. c3 Nf6 5. d4". The student plays their side; replies are automatic. {comments} become messages.' },
      { label: 'RETRY:', use: '"Allow another attempt" (unlimited), "Reveal the answer after 2 tries", or "No retry" (answer shown after the first mistake).' },
      { label: 'HINT:', use: 'Offered behind a "Show a hint" button.' },
      { label: 'SOLUTION:', use: 'Shown once the exercise is solved. EXPLANATION: is accepted instead.' },
      { label: 'CONTINUE:', use: 'Text shown as the next step, after the exercise.' },
    ],
  },
  {
    title: 'Quizzes',
    items: [
      { label: 'QUESTION:', use: 'The question.' },
      { label: 'OPTIONS:', use: 'One answer per line: "A. Knight to f3".' },
      { label: 'CORRECT ANSWER:', use: 'The letter, or several letters ("A, C") for "choose all that apply".' },
      { label: 'EXPLANATION:', use: 'Shown after the correct answer.' },
      { label: 'OPTION FEEDBACK:', use: 'Messages for specific wrong answers: "- B: why not".' },
      { label: 'WRONG FEEDBACK:', use: 'Message for other wrong answers.' },
      { label: 'HINT:', use: 'Offered behind a "Show a hint" button.' },
      { label: 'CONTINUE:', use: 'Text shown as the next step, after the quiz.' },
      { label: 'POSITION:', use: 'Optional. Leave it out for a question without a board, or give any position (see "Positions") to show a board with the question.' },
    ],
  },
  {
    title: 'Writing a professional book — the checklist',
    items: [
      { label: 'A board for every position question', use: 'Any QUIZ that asks about a position must have POSITION:, so the board appears with the question. Never write “above”, “the last exercise” or “the board”: the student may not see that board. The importer warns about this.' },
      { label: 'Spread the correct answers', use: 'Do not make A (or any one letter) the right answer every time. Mix A, B, C and D. The importer warns when one letter is the answer to more than 60% of the quizzes.' },
      { label: 'A verdict on every line', use: 'Start the EXPLANATION of every MOVES block with who stands better and why: “The position is equal”, “White is slightly better”, “Black is winning”, then the reason. Check the verdict with an engine; never guess.' },
      { label: 'Check every position with an engine', use: 'Run every MOVES line and every exercise through an engine before you publish. CORRECT MOVES should be the engine’s top choices, and every WRONG MOVE clearly worse. Do not list a move as wrong if the engine rates it well.' },
      { label: 'Exercises that cannot be guessed', use: 'Give every exercise two or three plausible WRONG MOVES, each with the reason it fails, and a HINT that does not give the move away.' },
      { label: 'Every move gets a note', use: 'Put a short {comment} on every move of a MOVES line: what it does and why. The same move in the same position gets the same note everywhere in the book.' },
      { label: 'Show, then say', use: 'Explain nothing with words alone. A board comes first, the text points at it. Titles, summaries and LEARN items use plain words, never move notation.' },
      { label: 'Honest levels and length', use: 'LEVEL must match the hardest lesson in the book. A professional book is as long as its subject needs: cover every important line, then end each chapter with practice and the book with a test where every question has its own board.' },
    ],
  },
  {
    title: 'Other names the importer accepts',
    items: Object.entries(LABEL_ALIASES).map(([name, label]) => ({ label: `${name}:`, use: `Same as ${label}:` })),
  },
];

/** The whole reference as %% notes, so the downloaded template explains everything on its own. */
function wrap(text, width, indent) {
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    if (line && (line + ' ' + word).length > width) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.map((l, i) => (i ? indent : '') + l);
}
export const REFERENCE_TEXT = [
  '%% ================================================================',
  '%% HOW TO WRITE A BOOK — the complete reference',
  '%% ================================================================',
  '%% Lines starting with %% are notes for you. They are not imported, so you can',
  '%% keep this reference in your file or delete it.',
  ...SYNTAX.flatMap(group => [
    '%%',
    `%% ---- ${group.title.toUpperCase()} ----`,
    ...group.items.flatMap(item => wrap(item.use, 88, '%%     ').map((l, i) => (i ? l : `%% ${item.label}\n%%     ${l}`))),
  ]),
  '%%',
  '%% ================================================================',
  '%% Below is a book outline that uses every feature. Replace the text with yours.',
  '%% ================================================================',
].join('\n');

export const TEMPLATE_TEXT = `${TEMPLATE_HEADER}
${REFERENCE_TEXT}

# BOOK: Your book title
AUTHOR: Your name
DESCRIPTION:
Who is this book for, and what will they be able to do after reading it?

A second paragraph is fine too.
CATEGORY: Openings
LEVEL: Beginner
LANGUAGE: English
PRICE: 0
HOURS: 4
LEARN:
- First thing students will learn
- Second thing students will learn

## CHAPTER: First chapter title

### LESSON: First lesson title
A short introduction to the lesson.

TEXT:
Write your explanation here. Leave a blank line between paragraphs.

Use **bold**, *italic*, and lists:
- a bullet point
1) a numbered point

#### SECTION: A sub-heading
Text under a SECTION becomes its own step with this heading.

TITLE: The main line
MOVES:
1. e4 e5 2. Nf3 Nc6 {A comment after a move becomes a note on that move.}
(2... d6 {A variation in brackets is shown as an extra line.})
3. Bc4 {[%cal Gc4f7] [%csl Rf7] Tags like these draw on the board after this move: a green arrow c4 to f7 and a red circle on f7.} Bc5
PLAYER: White
ARROWS: e2-e4, d2-d4
CIRCLES: e4, d4, e5, d5
EXPLANATION:
The student plays White's moves; Black answers automatically.

EXERCISE:
TITLE: Find the move
POSITION: After 2...Nc6
QUESTION: What should White play now?
CORRECT MOVES:
- Bc4: Message for this correct move.
- Bb5: Another accepted move, with its own message.
CORRECT FEEDBACK: Message for correct moves that have no message of their own.
WRONG MOVES:
- Na3: Message for this particular mistake.
WRONG FEEDBACK: Message for any other wrong move.
LINE: 3. Bc4 Bc5 {Black replies.} 4. c3 {The student plays this move too.}
HINT: An optional hint.
SOLUTION: Shown once the exercise is solved.
RETRY: Reveal the answer after 2 tries
CONTINUE:
Text shown as the next step, after the exercise.

QUIZ:
QUESTION: A question without a board?
OPTIONS:
A. First answer
B. Second answer
C. Third answer
CORRECT ANSWER: A
EXPLANATION: Why A is right.
OPTION FEEDBACK:
- B: Why B is wrong.
WRONG FEEDBACK: Message for any other wrong answer.
HINT: An optional hint.

QUIZ:
POSITION: After 3...Bc5
QUESTION: A question with a board. Choose all that apply.
OPTIONS:
A. First answer
B. Second answer
C. Third answer
CORRECT ANSWER: A, C
EXPLANATION: Why A and C are right.

## CHAPTER: Second chapter title

### LESSON: Positions you set up yourself
INTRO:
This lesson starts from boards you set up, without any moves before them.

%% A set-up board: only the pieces you list. Kings are optional.
BOARD: White: Ke1, e4; Black: Ke8
TITLE: A position you set up yourself
%% Arrows and circles point at what matters. Colours: green (default), red, blue, yellow.
ARROWS: e4-e5, e1-d2 blue
CIRCLES: e5 red
Explain what the student should see on this board.

%% A plan board: one BOARD with the position the plan starts from, arrows, and the whole plan paragraph as its EXPLANATION (one page).
BOARD: White: Ke1, Qd1, Ra1, Rh1, Bf1, Nb1, Ng1, a2, b2, c2, d2, e4, f2, g2, h2; Black: Ke8, Qd8, Ra8, Rh8, Bc8, Bf8, Nb8, Ng8, a7, b7, c7, d5, e7, f7, g7, h7; White to move
TITLE: The plan on the board
PLAYER: White
ARROWS: b1-c3, f1-e2, e1-g1, d5-e4 red
CIRCLES: d5 red
EXPLANATION:
Your strengths: more space in the centre.

Your plan: develop the knight to c3 and the bishop to e2, then castle. Black's pawn on d5 is the target.

Green arrows: the knight to c3, the bishop to e2, then castle. The red circle is the pawn on d5. The red arrow is Black's pawn attacking e4.

%% A single piece on an empty board. The side with no pieces skips its turn.
MOVES:
1. e4 2. e5
START: White: e2
EXPLANATION:
The pawn moves two squares on its first move, then one square at a time.

%% A board with Black to move. Write "Black to move" or White moves first.
BOARD: White: Kg1, Rd1, f2, g2, h2; Black: Kg8, Ra2, f7, g7, h7; Black to move
TITLE: Black to move
PLAYER: Black
Study this board first. The exercise below uses it.

%% "Board above" starts an exercise from the last BOARD in the lesson.
EXERCISE:
POSITION: Board above
QUESTION: Black to play. Win a pawn.
CORRECT MOVES: Rxf2
RETRY: Allow another attempt

%% An exercise from its own set-up, with no BOARD or moves before it.
EXERCISE:
POSITION: White: Kg1, Rd1, f2, g2, h2; Black: Kg8, f7, g7, h7; White to move
QUESTION: White to play. Checkmate in one.
CORRECT MOVES: Rd8#
RETRY: No retry

%% Any FEN works as a position too.
BOARD: 8/4P3/8/8/8/8/k7/4K3 w - - 0 1
TITLE: A position from a FEN
The white pawn is about to promote.

IMAGE: https://example.com/picture.jpg
A caption for the picture.

VIDEO: https://www.youtube.com/watch?v=ABCDEFGHIJK
A caption for the video.
`;

export const EXAMPLE_TEXT = `${TEMPLATE_HEADER}
%% A complete example book. The full reference is at the top of the template file.

# BOOK: Understanding the Italian Game
AUTHOR: Chess Arena Example
DESCRIPTION:
A friendly first repertoire with 1.e4 e5 2.Nf3 Nc6 3.Bc4.

You will learn the ideas behind every move, practise them on the board, and test yourself with quizzes.
CATEGORY: Openings
LEVEL: Beginner
LANGUAGE: English
PRICE: 0
LEARN:
- Understand why the bishop goes to c4
- Build a strong centre with c3 and d4
- Avoid the most common early mistakes

## CHAPTER: Introduction

### LESSON: The Italian Opening
The Italian Game is one of the oldest chess openings, and still one of the most instructive.

TEXT:
#### Three opening principles
1) Fight for the centre.
2) Develop your pieces.
3) Castle early.

Keep **all three** in mind — *none* of them works alone.
- Pawns first, then knights, then bishops.
- Do not move the same piece twice without a reason.

TITLE: The main line
MOVES:
1. e4 e5 2. Nf3 Nc6 3. Bc4 {The Italian bishop eyes f7, the weakest square in Black's camp. [%cal Gc4f7] [%csl Rf7]}
Bc5 {Black copies White: this is the Giuoco Piano, the "quiet game".}
(3... Nf6 {The Two Knights Defence is the sharper choice.} 4. Ng5 d5 5. exd5)
4. c3 {Preparing d4.} Nf6 5. d4 exd4 6. cxd4 Bb4+
PLAYER: White
EXPLANATION:
Play White's moves yourself — Black answers automatically. Use the arrows to replay.

#### SECTION: Why f7?
At the start of the game f7 is defended only by the king. The bishop on c4 and a knight on g5 can attack it together.

EXERCISE:
TITLE: Prepare the centre
POSITION: After 3...Bc5
QUESTION: White to play. What is the most useful move?
CORRECT MOVES:
- c3: Excellent! You are preparing d4 and challenging Black's centre.
- O-O: Also good — king safety first. We will look at c3 here.
WRONG MOVES:
- Ng5: Moving the same piece twice so early lets Black develop with tempo.
- Bxf7+: The bishop is worth much more than one pawn here.
WRONG FEEDBACK: Think about controlling the centre before launching an attack.
LINE: 4. c3 Nf6 {Black develops and attacks e4.} 5. d4 {Now the centre is challenged.}
HINT: Which pawn move supports a later d2–d4?
SOLUTION: White builds the ideal centre with c3 and d4.
RETRY: Reveal the answer after 2 tries
CONTINUE:
Now let's look at how the position looks after Black's check.

BOARD: After 6...Bb4+
TITLE: Black gives check
ARROWS: b4-e1 red, c1-d2
CIRCLES: d2
White must answer the check. The calm 7. Bd2 is the most solid choice.

QUIZ:
POSITION: After 6...Bb4+
QUESTION: Which reply keeps the most solid position?
OPTIONS:
A. 7. Bd2
B. 7. Nc3
C. 7. Kf1
CORRECT ANSWER: A
EXPLANATION: 7. Bd2 blocks the check and develops a piece.
OPTION FEEDBACK:
- B: 7. Nc3 is the sharp Møller Attack — playable, but far from solid.
- C: Kf1 gives up the right to castle.
WRONG FEEDBACK: Look for a move that blocks the check and develops.

QUIZ:
QUESTION: Which of these are reasons to play c3 in the Italian? Choose all that apply.
OPTIONS:
A. It prepares d4
B. It develops a piece
C. It gives the bishop a retreat square on c2
CORRECT ANSWER: A, C
EXPLANATION: c3 supports d4 and opens the b1–h7 diagonal retreat via c2. It does not develop a piece.

## CHAPTER: Endgame essentials

### LESSON: Promoting a pawn
INTRO:
Every opening advantage has to be converted at the end.

BOARD: White: e2
TITLE: A pawn on its own
Before the real endgame, look at a pawn alone on the board. It only moves forward.

MOVES:
1. e4 2. e5 3. e6 4. e7
START: White: e2
PLAYER: White
EXPLANATION:
From its starting square the pawn may move two squares, then one square at a time. With no other pieces on the board, only the pawn moves.

EXERCISE:
POSITION: White: e7; Black: Kh2
QUESTION: The pawn is one step from the last rank. Make a queen.
CORRECT MOVES: e8=Q
WRONG MOVES:
- e8=N: A knight is allowed, but a queen is far stronger.
RETRY: Allow another attempt

BOARD: 8/4P3/8/8/8/8/k7/4K3 w - - 0 1
TITLE: One step from a queen
The white pawn is about to promote. The black king is far away.

EXERCISE:
POSITION: Board above
QUESTION: Finish the job.
CORRECT MOVES: e8=Q
CORRECT FEEDBACK: A new queen — the rest is simple technique.
WRONG MOVES:
- e8=N: A knight cannot win this position on its own.
- Kd2: Do not delay: promote while you can.
RETRY: Allow another attempt
`;
