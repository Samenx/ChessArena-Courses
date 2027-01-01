import { randomUUID } from 'node:crypto';
import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { requireBookManager, requireCourseManager } from '../lib/auth.js';
import { DRAFTS_FULL, draftsFull } from '../lib/instructors.js';
import { insertImportedChapters, validateLessonContent } from '../lib/catalog.js';
import { lichessStudyId, pgnToCourse } from '../../src/import/pgnCourse.js';
import { pagesFromSteps } from '../../src/courses/steps.js';
import { flattenLessonPages, normalizeLessonPages } from '../../src/courses/pages.js';

const MAX_PGN = 5_000_000;

/** Downloads a public Lichess study as PGN (with comments and variations). */
async function fetchStudy(id) {
  const response = await fetch(`https://lichess.org/api/study/${id}.pgn?comments=true&variations=true&clocks=false`, {
    headers: { accept: 'application/x-chess-pgn', 'user-agent': 'ChessArena-Courses (study import)' },
    signal: AbortSignal.timeout(20_000),
  });
  if (response.status === 404 || response.status === 403) throw Object.assign(new Error('That study was not found or is private. Make it public or unlisted on Lichess, then try again.'), { status: 400 });
  if (!response.ok) throw Object.assign(new Error('Lichess did not answer. Try again in a minute.'), { status: 502 });
  const text = await response.text();
  if (text.length > MAX_PGN) throw Object.assign(new Error('The study is too large to import.'), { status: 400 });
  return text;
}

/** Create a draft course from a PGN file or a public Lichess study, or add it as a chapter to a book (`bookId`). Returns NOT_HANDLED for other routes. */
export async function handlePgnImportRoute(req, res, url) {
  if (url.pathname !== '/api/books/import-pgn' || !['POST'].includes(req.method)) return NOT_HANDLED;
  const creator = await requireCourseManager(req, res);
  if (!creator) return;
  const data = await body(req);
  const into = data.bookId === undefined ? '' : String(data.bookId);
  if (into && !(await requireBookManager(req, res, into))) return;
  if (!into && data.preview !== true && await draftsFull(pool, creator)) return send(res, 409, { error: DRAFTS_FULL });
  let pgn = typeof data.pgn === 'string' ? data.pgn : '';
  if (!pgn.trim() && data.studyUrl) {
    const id = lichessStudyId(data.studyUrl);
    if (!id) return send(res, 400, { error: 'Paste a Lichess study address like https://lichess.org/study/AbCdEfGh.' });
    try { pgn = await fetchStudy(id); } catch (error) { return send(res, error.status || 502, { error: error.message }); }
  }
  if (!pgn.trim()) return send(res, 400, { error: 'Paste PGN text or a Lichess study address first.' });
  if (pgn.length > MAX_PGN) return send(res, 400, { error: 'The PGN is too large to import (5 MB at most).' });
  const course = pgnToCourse(pgn, { title: typeof data.title === 'string' ? data.title.trim() : '' });
  if (!course.chapters.length) return send(res, 400, { error: 'No game could be imported.', problems: course.errors.slice(0, 50) });
  const language = data.language === 'ar' ? 'ar' : 'en';
  let chapters;
  try {
    chapters = course.chapters.map(chapter => ({
      title: chapter.title,
      lessons: chapter.lessons.map(lesson => {
        const pages = normalizeLessonPages({ pages: pagesFromSteps(lesson.steps) });
        const content = flattenLessonPages(pages);
        validateLessonContent(content);
        return { title: lesson.title, intro: lesson.intro, pages, content };
      }),
    }));
  } catch (error) {
    return send(res, 400, { error: error.message });
  }
  if (data.preview === true) return send(res, 200, { title: course.title, stats: course.stats, problems: course.errors, lessons: chapters[0].lessons.map(lesson => lesson.title) });
  const id = into || `book-${randomUUID()}`;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let start = 0;
    if (into) {
      // locked, so two imports at once do not take the same place
      if (!(await client.query('SELECT 1 FROM books WHERE id=$1 FOR UPDATE', [id])).rowCount) { await client.query('ROLLBACK'); return send(res, 404, { error: 'Book not found.' }); }
      start = (await client.query('SELECT COALESCE(MAX(position),-1)+1 AS n FROM chapters WHERE book_id=$1', [id])).rows[0].n;
    } else await client.query(
      `INSERT INTO books (id,title,author,description,category,categories,level,price,cover,duration,objectives,status,language,created_by) VALUES ($1,$2,$3,'','Openings',ARRAY['Openings'],'Intermediate',0,'cover-new','New book','[]','draft',$4,$5)`,
      [id, course.title, creator.name || '', language, creator.id],
    );
    if (!into && creator.role === 'instructor') await client.query("UPDATE books b SET author_bio=COALESCE(u.instructor_profile->>'bio','') FROM users u WHERE b.id=$1 AND u.id=$2", [id, creator.id]);
    await insertImportedChapters(client, id, chapters, start);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return send(res, 201, { id, stats: course.stats, problems: course.errors });
}
