/**
 * The private copy of a published book. Reading a book gives plain content ({ book, chapters }); writing it
 * back keeps every id it names, so the live lessons, pages and steps stay the same rows for the students.
 */
import { createHash, randomUUID } from 'node:crypto';
import { persistLessonPages } from './catalog.js';
import { applyTrial } from './trial.js';

/** The book's own details that an update carries. The title and the price wait for an admin instead. */
const DETAILS = ['author', 'description', 'category', 'categories', 'level', 'expected_hours', 'cover', 'cover_image', 'cover_media_type', 'cover_design', 'duration', 'objectives', 'author_bio', 'badge', 'practice', 'free_puzzles'];
const KEEP_VERSIONS = 5;

/** Some free puzzles are named by their lesson (`lesson:place`): the same puzzles under other lesson ids. */
const renameKeys = (keys, ids) => (keys || []).map(key => { const at = key.lastIndexOf(':'); return at > 0 && ids.has(key.slice(0, at)) ? `${ids.get(key.slice(0, at))}${key.slice(at)}` : key; });

/** A book's content. `asLive`: of a copy, under the live book's ids (new lessons keep their own). */
export async function readContent(db, bookId, { asLive = false } = {}) {
  const id = asLive ? 'COALESCE(source_id,id)' : 'id';
  const { rows: [row] } = await db.query(`SELECT jsonb_build_object(${DETAILS.map(name => `'${name}',to_jsonb(${name})`).join(',')}) AS book FROM books WHERE id=$1`, [bookId]);
  if (!row) return null;
  const { rows: chapters } = await db.query(`SELECT id AS own,${id} AS id,title FROM chapters WHERE book_id=$1 ORDER BY position,id`, [bookId]);
  const { rows: lessons } = await db.query(
    `SELECT l.id AS own,${asLive ? 'COALESCE(l.source_id,l.id)' : 'l.id'} AS id,l.chapter_id,l.title,l.body,l.pgn,l.starting_fen,l.key_idea,l.content,
       (SELECT COALESCE(jsonb_object_agg(a.ply::text,a.explanation),'{}'::jsonb) FROM move_annotations a WHERE a.lesson_id=l.id) AS annotations
     FROM lessons l JOIN chapters c ON c.id=l.chapter_id WHERE c.book_id=$1 ORDER BY l.position,l.id`, [bookId]);
  const { rows: pages } = await db.query(
    `SELECT ${asLive ? 'COALESCE(p.source_id,p.id)' : 'p.id'} AS id,p.lesson_id,p.title,p.schema_version AS "schemaVersion",p.blocks
     FROM lesson_pages p JOIN lessons l ON l.id=p.lesson_id JOIN chapters c ON c.id=l.chapter_id WHERE c.book_id=$1 ORDER BY p.position`, [bookId]);
  const names = new Map(lessons.map(l => [l.own, l.id]));
  return {
    book: { ...row.book, free_puzzles: renameKeys(row.book.free_puzzles, names) },
    chapters: chapters.map(chapter => ({
      id: chapter.id, title: chapter.title,
      lessons: lessons.filter(l => l.chapter_id === chapter.own).map(({ own, chapter_id: _, ...lesson }) => ({ ...lesson, pages: pages.filter(p => p.lesson_id === own).map(({ lesson_id: __, ...page }) => page) })),
    })),
  };
}

const writeDetails = (db, bookId, details) => db.query(
  `UPDATE books SET (${DETAILS.join(',')})=(SELECT ${DETAILS.join(',')} FROM jsonb_populate_record(NULL::books,$2::jsonb)),updated_at=NOW() WHERE id=$1`, [bookId, JSON.stringify(details)]);

async function writeLesson(db, lesson, chapterId, position, sourceId = null) {
  await db.query(
    `INSERT INTO lessons(id,chapter_id,title,body,pgn,starting_fen,key_idea,content,position,source_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10)
     ON CONFLICT(id) DO UPDATE SET chapter_id=EXCLUDED.chapter_id,title=EXCLUDED.title,body=EXCLUDED.body,pgn=EXCLUDED.pgn,starting_fen=EXCLUDED.starting_fen,key_idea=EXCLUDED.key_idea,content=EXCLUDED.content,position=EXCLUDED.position`,
    [lesson.id, chapterId, lesson.title, lesson.body, lesson.pgn, lesson.starting_fen, lesson.key_idea, JSON.stringify(lesson.content), position, sourceId]);
  await persistLessonPages(db, lesson.id, lesson.pages.map((page, index) => ({ ...page, position: index })));
  await db.query('DELETE FROM move_annotations WHERE lesson_id=$1', [lesson.id]);
  for (const [ply, text] of Object.entries(lesson.annotations || {})) await db.query('INSERT INTO move_annotations(lesson_id,ply,explanation) VALUES($1,$2,$3)', [lesson.id, Number(ply), text]);
}

const fingerprint = content => createHash('sha256').update(JSON.stringify(content)).digest('hex');

/**
 * Makes the private copy of a live book, from what is live now or from an older version. Replaces a copy
 * that is already there. Returns the copy's id. Runs inside the caller's transaction.
 */
export async function makeCopy(db, liveId, version = null) {
  const live = await readContent(db, liveId);
  const content = version || live;
  await db.query('DELETE FROM books WHERE draft_of=$1', [liveId]);
  const copyId = `book-${randomUUID()}`;
  await db.query(
    `INSERT INTO books(id,title,author,description,category,level,price,list_price,status,language,created_by,draft_of,draft_base)
     SELECT $2,COALESCE(pending_change->>'title',title),author,description,category,level,
            CASE WHEN pending_change ? 'price' THEN (pending_change->>'price')::numeric ELSE price END,
            CASE WHEN pending_change ? 'price' THEN (pending_change->>'was')::numeric ELSE list_price END,'draft',language,created_by,id,$3 FROM books WHERE id=$1`,
    [liveId, copyId, fingerprint(live)]);
  const ids = new Map();
  for (const [c, chapter] of content.chapters.entries()) {
    const chapterId = randomUUID();
    await db.query('INSERT INTO chapters(id,book_id,title,position,source_id) VALUES($1,$2,$3,$4,$5)', [chapterId, copyId, chapter.title, c, chapter.id]);
    for (const [l, lesson] of chapter.lessons.entries()) {
      const id = randomUUID();
      ids.set(lesson.id, id);
      const pages = lesson.pages.map(page => ({ ...page, id: randomUUID() }));
      await writeLesson(db, { ...lesson, id, pages }, chapterId, l, lesson.id);
      if (pages.length) await db.query('UPDATE lesson_pages p SET source_id=x.source FROM unnest($1::uuid[],$2::uuid[]) AS x(id,source) WHERE p.id=x.id', [pages.map(p => p.id), lesson.pages.map(p => p.id)]);
    }
  }
  await writeDetails(db, copyId, { ...content.book, free_puzzles: renameKeys(content.book.free_puzzles, ids) });
  await applyTrial(db, copyId);
  return copyId;
}

/** True when the live book is no longer what the copy was made from: someone else changed it. */
export const liveMoved = (copy, live) => Boolean(copy.draft_base) && copy.draft_base !== fingerprint(live);

/** Puts this content into the live book and keeps what it was as a version. The copy must be gone already: its new lessons keep their ids. */
export async function writeLive(db, liveId, before, after) {
  await db.query('INSERT INTO book_versions(book_id,content,lessons) VALUES($1,$2::jsonb,$3)', [liveId, JSON.stringify(before), before.chapters.reduce((n, c) => n + c.lessons.length, 0)]);
  await db.query('DELETE FROM book_versions WHERE book_id=$1 AND id NOT IN (SELECT id FROM book_versions WHERE book_id=$1 ORDER BY created_at DESC,id LIMIT $2)', [liveId, KEEP_VERSIONS]);
  await writeDetails(db, liveId, after.book);
  // out of the way first: two rows may not share a place while they move
  await db.query('UPDATE lessons SET position=position+100000 WHERE chapter_id IN (SELECT id FROM chapters WHERE book_id=$1)', [liveId]);
  await db.query('UPDATE chapters SET position=position+100000 WHERE book_id=$1', [liveId]);
  for (const [c, chapter] of after.chapters.entries()) {
    await db.query('INSERT INTO chapters(id,book_id,title,position) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,position=EXCLUDED.position', [chapter.id, liveId, chapter.title, c]);
    for (const [l, lesson] of chapter.lessons.entries()) await writeLesson(db, lesson, chapter.id, l);
  }
  const lessonIds = after.chapters.flatMap(c => c.lessons.map(l => l.id));
  await db.query('DELETE FROM lessons WHERE chapter_id IN (SELECT id FROM chapters WHERE book_id=$1) AND NOT (id = ANY($2::uuid[]))', [liveId, lessonIds]);
  await db.query('DELETE FROM chapters WHERE book_id=$1 AND NOT (id = ANY($2::uuid[]))', [liveId, after.chapters.map(c => c.id)]);
  await applyTrial(db, liveId);
}
