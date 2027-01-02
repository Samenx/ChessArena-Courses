# Chess Arena design system: "The club room"

Chess Arena is a chess club you can carry: interactive books and personal bots that play like real people. The look comes from the room where serious chess is played: tournament-green baize on the tables, the brass of a mechanical clock, ivory and ebony pieces, and scoresheets written in algebraic notation. It should feel classic and calm, never like a generic SaaS template or a cream-and-serif blog.

## Colour

| Role | Light | Dark | Use |
|---|---|---|---|
| Baize | `#1e4636` | `#3f7d61` (actions) | Brand, primary buttons, the hero table, active navigation |
| Brass | `#a7772a` | `#d2a653` | Only for "live" marks: the side to move, the current move, the bot's chosen move, focus rings. Never large fills |
| Paper | `#f4f1ea` | `#161512` | Page background: the original warm paper, kept because it reads as classic |
| Card | `#fffdf8` | `#21201c` | Panels and dialogs |
| Ink | `#26231e` | `#e3ded4` | Text |
| Muted | `#736c60` | `#9a9284` | Secondary text |
| Board | `#e8e6cf` / `#5f8366` | `#cfcdb4` / `#4c6b55` | Light / dark squares: a tournament vinyl board |
| Gold | `#d4a537` | `#d9b04a` | Completion badges and medals only (`--gold`, `--gold-soft`, `--gold-ink`) |

Status colours (good, bad, warning) stay as they were, and charts keep their own validated palette. All colours live in `src/styles/tokens.css`; other stylesheets use the variables. The exceptions are piece colours, white text on status fills, and the bot game room, which has its own fixed palette.

## Type

- **Display:** Libre Caslon Display (Latin) and Noto Sans Arabic (Arabic). Libre Caslon is the typeface of old chess books. Used only for large headlines (28px and up).
- **Hero headline:** Libre Baskerville Regular (Noto Sans Arabic SemiBold in Arabic): the classic book face of old chess books, elegant without weight. Home hero headline only. Admins can pick another headline font (English and Arabic separately) and a size from 60% to 150% in Site settings → Home page → Hero.
- **Reading:** Libre Caslon Text and Noto Sans Arabic for lesson prose and section headings.
- **Interface:** IBM Plex Sans and Noto Sans Arabic. Every Arabic text in the app and in books uses Noto Sans Arabic, a clear sans that reads well at small sizes.
- Sentence case everywhere. No all-caps labels, no letter-spaced eyebrows.
- Moves are written in algebraic notation with tabular figures, like a scoresheet.

## The official brand: flat posters

Chosen by the owner on 2027-01-02. Everything we send, print or post uses it: PDFs, catalogs, invitations, video covers and social pictures. The website keeps the sections above and already shares the colours and pieces.

- **One idea per page.** One big headline, at most three short sentences, one drawing, and a lot of empty space.
- **One flat colour fills the page:** green `#1e4636`, paper `#f4f1ea`, ink `#26231e` or mid green `#2f6149`. Shapes on green are deep green `#173a2c`. Text on dark pages is ivory `#efe8d8`.
- **Gold `#d4a037` is the hero.** It goes on one thing in each drawing, plus the dotted trail. Never on text or large fields. Group headings on a dense dark list are the only exception.
- **Pieces** are the flat set in `src/puzzles/Art.jsx`: one colour, no shadow, no gradient. The king is topped with a ball. No crosses on anything, ever.
- **The trail** of gold dots leaves one page where it enters the next. A pawn that walks up the e-file and becomes a queen carries any story told in steps. Square colours must be right: e4 is a light square.
- **Type:** Noto Kufi Arabic ExtraBold for Arabic headlines and Noto Sans Arabic for text; Libre Baskerville Bold for English headlines and IBM Plex Sans for text; Plus Jakarta Sans Bold for the name Chess Arena.
- **Real screens** sit in a plain ink phone frame, with gold numbered circles when a step needs pointing at.
- **Words:** short and plain. No promises about income or student numbers.

## The game room

The bot Play tab is always a warm charcoal room (`#1a1916`, panels `#23211d`), in both site themes, so the green and cream board is the brightest thing on screen. Brass marks whose turn it is and the selected option. There is one strong button per state (Play, New game). The board sits at the start of the row and is resized from its corner; the panel next to it is as tall as the board.

## Shape and depth

- Radii: 4px for controls, 8px for panels. The board frame is square-cornered.
- One shadow for raised panels; the board gets its own deeper shadow, as an object on a table.
- Hairline borders separate content. No gradient washes or glow blobs.

## Motion

- One orchestrated moment per page. Home: a still hero image with a slow drift and a passing light (editable in Site settings). Bots page: a classic game replays itself on the hero board. Before each move, faint arrows show the moves considered, then the chosen move turns brass and the piece glides. That is the product (a bot choosing like a person), shown, not described.
- Elodle (Guess the Elo): on the reveal, each true rating's pin travels along the rating ruler from the player's guess to the answer, with soft ticks that slow as it settles; then the verdict lands. Reduced motion shows the answer at once.
- Road to Queen (a book's puzzles): the learner's piece walks a strip of board squares, pawn to queen. The one big moment is the promotion. In a timed run a faint knight, your best run, races you along the lane. Solved squares are green, clean ones gold (a medal), and each state also has its own icon.
- Puzzles: the rating is a climb from pawn to king. The page is drawn like a set of tournament posters (`src/puzzles/Art.jsx`): one flat set of pieces, solid colours, one idea per poster. Never imitate real wood, light or shadow. Ivory is the learner, ink the opponent, brass the idea; each category has its own field colour, chosen in the Studio from `PALETTE`. There is one Elo for every category, never one each. No cartoons and no confetti.
- Teach page: a set of flat posters (`src/teach/Posters.jsx`), one idea each, with the puzzles' pieces. Quiet colours: paper, ink and one green (the top and the end), and gold on one thing in each drawing. The user found a colour for every block overwhelming. No crosses on any piece, anywhere.
- Teach page: the visitor plays the student. A coach's note answers each move, and the right one (Nxe5, Légal's mate) plays on to mate. Nothing moves before their move. Example screens show only what the real screens show.
- Nothing else animates on load. Motion elsewhere only answers an action.
- With reduced motion, the board shows a still position from the game.

## Writing

- Plain, specific, user-facing words. Buttons say what happens.
- No chips like "New · X", no arrows appended to button text, no single italic word in a headline.
