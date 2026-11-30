import { pool } from '../../db/pool.js';
import { send, NOT_HANDLED } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { booksList } from '../lib/catalog.js';
import { recordActivity, timeZoneOf } from '../lib/activity.js';
import { puzzleOfTheDay } from '../../src/courses/dailyPuzzle.js';

const localDate = zone => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

// The anonymous catalogue (paid lessons already stripped), refreshed every 5 minutes.
let cache = { at: 0, books: [] };
async function publicBooks() {
  if (Date.now() - cache.at > 5 * 60_000) cache = { at: Date.now(), books: await booksList(false, '', null, false) };
  return cache.books;
}

/** Puzzle of the day. Returns NOT_HANDLED for other routes. */
export async function handlePuzzleRoute(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/daily-puzzle') {
    const date = localDate(timeZoneOf(req));
    const pick = puzzleOfTheDay(await publicBooks(), date);
    if (!pick) return send(res, 200, { date, puzzle: null });
    return send(res, 200, { date, puzzle: { bookId: pick.book.id, bookTitle: pick.book.title, lessonTitle: pick.lesson.title, step: pick.step } });
  }
  if (req.method === 'POST' && url.pathname === '/api/daily-puzzle/solved') {
    const user = await requireUser(req, res);
    if (!user) return;
    await recordActivity(pool, user.id, req);
    return send(res, 200, { ok: true });
  }
  return NOT_HANDLED;
}
