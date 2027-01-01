/*
 * Practice computer of a book: the moves its lessons play from a position. Only people who can read the
 * book (bought, enrolled, Premium, its author, admins) may play; the browser asks one position at a
 * time, so the book's lines never leave the server as a whole.
 */
import { pool } from '../../db/pool.js';
import { canManageCourse } from '../../src/courses/authorization.js';
import { START_FEN } from '../../src/lib/chess.js';
import { PRACTICE_MAX, PRACTICE_MIN } from '../../src/openingbot/strength.js';
import { buildPracticeTrees, lessonLine, mainLine, playedLineToEnd, positionKey, summarizeTree } from '../../src/openingbot/tree.js';
import { Chess } from 'chess.js';
import { currentUser } from '../lib/auth.js';
import { ending, gameState } from '../bots/routes.js';
import { body as readBody } from '../lib/http.js';
import { premiumOpensSql } from '../lib/catalog.js';
import { send, NOT_HANDLED } from '../lib/http.js';

const cache = new Map(); // bookId → { signature, practice: { book, lines, main } }
const CACHE_LIMIT = 20; // a built book is a few megabytes
const CHECK_EVERY = 30_000;
/** A course was saved: look at every book again before answering from it. */
export function recheckPractice() { for (const hit of cache.values()) hit.at = 0; }

/** Access to one book for the practice computer, with the same rules as the catalogue. */
async function practiceAccess(bookId, user, clientKey) {
  const { rows } = await pool.query(
    `SELECT b.id,b.title,b.status,b.practice,b.created_by,
      (EXISTS(SELECT 1 FROM purchases p WHERE p.book_id IN (SELECT f.id FROM books f WHERE f.id=b.id OR f.edition_group=b.edition_group) AND (($2::uuid IS NOT NULL AND p.user_id=$2::uuid) OR ($2::uuid IS NULL AND p.user_id IS NULL AND p.client_key=$3)))
       OR EXISTS(SELECT 1 FROM course_enrollments e WHERE $2::uuid IS NOT NULL AND e.user_id=$2::uuid AND e.book_id IN (SELECT f.id FROM books f WHERE f.id=b.id OR f.edition_group=b.edition_group))) AS is_owned,
      ${premiumOpensSql('$2::uuid', 'b')} AS via_premium
     FROM books b WHERE b.id::text=$1 AND b.status<>'archived'`,
    [bookId, user?.id || null, clientKey || ''],
  );
  const book = rows[0];
  if (!book) return { status: 404 };
  const manager = Boolean(user) && (user.role === 'admin' || canManageCourse(user, book.created_by));
  if (book.status !== 'published' && !manager) return { status: 404 };
  if (!book.practice?.enabled && !manager) return { status: 404 };
  const owned = book.is_owned || (book.via_premium && book.status === 'published');
  return { status: owned || manager ? 200 : 403, book, manager };
}

/** The book's lessons as the reader sees them, for building the tree. */
async function lessonsOf(bookId) {
  const { rows: lessons } = await pool.query(
    `SELECT l.id,l.pgn,l.starting_fen,l.content FROM chapters c JOIN lessons l ON l.chapter_id=c.id WHERE c.book_id=$1 ORDER BY c.position,l.position`,
    [bookId],
  );
  const { rows: pages } = await pool.query(
    `SELECT p.id,p.lesson_id,p.title,p.position,p.blocks FROM lesson_pages p JOIN lessons l ON l.id=p.lesson_id JOIN chapters c ON c.id=l.chapter_id WHERE c.book_id=$1 ORDER BY p.lesson_id,p.position`,
    [bookId],
  );
  return lessons.map(l => ({
    id: l.id,
    moves: l.pgn,
    fen: l.starting_fen,
    content: l.content || [],
    pages: pages.filter(p => p.lesson_id === l.id).map(p => ({ id: p.id, title: p.title, position: p.position, blocks: p.blocks })),
  }));
}

/** Changes whenever any lesson or page of the book changes, so edits rebuild the tree. */
async function contentSignature(bookId) {
  const { rows } = await pool.query(
    `SELECT md5(COALESCE(string_agg(x,'|' ORDER BY x),'')) AS sig FROM (
       SELECT l.id::text||':'||md5(COALESCE(l.content::text,'')||COALESCE(l.pgn,'')||COALESCE(l.starting_fen,'')) AS x FROM chapters c JOIN lessons l ON l.chapter_id=c.id WHERE c.book_id=$1
       UNION ALL
       SELECT p.id::text||':'||p.position||':'||md5(p.blocks::text) FROM lesson_pages p JOIN lessons l ON l.id=p.lesson_id JOIN chapters c ON c.id=l.chapter_id WHERE c.book_id=$1
     ) s`,
    [bookId],
  );
  return rows[0]?.sig || '';
}

/**
 * Everything the computer knows about one book: `book` (all its moves), `lines` (lesson id → the
 * lesson's own line, for lessons that teach one) and `main` (the book's most-played line).
 */
export async function bookPractice(bookId) {
  const hit = cache.get(bookId);
  // one question per move of a game: whether the book changed is looked up every half minute, not each time
  if (hit && Date.now() - hit.at < CHECK_EVERY) return hit.practice;
  const signature = await contentSignature(bookId);
  if (hit && hit.signature === signature) { hit.at = Date.now(); return hit.practice; }
  const lessons = await lessonsOf(bookId);
  const trees = buildPracticeTrees(lessons);
  const lines = new Map();
  for (const lesson of lessons) {
    const own = trees.lessons.get(String(lesson.id));
    const found = own ? lessonLine(trees.book, own) : null;
    if (found) lines.set(String(lesson.id), { ...found, side: trees.sides.get(String(lesson.id)) || 'w' });
  }
  const practice = { book: trees.book, lines, main: mainLine(trees.book) };
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
  cache.set(bookId, { signature, practice, at: Date.now() });
  return practice;
}

export async function practiceTree(bookId) {
  return (await bookPractice(bookId)).book;
}

/** The bot as the page introduces it, with each lesson's line (moves only for people who may play). */
async function linesFor(access, user) {
  const practice = await bookPractice(access.book.id);
  const summary = summarizeTree(practice.book, START_FEN);
  const bot = { name: access.book.practice?.name || '', positions: summary.positions, firstMoves: summary.firstMoves, main: practice.main.map(m => m.uci) };
  // People without the book see the bot and which lessons have a line, not the lines themselves;
  // the first moves are enough to name the opening.
  if (access.status !== 200) return { bot: { ...bot, main: bot.main.slice(0, 8) }, lines: [...practice.lines.keys()].map(lessonId => ({ lessonId })) };
  let mastered = new Set();
  if (user) {
    const { rows } = await pool.query(
      `SELECT DISTINCT practice->>'lessonId' AS id FROM bot_games WHERE book_id=$1 AND user_id=$2 AND practice->>'mastered'='true'`,
      [access.book.id, user.id],
    );
    mastered = new Set(rows.map(r => r.id));
  }
  return {
    bot,
    lines: [...practice.lines].map(([lessonId, line]) => ({
      lessonId, plies: line.main.length, side: line.side, main: line.main.map(m => m.san), uci: line.main.map(m => m.uci), mastered: mastered.has(lessonId),
    })),
  };
}

/** Replays a finished practice game and keeps it in the player's history. */
async function saveGame(req, res, user, book) {
  const data = await readBody(req);
  let line = null;
  if (data.lessonId != null) {
    line = (await bookPractice(book.id)).lines.get(String(data.lessonId));
    if (!line) return send(res, 400, { error: 'This lesson has no line to practise.' });
  }
  const userColor = data.userColor === 'b' ? 'b' : data.userColor === 'w' ? 'w' : null;
  const moves = Array.isArray(data.moves) ? data.moves : null;
  if (!userColor || !moves || moves.length > 600 || moves.some(m => typeof m !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)))
    return send(res, 400, { error: 'This game cannot be saved.' });
  const chess = new Chess();
  for (const uci of moves) {
    try { chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return send(res, 400, { error: 'This game has an illegal move.' }); }
  }
  // The rules decide how a game ended; a game that goes on can only end by the player resigning.
  // A lesson's line played to its end may stop there: no winner, the ending says the line was done.
  const stopped = data.stopped === true && line && playedLineToEnd(line.tree, moves) ? { result: 'draw', ending: 'line' } : null;
  const ended = ending(chess, userColor) || stopped || (data.resigned === true ? { result: 'loss', ending: 'resigned' } : null);
  if (!ended) return send(res, 409, { error: 'Finish the game to save it.' });
  const int = (v, lo, hi) => (Number.isInteger(v) ? Math.max(lo, Math.min(hi, v)) : null);
  const practice = {
    mode: data.mode === 'drill' ? 'drill' : 'free',
    rating: int(data.rating, PRACTICE_MIN, PRACTICE_MAX),
    bookPlies: int(data.bookPlies, 0, moves.length) ?? 0,
    mistakes: int(data.mistakes, 0, 1000) ?? 0,
  };
  const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const botName = text(data.botName, 60);
  if (botName) practice.botName = botName;
  if (line) {
    practice.lessonId = String(data.lessonId);
    const lessonTitle = text(data.lessonTitle, 120);
    if (lessonTitle) practice.lessonTitle = lessonTitle;
    // Mastered: a drill with no mistakes that played the lesson's line to its last move.
    practice.lineComplete = playedLineToEnd(line.tree, moves);
    practice.mastered = practice.mode === 'drill' && practice.mistakes === 0 && practice.lineComplete;
  }
  const { rows: [row] } = await pool.query(
    `INSERT INTO bot_games(book_id,user_id,user_color,time_class,moves,status,result,ending,practice) VALUES($1,$2,$3,'practice',$4,'finished',$5,$6,$7::jsonb) RETURNING *`,
    [book.id, user.id, userColor, moves, ended.result, ended.ending, JSON.stringify(practice)],
  );
  return send(res, 201, { ...gameState(row), practice, opponent: { kind: 'book', id: book.id, bookId: book.id, name: practice.botName || book.title, line: practice.lessonTitle || '', avatar: null, rating: practice.rating } });
}

export async function handleOpeningBotRoute(req, res, url) {
  const saving = url.pathname.match(/^\/api\/books\/([^/]+)\/practice\/games$/);
  if (saving && req.method === 'POST') {
    const user = await currentUser(req);
    if (!user) return send(res, 401, { error: 'Sign in to keep your games.' });
    const access = await practiceAccess(saving[1], user, '');
    if (access.status === 404) return send(res, 404, { error: 'This book has no practice computer.' });
    if (access.status === 403) return send(res, 403, { error: 'Get the book to practise against its computer.', locked: true });
    return saveGame(req, res, user, access.book);
  }
  const match = url.pathname.match(/^\/api\/books\/([^/]+)\/practice\/(moves|summary|lines)$/);
  if (!match || req.method !== 'GET') return NOT_HANDLED;
  const user = await currentUser(req);
  const access = await practiceAccess(match[1], user, url.searchParams.get('clientId') || '');
  if (access.status === 404) return send(res, 404, { error: 'This book has no practice computer.' });
  if (match[2] === 'summary') {
    if (!access.manager) return send(res, 403, { error: 'Only the author can see this.' });
    const practice = await bookPractice(access.book.id);
    return send(res, 200, { ...summarizeTree(practice.book, START_FEN), main: practice.main.map(m => m.uci), lines: practice.lines.size });
  }
  if (match[2] === 'lines') return send(res, 200, await linesFor(access, user));
  if (access.status === 403) return send(res, 403, { error: 'Get the book to practise against its computer.', locked: true });
  const fen = url.searchParams.get('fen') || '';
  if (!fen || fen.length > 120) return send(res, 400, { error: 'Send the position as a FEN.' });
  const practice = await bookPractice(access.book.id);
  const lineId = url.searchParams.get('line');
  let tree = practice.book;
  if (lineId) {
    tree = practice.lines.get(lineId)?.tree;
    if (!tree) return send(res, 404, { error: 'This lesson has no line to practise.' });
  }
  return send(res, 200, { moves: tree.get(positionKey(fen)) || [] });
}
