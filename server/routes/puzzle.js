import { pool } from '../../db/pool.js';
import { send, NOT_HANDLED } from '../lib/http.js';
import { currentUser, requireUser } from '../lib/auth.js';
import { booksList } from '../lib/catalog.js';
import { recordActivity, timeZoneOf } from '../lib/activity.js';
import { earlierDates, puzzleOfTheDay } from '../../src/courses/dailyPuzzle.js';
import { streakStats } from '../../src/progress/streak.js';

const localDate = zone => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

// The anonymous catalogue (paid lessons already stripped), refreshed every 5 minutes.
let cache = { at: 0, books: [] };
export async function publicBooks() {
  if (Date.now() - cache.at > 5 * 60_000) cache = { at: Date.now(), books: await booksList(false, '', null, false) };
  return cache.books;
}

/** Puzzle of the day. Returns NOT_HANDLED for other routes. */
export async function handlePuzzleRoute(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/daily-puzzle') {
    const date = localDate(timeZoneOf(req));
    const books = await publicBooks();
    const shape = (pick, day) => ({ date: day, bookId: pick.book.id, bookTitle: pick.book.title, lessonTitle: pick.lesson.title, step: pick.step });
    const pick = puzzleOfTheDay(books, date);
    if (!pick) return send(res, 200, { date, puzzle: null, recent: [] });
    // the week before: a different puzzle each day while the pool lasts
    const seen = new Set([pick.step.id]);
    const recent = [];
    for (const day of earlierDates(date, 6)) {
      const earlier = puzzleOfTheDay(books, day);
      if (earlier && !seen.has(earlier.step.id)) { seen.add(earlier.step.id); recent.push(shape(earlier, day)); }
    }
    const user = await currentUser(req);
    let streak = null;
    if (user) {
      const { rows } = await pool.query("SELECT to_char(day,'YYYY-MM-DD') AS day FROM learning_days WHERE user_id=$1 AND day > $2::date - 400", [user.id, date]);
      streak = streakStats(rows.map(r => r.day), date);
    }
    return send(res, 200, { date, puzzle: shape(pick, date), recent, streak });
  }
  if (req.method === 'POST' && url.pathname === '/api/daily-puzzle/solved') {
    const user = await requireUser(req, res);
    if (!user) return;
    await recordActivity(pool, user.id, req);
    return send(res, 200, { ok: true });
  }
  return NOT_HANDLED;
}
