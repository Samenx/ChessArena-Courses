/*
 * Practice computer of a book: the moves its lessons play from a position. Only people who can read the
 * book (bought, enrolled, Premium, its author, admins) may play; the browser asks one position at a
 * time, so the book's lines never leave the server as a whole.
 */
import { pool } from '../../db/pool.js';
import { canManageCourse } from '../../src/courses/authorization.js';
import { START_FEN } from '../../src/lib/chess.js';
import { buildPracticeTree, positionKey, summarizeTree } from '../../src/openingbot/tree.js';
import { Chess } from 'chess.js';
import { currentUser } from '../lib/auth.js';
import { ending, gameState } from '../bots/routes.js';
import { body as readBody } from '../lib/http.js';
import { premiumSql } from '../lib/catalog.js';
import { send, NOT_HANDLED } from '../lib/http.js';

const cache = new Map(); // bookId → { signature, tree }
const CACHE_LIMIT = 200;

/** Access to one book for the practice computer, with the same rules as the catalogue. */
async function practiceAccess(bookId, user, clientKey) {
  const { rows } = await pool.query(
    `SELECT b.id,b.title,b.status,b.practice,b.created_by,
      (EXISTS(SELECT 1 FROM purchases p WHERE p.book_id IN (SELECT f.id FROM books f WHERE f.id=b.id OR f.edition_group=b.edition_group) AND (($2::uuid IS NOT NULL AND p.user_id=$2::uuid) OR ($2::uuid IS NULL AND p.user_id IS NULL AND p.client_key=$3)))
       OR EXISTS(SELECT 1 FROM course_enrollments e WHERE $2::uuid IS NOT NULL AND e.user_id=$2::uuid AND e.book_id IN (SELECT f.id FROM books f WHERE f.id=b.id OR f.edition_group=b.edition_group))) AS is_owned,
      ${premiumSql('$2::uuid')} AS via_premium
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

export async function practiceTree(bookId) {
  const signature = await contentSignature(bookId);
  const hit = cache.get(bookId);
  if (hit && hit.signature === signature) return hit.tree;
  const tree = buildPracticeTree(await lessonsOf(bookId));
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
  cache.set(bookId, { signature, tree });
  return tree;
}

/** Replays a finished practice game and keeps it in the player's history. */
async function saveGame(req, res, user, book) {
  const data = await readBody(req);
  const userColor = data.userColor === 'b' ? 'b' : data.userColor === 'w' ? 'w' : null;
  const moves = Array.isArray(data.moves) ? data.moves : null;
  if (!userColor || !moves || moves.length > 600 || moves.some(m => typeof m !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)))
    return send(res, 400, { error: 'This game cannot be saved.' });
  const chess = new Chess();
  for (const uci of moves) {
    try { chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return send(res, 400, { error: 'This game has an illegal move.' }); }
  }
  // The rules decide how a game ended; a game that goes on can only end by the player resigning.
  const ended = ending(chess, userColor) || (data.resigned === true ? { result: 'loss', ending: 'resigned' } : null);
  if (!ended) return send(res, 409, { error: 'Finish the game to save it.' });
  const int = (v, lo, hi) => (Number.isInteger(v) ? Math.max(lo, Math.min(hi, v)) : null);
  const practice = {
    mode: data.mode === 'drill' ? 'drill' : 'free',
    rating: int(data.rating, 800, 2600),
    bookPlies: int(data.bookPlies, 0, moves.length) ?? 0,
    mistakes: int(data.mistakes, 0, 1000) ?? 0,
  };
  const { rows: [row] } = await pool.query(
    `INSERT INTO bot_games(book_id,user_id,user_color,time_class,moves,status,result,ending,practice) VALUES($1,$2,$3,'practice',$4,'finished',$5,$6,$7::jsonb) RETURNING *`,
    [book.id, user.id, userColor, moves, ended.result, ended.ending, JSON.stringify(practice)],
  );
  return send(res, 201, { ...gameState(row), practice, opponent: { kind: 'book', id: book.id, bookId: book.id, name: book.title, avatar: null, rating: practice.rating } });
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
  const match = url.pathname.match(/^\/api\/books\/([^/]+)\/practice\/(moves|summary)$/);
  if (!match || req.method !== 'GET') return NOT_HANDLED;
  const user = await currentUser(req);
  const access = await practiceAccess(match[1], user, url.searchParams.get('clientId') || '');
  if (access.status === 404) return send(res, 404, { error: 'This book has no practice computer.' });
  if (match[2] === 'summary') {
    if (!access.manager) return send(res, 403, { error: 'Only the author can see this.' });
    return send(res, 200, summarizeTree(await practiceTree(access.book.id), START_FEN));
  }
  if (access.status === 403) return send(res, 403, { error: 'Get the book to practise against its computer.', locked: true });
  const fen = url.searchParams.get('fen') || '';
  if (!fen || fen.length > 120) return send(res, 400, { error: 'Send the position as a FEN.' });
  const tree = await practiceTree(access.book.id);
  return send(res, 200, { moves: tree.get(positionKey(fen)) || [] });
}
