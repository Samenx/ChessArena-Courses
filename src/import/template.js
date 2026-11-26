/*
 * The single specification for text book import.
 * The parser (bookText.js), the downloadable files, and the in-app reference all read from here.
 */
export const TEMPLATE_VERSION = '1.0';
export const TEMPLATE_HEADER = `TEMPLATE: Chess Arena Book Template ${TEMPLATE_VERSION}`;

/** Labels that start a step inside a lesson, with the labels each step accepts. */
export const STEP_LABELS = {
  TEXT: ['TITLE'],
  MOVES: ['TITLE', 'START', 'PLAYER', 'EXPLANATION'],
  BOARD: ['TITLE', 'PLAYER', 'EXPLANATION'],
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
    title: 'Structure',
    items: [
      { label: '# BOOK: title', use: 'First line of the book (after TEMPLATE). One per file.' },
      { label: '## CHAPTER: title', use: 'Starts a chapter. Chapters hold lessons only.' },
      { label: '### LESSON: title', use: 'Starts a lesson. Text written straight under it becomes the lesson introduction.' },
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
      { label: 'HOURS:', use: 'Optional. Expected hours to finish the book, e.g. 6 or 2.5.' },
      { label: 'LEARN:', use: 'What students will learn — one "- item" per line.' },
    ],
  },
  {
    title: 'Lesson steps',
    items: [
      { label: 'TEXT:', use: 'Explanation text. Blank line = new paragraph. **bold**, *italic*, "- " bullets, "1) " numbered lists, "#### " sub-headings.' },
      { label: 'MOVES:', use: 'Moves in normal notation (SAN/PGN). {comments} after a move become notes on that move; (parentheses) are variations. Options: START (position), PLAYER (White/Black — the other side moves automatically), TITLE, EXPLANATION.' },
      { label: 'BOARD: position', use: 'Shows a position with text. Text under it (or EXPLANATION) is shown beside the board.' },
      { label: 'EXERCISE:', use: 'The student finds a move. See "Exercises" below.' },
      { label: 'QUIZ:', use: 'A multiple-choice question. See "Quizzes" below.' },
      { label: 'IMAGE: https://… / VIDEO: https://…', use: 'Optional media by link. Text under it is the caption.' },
      { label: 'CONTINUE:', use: 'Text that follows an exercise or quiz, shown as the next step.' },
      { label: 'TITLE:', use: 'Heading for the step that follows (or the step it is inside).' },
    ],
  },
  {
    title: 'Positions — you never write FEN unless you want to',
    items: [
      { label: 'After 3...Bc5', use: 'The position after that move in an earlier MOVES block of this lesson (or earlier lessons of the chapter). 3. Bc4 is White’s move, 3...Bc5 Black’s.' },
      { label: 'After 1. e4 e5 2. Nf3', use: 'Several moves are played from the starting position.' },
      { label: 'Start', use: 'The normal starting position.' },
      { label: 'A FEN', use: 'Any legal FEN, for endgames or composed positions.' },
    ],
  },
  {
    title: 'Exercises',
    items: [
      { label: 'POSITION:', use: 'Required. The side to move is the student’s side.' },
      { label: 'QUESTION:', use: 'What you ask the student.' },
      { label: 'CORRECT MOVES:', use: 'One or more accepted moves: "c3, O-O" or "- c3: message for this move".' },
      { label: 'CORRECT FEEDBACK:', use: 'Message for correct moves that have no message of their own.' },
      { label: 'WRONG MOVES:', use: 'Specific mistakes, each with its own message: "- Ng5: why it fails".' },
      { label: 'WRONG FEEDBACK:', use: 'Message for any other wrong move.' },
      { label: 'LINE:', use: 'Continue after the answer: "4. c3 Nf6 5. d4". The student plays their side; replies are automatic. {comments} become messages.' },
      { label: 'RETRY:', use: '"Allow another attempt" (unlimited), "Reveal the answer after 2 tries", or "No retry" (answer shown after the first mistake).' },
      { label: 'HINT:', use: 'Offered behind a "Show a hint" button.' },
      { label: 'SOLUTION:', use: 'Shown once the exercise is solved.' },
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
      { label: 'POSITION:', use: 'Optional board shown with the question.' },
    ],
  },
];

export const TEMPLATE_TEXT = `${TEMPLATE_HEADER}
%% Lines starting with %% are notes for you and are not imported.
%% Labels are written in CAPITALS followed by a colon. Everything else is your text.
%% Write moves in normal chess notation. The importer builds every position for you.

# BOOK: Your book title
AUTHOR: Your name
DESCRIPTION:
Who is this book for, and what will they be able to do after reading it?
CATEGORY: Openings
LEVEL: Beginner
LANGUAGE: English
PRICE: 0
LEARN:
- First thing students will learn
- Second thing students will learn

## CHAPTER: First chapter title

### LESSON: First lesson title
A short introduction to the lesson.

TEXT:
Write your explanation here. Leave a blank line between paragraphs.

MOVES:
1. e4 e5 2. Nf3 Nc6 {A comment after a move becomes a note on that move.}
EXPLANATION:
What should the student notice in this sequence?

EXERCISE:
POSITION: After 2...Nc6
QUESTION: What should White play now?
CORRECT MOVES:
- Bc4: Message for this correct move.
WRONG MOVES:
- Na3: Message for this particular mistake.
WRONG FEEDBACK: Message for any other wrong move.
HINT: An optional hint.
RETRY: Allow another attempt

QUIZ:
QUESTION: Your question?
OPTIONS:
A. First answer
B. Second answer
C. Third answer
CORRECT ANSWER: A
EXPLANATION: Why A is right.
`;

export const EXAMPLE_TEXT = `${TEMPLATE_HEADER}
%% A complete example that uses every feature of the template.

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
1. e4 e5 2. Nf3 Nc6 3. Bc4 {The Italian bishop eyes f7, the weakest square in Black's camp.}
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

BOARD: 8/4P3/8/8/8/8/k7/4K3 w - - 0 1
TITLE: One step from a queen
The white pawn is about to promote. The black king is far away.

EXERCISE:
POSITION: 8/4P3/8/8/8/8/k7/4K3 w - - 0 1
QUESTION: Finish the job.
CORRECT MOVES: e8=Q
CORRECT FEEDBACK: A new queen — the rest is simple technique.
WRONG MOVES:
- e8=N: A knight cannot win this position on its own.
- Kd2: Do not delay: promote while you can.
RETRY: Allow another attempt
`;
