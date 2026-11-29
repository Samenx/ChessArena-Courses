import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { nextReview } from '../../src/progress/review.js';
import { recordActivity } from '../lib/activity.js';

/** Saved study lines and their folders. Returns NOT_HANDLED when the request is for another route. */
export async function handleLineRoute(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/line-folders') {
    const user = await requireUser(req, res);
    if (!user) return;
    const { rows } = await pool.query(
      `SELECT f.id,f.name,f.created_at AS "createdAt",COALESCE(json_agg(json_build_object('id',l.id,'title',l.title,'pgn',l.pgn,'userColor',l.user_color,'reviewCount',l.review_count,'lastReviewedAt',l.last_reviewed_at,'reviewStreak',l.review_streak,'nextReviewAt',l.next_review_at) ORDER BY l.created_at) FILTER(WHERE l.id IS NOT NULL),'[]') AS lines FROM line_folders f LEFT JOIN study_lines l ON l.folder_id=f.id WHERE f.user_id=$1 GROUP BY f.id ORDER BY f.created_at DESC`,
      [user.id],
    );
    return send(res, 200, rows);
  }
  if (req.method === 'POST' && url.pathname === '/api/line-folders') {
    const user = await requireUser(req, res);
    if (!user) return;
    const data = await body(req);
    const name = String(data.name || '').trim();
    if (!name || name.length > 100) return send(res, 400, { error: 'Folder name is required (max 100 characters).' });
    const { rows } = await pool.query(
      'INSERT INTO line_folders(user_id,name) VALUES($1,$2) RETURNING id,name,created_at AS "createdAt"',
      [user.id, name],
    );
    return send(res, 201, { ...rows[0], lines: [] });
  }
  const lineFolderMatch = url.pathname.match(/^\/api\/line-folders\/([^/]+)$/);
  if (req.method === 'DELETE' && lineFolderMatch) {
    const user = await requireUser(req, res);
    if (!user) return;
    const result = await pool.query('DELETE FROM line_folders WHERE id=$1 AND user_id=$2', [
      lineFolderMatch[1],
      user.id,
    ]);
    return result.rowCount ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Folder not found.' });
  }
  const folderLinesMatch = url.pathname.match(/^\/api\/line-folders\/([^/]+)\/lines$/);
  if (req.method === 'POST' && folderLinesMatch) {
    const user = await requireUser(req, res);
    if (!user) return;
    const data = await body(req);
    const title = String(data.title || '').trim(),
      pgn = String(data.pgn || '').trim(),
      userColor = data.userColor === 'b' ? 'b' : 'w';
    if (!title || title.length > 180) return send(res, 400, { error: 'Line title is required (max 180 characters).' });
    if (!pgn || pgn.length > 20000) return send(res, 400, { error: 'Enter a valid chess line.' });
    const valid = await pool.query('SELECT id FROM line_folders WHERE id=$1 AND user_id=$2', [
      folderLinesMatch[1],
      user.id,
    ]);
    if (!valid.rowCount) return send(res, 404, { error: 'Folder not found.' });
    const { rows } = await pool.query(
      'INSERT INTO study_lines(user_id,folder_id,title,pgn,user_color) VALUES($1,$2,$3,$4,$5) RETURNING id,title,pgn,user_color AS "userColor",review_count AS "reviewCount",last_reviewed_at AS "lastReviewedAt",next_review_at AS "nextReviewAt"',
      [user.id, folderLinesMatch[1], title, pgn, userColor],
    );
    return send(res, 201, rows[0]);
  }
  const studyLineMatch = url.pathname.match(/^\/api\/study-lines\/([^/]+)$/);
  if (req.method === 'DELETE' && studyLineMatch) {
    const user = await requireUser(req, res);
    if (!user) return;
    const result = await pool.query('DELETE FROM study_lines WHERE id=$1 AND user_id=$2', [studyLineMatch[1], user.id]);
    return result.rowCount ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Line not found.' });
  }
  if (req.method === 'GET' && url.pathname === '/api/review/due') {
    const user = await requireUser(req, res);
    if (!user) return;
    const { rows } = await pool.query(
      'SELECT COUNT(*)::int AS due FROM study_lines WHERE user_id=$1 AND (next_review_at IS NULL OR next_review_at<=NOW())',
      [user.id],
    );
    return send(res, 200, rows[0]);
  }
  const lineReviewMatch = url.pathname.match(/^\/api\/study-lines\/([^/]+)\/review$/);
  if (req.method === 'POST' && lineReviewMatch) {
    const user = await requireUser(req, res);
    if (!user) return;
    const data = await body(req);
    const mistakes = Number.isInteger(data.mistakes) && data.mistakes >= 0 ? data.mistakes : 0;
    const { rows: current } = await pool.query('SELECT review_streak FROM study_lines WHERE id=$1 AND user_id=$2', [
      lineReviewMatch[1],
      user.id,
    ]);
    if (!current.length) return send(res, 404, { error: 'Line not found.' });
    const next = nextReview(current[0].review_streak, mistakes);
    const { rows } = await pool.query(
      `UPDATE study_lines SET review_count=review_count+1,review_streak=$3,last_reviewed_at=NOW(),next_review_at=NOW()+make_interval(days => $4) WHERE id=$1 AND user_id=$2 RETURNING id,review_count AS "reviewCount",review_streak AS "reviewStreak",last_reviewed_at AS "lastReviewedAt",next_review_at AS "nextReviewAt"`,
      [lineReviewMatch[1], user.id, next.streak, next.days],
    );
    await recordActivity(pool, user.id, req);
    return rows.length ? send(res, 200, rows[0]) : send(res, 404, { error: 'Line not found.' });
  }
  return NOT_HANDLED;
}
