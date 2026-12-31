import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { premiumOpensSql } from '../lib/catalog.js';
import { recordActivity } from '../lib/activity.js';
import { MODES, cleanTimeline, openPuzzles } from '../../src/puzzleRoad/core.js';

/** Keys of the puzzles this user may play in a book: all of them, or those in its free sample lessons. Null when there is no such book. */
async function playableKeys(bookId, user) {
  const { rows } = await pool.query(
    `SELECT l.id,l.content,l.is_preview,b.free_puzzles,(
       b.created_by=$2::uuid OR $3::boolean
       OR EXISTS(SELECT 1 FROM purchases p WHERE p.user_id=$2::uuid AND p.book_id IN (SELECT f.id FROM books f WHERE f.id=b.id OR f.edition_group=b.edition_group))
       OR EXISTS(SELECT 1 FROM course_enrollments e WHERE e.user_id=$2::uuid AND e.book_id IN (SELECT f.id FROM books f WHERE f.id=b.id OR f.edition_group=b.edition_group))
       OR (b.status='published' AND ${premiumOpensSql('$2::uuid', 'b')})
     ) AS full_access, b.status
     FROM books b JOIN chapters c ON c.book_id=b.id JOIN lessons l ON l.chapter_id=c.id WHERE b.id=$1 AND b.status<>'archived' ORDER BY c.position,l.position`,
    [bookId, user.id, user.role === 'admin'],
  );
  if (!rows.length) return null;
  const keysOf = list => openPuzzles({ chapterList: [{ lessons: list.map(row => ({ id: row.id, content: row.content })) }] }).map(puzzle => puzzle.key);
  const keys = new Set(keysOf(rows.filter(row => row.full_access || (row.is_preview && row.status === 'published'))));
  // puzzles the author made free, in lessons that are not
  if (!rows[0].full_access && rows[0].status === 'published' && rows[0].free_puzzles?.length) {
    const free = new Set(rows[0].free_puzzles);
    for (const key of keysOf(rows)) if (free.has(key)) keys.add(key);
  }
  return keys;
}

async function saved(userId, bookId) {
  const [results, runs] = await Promise.all([
    pool.query('SELECT puzzle_key,state,again FROM puzzle_results WHERE user_id=$1 AND book_id=$2', [userId, bookId]),
    pool.query('SELECT mode,best,timeline,plays FROM puzzle_runs WHERE user_id=$1 AND book_id=$2', [userId, bookId]),
  ]);
  return {
    results: Object.fromEntries(results.rows.map(row => [row.puzzle_key, { s: row.state, a: row.again }])),
    runs: Object.fromEntries(runs.rows.map(row => [row.mode, { best: row.best, timeline: row.timeline, plays: row.plays }])),
  };
}

/** Road to Queen: a learner's progress through a book's puzzles. Visitors keep theirs on the device. */
export async function handlePuzzleRoadRoute(req, res, url) {
  const match = url.pathname.match(/^\/api\/books\/([^/]+)\/road$/);
  if (!match || !['GET', 'POST'].includes(req.method)) return NOT_HANDLED;
  const user = await requireUser(req, res);
  if (!user) return;
  const bookId = decodeURIComponent(match[1]);
  if (req.method === 'GET') return send(res, 200, await saved(user.id, bookId));

  const data = await body(req);
  const entries = Object.entries(data.results && typeof data.results === 'object' && !Array.isArray(data.results) ? data.results : {});
  if (entries.length > 2000 || entries.some(([, record]) => ![1, 2, 3].includes(record?.s) || typeof record.a !== 'boolean')) return send(res, 400, { error: 'These puzzle results could not be read.' });
  const run = data.run;
  let timeline = null;
  if (run !== undefined) {
    timeline = MODES.includes(run?.mode) && Number.isInteger(run.score) && run.score >= 0 ? cleanTimeline(run.timeline, run.score) : null;
    if (!timeline) return send(res, 400, { error: 'This run could not be read.' });
  }
  const keys = await playableKeys(bookId, user);
  if (!keys) return send(res, 404, { error: 'Course not found.' });
  if (run && (!keys.size || run.score > keys.size)) return send(res, 400, { error: 'This run could not be read.' });
  // a puzzle edited away since, or in a lesson this user cannot open, is left out quietly
  const kept = entries.filter(([key]) => keys.has(key));
  if (kept.length) {
    await pool.query(
      `INSERT INTO puzzle_results(user_id,book_id,puzzle_key,state,again)
       SELECT $1,$2,x.key,x.state,x.again FROM unnest($3::text[],$4::smallint[],$5::boolean[]) AS x(key,state,again)
       ON CONFLICT(user_id,book_id,puzzle_key) DO UPDATE SET state=GREATEST(puzzle_results.state,EXCLUDED.state),again=EXCLUDED.again,updated_at=NOW()`,
      [user.id, bookId, kept.map(([key]) => key), kept.map(([, record]) => record.s), kept.map(([, record]) => record.a)],
    );
    if (kept.some(([, record]) => record.s >= 2)) await recordActivity(pool, user.id, req);
  }
  if (run) {
    await pool.query(
      `INSERT INTO puzzle_runs(user_id,book_id,mode,best,timeline) VALUES($1,$2,$3,$4,$5::jsonb)
       ON CONFLICT(user_id,book_id,mode) DO UPDATE SET plays=puzzle_runs.plays+1,updated_at=NOW(),
         timeline=CASE WHEN EXCLUDED.best>puzzle_runs.best THEN EXCLUDED.timeline ELSE puzzle_runs.timeline END,
         best=GREATEST(puzzle_runs.best,EXCLUDED.best)`,
      [user.id, bookId, run.mode, run.score, JSON.stringify(timeline)],
    );
  }
  return send(res, 200, await saved(user.id, bookId));
}
