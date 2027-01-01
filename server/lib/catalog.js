import { applyTrial } from './trial.js';
import { randomUUID } from 'node:crypto';
import { pool } from '../../db/pool.js';
import { rewardsByBook } from './rewards.js';
import { feePaidSql, sellerSql } from './instructorSales.js';
import { validateExercise } from '../../src/chess/exercise.js';
import { projectBookForViewer } from '../../src/courses/access.js';
import { normalizeCategories, normalizeHours, normalizeObjectives } from '../../src/courses/metadata.js';
import { normalizeStepMedia } from '../../src/courses/stepMedia.js';
import { flattenLessonPages, normalizeLessonPages } from '../../src/courses/pages.js';
import { validateQuizShape } from '../../src/courses/quiz.js';
import { parseBookText } from '../../src/import/bookText.js';
import { shapeProblems } from '../../src/lib/shapes.js';
import { pagesFromSteps } from '../../src/courses/steps.js';
import { createHash } from 'node:crypto';
import { compactBooks } from '../../src/courses/compact.js';
import { body, prepare } from './http.js';

/**
 * SQL condition: the user (`param`, a uuid expression) has an active Premium subscription, which opens
 * the store's own courses for as long as it lasts. Courses bought separately stay theirs either way.
 */
export const premiumSql = param => `(${param} IS NOT NULL AND EXISTS(SELECT 1 FROM bot_subscriptions ps WHERE ps.user_id=${param} AND ps.status='active' AND ps.tier='premium' AND ps.starts_at<=NOW() AND ps.ends_at>NOW()))`;

/** SQL condition: the user's Premium opens this book (`alias`). A book by an instructor, paid or free, is never part of it. */
export const premiumOpensSql = (param, alias) => `(${premiumSql(param)} AND ${sellerSql(alias)} IS NULL)`;

// Every lesson of every course, read from the database once and kept (several megabytes: reading it for
// each visitor used up a hosted database's transfer allowance). Saving a course clears it; the hour is
// for changes made directly in the database. Nothing may change these objects: they are shared.
const LESSONS_KEPT = 3_600_000;
let kept = { at: 0, chapters: null };
let readings = 0;
export function forgetLessons() { kept = { at: 0, chapters: null }; }

function allLessons() {
  if (kept.chapters && Date.now() - kept.at < LESSONS_KEPT) return kept.chapters;
  const chapters = readLessons();
  const mine = (kept = { at: Date.now(), chapters });
  chapters.catch(() => { if (kept === mine) forgetLessons(); });
  return chapters;
}

/** Map of course id -> its chapters in order, each with its lessons. `reading` tells one reading from the next. */
async function readLessons() {
  const [{ rows: lessonRows }, { rows: pageRows }] = await Promise.all([
    // a lesson with pages takes its content from them, so it is not read twice
    pool.query(
      `SELECT c.id AS chapter_id,c.book_id,c.title AS chapter_title,c.position AS chapter_position,l.id AS lesson_id,l.title AS lesson_title,l.body,l.pgn,l.starting_fen,l.key_idea,
         CASE WHEN EXISTS(SELECT 1 FROM lesson_pages lp WHERE lp.lesson_id=l.id) THEN NULL ELSE l.content END AS content,l.is_preview
       FROM chapters c LEFT JOIN lessons l ON l.chapter_id=c.id ORDER BY c.book_id,c.position,l.position`,
    ),
    pool.query('SELECT id,lesson_id,title,position,schema_version,blocks FROM lesson_pages ORDER BY lesson_id,position'),
  ]);
  const pagesOf = new Map();
  for (const page of pageRows) {
    if (!pagesOf.has(page.lesson_id)) pagesOf.set(page.lesson_id, []);
    pagesOf.get(page.lesson_id).push({ id: page.id, title: page.title, position: page.position, schemaVersion: page.schema_version, blocks: page.blocks });
  }
  const books = new Map();
  for (const row of lessonRows) {
    if (!books.has(row.book_id)) books.set(row.book_id, []);
    const chapters = books.get(row.book_id);
    let chapter = chapters.at(-1);
    if (chapter?.position !== row.chapter_position) chapters.push((chapter = { id: row.chapter_id, title: row.chapter_title, position: row.chapter_position, lessons: [] }));
    if (!row.lesson_id) continue;
    const pages = pagesOf.get(row.lesson_id) || [];
    chapter.lessons.push({
      id: row.lesson_id,
      title: row.lesson_title,
      text: row.body,
      moves: row.pgn,
      note: row.key_idea,
      fen: row.starting_fen,
      content: pages.length ? flattenLessonPages(pages) : row.content || [],
      pages,
      isPreview: row.is_preview === true,
    });
  }
  books.reading = ++readings;
  return books;
}

/** What the course list is made of, asked side by side. */
async function bookParts(includeDrafts, clientKey, userId, isAdmin) {
  const [{ rows: bookRows }, chaptersOf, { rows: ratingRows }, rewards] = await Promise.all([pool.query(
    `SELECT b.*,COUNT(DISTINCT c.id)::int AS chapter_count,(EXISTS(SELECT 1 FROM purchases p WHERE p.book_id IN (SELECT f.id FROM books f WHERE f.id=b.id OR f.edition_group=b.edition_group) AND (($3::uuid IS NOT NULL AND p.user_id=$3::uuid) OR ($3::uuid IS NULL AND p.user_id IS NULL AND p.client_key=$2))) OR EXISTS(SELECT 1 FROM course_enrollments e WHERE $3::uuid IS NOT NULL AND e.user_id=$3::uuid AND e.book_id IN (SELECT f.id FROM books f WHERE f.id=b.id OR f.edition_group=b.edition_group))) AS is_owned,${premiumOpensSql('$3::uuid', 'b')} AS via_premium,(SELECT u.display_name FROM users u WHERE u.id=b.created_by AND u.role='instructor') AS instructor_name,${sellerSql('b')} AS seller_id,(SELECT u.whatsapp FROM users u WHERE u.id=${sellerSql('b')}) AS seller_whatsapp,${feePaidSql('b')} AS fee_paid,(SELECT json_build_object('handle',u.instructor_handle,'name',u.display_name,'photo',COALESCE(u.instructor_profile->>'photo',''),'title',COALESCE(u.instructor_profile->>'title',''),'verified',u.instructor_verified_at IS NOT NULL) FROM users u WHERE u.id=${sellerSql('b')}) AS teacher FROM books b LEFT JOIN chapters c ON c.book_id=b.id WHERE b.status <> 'archived' AND (b.draft_of IS NULL OR (b.created_by=$3::uuid AND NOT $4::boolean)) AND ($1::boolean OR b.status='published') AND (NOT $1::boolean OR b.status='published' OR $4::boolean OR b.created_by=$3::uuid) GROUP BY b.id ORDER BY b.created_at,b.id`,
    [includeDrafts, clientKey, userId, isAdmin],
  ), allLessons(),
  // Real learner ratings, shared by a course's language editions.
  pool.query(
    `SELECT b.id,ROUND(AVG(r.rating)::numeric,1)::float AS average,COUNT(r.id)::int AS count FROM books b JOIN books f ON f.id=b.id OR (b.edition_group IS NOT NULL AND f.edition_group=b.edition_group) JOIN course_reviews r ON r.book_id=f.id GROUP BY b.id ORDER BY b.id`,
  ), rewardsByBook(pool)]);
  return { bookRows, chaptersOf, ratingRows, rewards };
}

// The list as sent, kept while nothing in it changes: most visitors own nothing and get the very same one.
// It is found by what the database answers now, so a new price, rating or course shows at once.
const ANSWERS = 6, ANSWER_BYTES = 2_500_000;
const answers = new Map();
/** The course list ready to send (see `prepare` in http.js). `compact`: as src/courses/compact.js makes it. */
export async function booksAnswer(compact, includeDrafts, clientKey, userId, isAdmin, isInstructor) {
  const parts = await bookParts(includeDrafts, clientKey, userId, isAdmin);
  const author = parts.bookRows.some(row => userId && row.created_by === userId) ? userId : '';
  const key = createHash('sha1').update(JSON.stringify([parts.chaptersOf.reading, compact, isAdmin, isInstructor, author, parts.bookRows, parts.ratingRows, [...parts.rewards]])).digest('base64');
  let answer = answers.get(key);
  answers.delete(key);
  if (!answer) {
    const books = booksFrom(parts, userId, isAdmin, isInstructor);
    answer = prepare(compact ? compactBooks(books) : books);
  }
  if (answer.body.length <= ANSWER_BYTES) answers.set(key, answer); // the one used last goes to the end
  if (answers.size > ANSWERS) answers.delete(answers.keys().next().value);
  return answer;
}

/** `isInstructor`: the viewer may manage the books they created. */
export async function booksList(includeDrafts = false, clientKey = '', userId = null, isAdmin = false, isInstructor = false) {
  return booksFrom(await bookParts(includeDrafts, clientKey, userId, isAdmin), userId, isAdmin, isInstructor);
}
function booksFrom({ bookRows, chaptersOf, ratingRows, rewards }, userId, isAdmin, isInstructor) {
  const ratings = new Map(ratingRows.map(row => [row.id, row]));
  const books = bookRows.map(b => {
    const chapters = chaptersOf.get(b.id) || [];
    const book = {
      id: b.id,
      title: b.title,
      author: b.author,
      language: b.language || 'en',
      description: b.description,
      category: b.category,
      categories: b.categories?.length ? b.categories : [b.category].filter(Boolean),
      expectedHours: b.expected_hours == null ? null : Number(b.expected_hours),
      editionGroup: b.edition_group || null,
      badge: b.badge || null,
      level: b.level,
      price: Number(b.price),
      was: b.list_price == null ? null : Number(b.list_price),
      playProductId: b.play_product_id || '',
      cover: b.cover,
      coverImage: b.cover_image,
      coverType: b.cover_media_type || 'image',
      coverDesign: b.cover_design || null,
      practice: b.practice ? { enabled: b.practice.enabled === true, minRating: b.practice.minRating, maxRating: b.practice.maxRating, name: b.practice.name || '' } : null,
      duration: b.duration,
      authorBio: b.author_bio || '',
      rating: ratings.get(b.id)?.average ?? null,
      reviews: ratings.get(b.id)?.count ?? 0,
      objectives: b.objectives || [],
      freePuzzles: b.free_puzzles || [],
      chapters: Number(b.chapter_count),
      owned: b.is_owned || (b.via_premium && b.status === 'published'),
      includedWithPremium: Boolean(b.via_premium && !b.is_owned && Number(b.price) > 0),
      progress: 0,
      status: b.status,
      reviewRequested: b.status === 'draft' && Boolean(b.review_requested_at),
      // for admins: the instructor who wrote it
      ...(isAdmin && b.instructor_name ? { instructor: b.instructor_name } : {}),
      // an instructor's book: when paid, it is bought from them on WhatsApp (the number stays on the server)
      ...(b.seller_id ? { byInstructor: true, sellerReady: Boolean(b.seller_whatsapp), teacher: b.teacher } : {}),
      ...(b.seller_id && (isAdmin || (userId && b.created_by === userId)) ? { feePaid: b.fee_paid, reviewNote: (b.status === 'draft' && b.review_note) || '', lessonNotes: b.status === 'draft' ? b.review_lesson_notes : [], pendingChange: b.pending_change || null } : {}),
      // the private copy of a published book, which only its instructor sees
      ...(b.draft_of ? { draftOf: b.draft_of } : {}),
      lessons: chapters.flatMap(c => c.lessons),
      chapterList: chapters.map(c => ({ id: c.id, title: c.title, lessons: c.lessons })),
    };
    return projectBookForViewer(book, { isAdmin, isCreator: !isAdmin && isInstructor && Boolean(userId) && b.created_by === userId });
  });
  return books.map(book => ({
    ...book,
    reward: rewards.get(book.id) || null,
    editions: book.editionGroup
      ? books
          .filter(other => other.editionGroup === book.editionGroup && other.id !== book.id)
          .map(other => ({ id: other.id, language: other.language, title: other.title, status: other.status }))
      : [],
  }));
}
export function validBookInput(input) {
  return typeof input.title === 'string' && input.title.trim().length > 0 && input.title.length <= 180;
}
export function validateLessonContent(content) {
  if (!Array.isArray(content)) throw new Error('Lesson content must be a list.');
  if (content.length > 200) throw new Error('A lesson cannot contain more than 200 content blocks.');
  for (const block of content) {
    if (block?.type === 'exercise') validateExercise(block.exercise);
    if (block?.type === 'quiz') validateQuizShape(block);
    // videos live on YouTube; only files uploaded before that rule still play from here
    if (block?.type === 'video' && !String(block.url || '').startsWith('/media/')) throw new Error('Videos go on YouTube: add the video as a YouTube link.');
    if (block?.media !== undefined) block.media = normalizeStepMedia(block.media);
    const drawings = [block, ...(Array.isArray(block?.moves) ? block.moves : [])];
    for (const item of drawings) {
      const problems = item ? shapeProblems(item.arrows, item.circles) : [];
      if (problems.length) throw new Error(`Board drawings: ${problems[0]}`);
    }
  }
}
export async function persistLessonPages(database, lessonId, pages) {
  const ids = pages.map(page => page.id).filter(Boolean),
    { rows: removed } = await database.query(
      'SELECT id FROM lesson_pages WHERE lesson_id=$1 AND NOT(id=ANY($2::uuid[]))',
      [lessonId, ids],
    ),
    removedIds = removed.map(page => page.id);
  if (removedIds.length)
    await database.query('UPDATE lesson_progress SET page_id=NULL,page_index=0 WHERE page_id=ANY($1::uuid[])', [
      removedIds,
    ]);
  await database.query('DELETE FROM lesson_pages WHERE lesson_id=$1 AND NOT(id=ANY($2::uuid[]))', [lessonId, ids]);
  await database.query('UPDATE lesson_pages SET position=position+200 WHERE lesson_id=$1', [lessonId]);
  for (const page of pages) {
    const pageId = page.id || randomUUID(),
      { rowCount } = await database.query(
        'INSERT INTO lesson_pages(id,lesson_id,title,position,schema_version,blocks) VALUES($1,$2,$3,$4,$5,$6::jsonb) ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,position=EXCLUDED.position,schema_version=EXCLUDED.schema_version,blocks=EXCLUDED.blocks,updated_at=NOW() WHERE lesson_pages.lesson_id=EXCLUDED.lesson_id',
        [pageId, lessonId, page.title, page.position, page.schemaVersion, JSON.stringify(page.blocks)],
      );
    if (!rowCount) throw new Error('A lesson page ID is already used by another lesson.');
  }
}
/** Parse and validate a template book file into what the importer inserts. Returns the plan or { error, problems }. */
export function planImportedBook(source, label = '') {
  const parsed = parseBookText(source);
  if (parsed.errors.length)
    return {
      error: `${label}The book was not created: ${parsed.errors.length} problem${parsed.errors.length === 1 ? '' : 's'} need fixing in the text.`,
      problems: parsed.errors.slice(0, 200),
    };
  try {
    if (parsed.book.title.length > 180) throw new Error('The book title must be at most 180 characters.');
    const objectives = normalizeObjectives(parsed.book.objectives.slice(0, 20));
    const categories = normalizeCategories(parsed.book.categories || [parsed.book.category]);
    const hours = normalizeHours(parsed.book.expectedHours);
    const chapters = parsed.chapters.map(chapter => {
      if (chapter.title.length > 180)
        throw new Error(`Chapter title “${chapter.title.slice(0, 40)}…” is longer than 180 characters.`);
      return {
        title: chapter.title,
        lessons: chapter.lessons.map(lesson => {
          if (lesson.title.length > 180)
            throw new Error(`Lesson title “${lesson.title.slice(0, 40)}…” is longer than 180 characters.`);
          const pages = normalizeLessonPages({ pages: pagesFromSteps(lesson.steps) }),
            content = flattenLessonPages(pages);
          validateLessonContent(content);
          return { title: lesson.title, intro: lesson.intro, pages, content };
        }),
      };
    });
    return {
      book: parsed.book,
      objectives,
      categories: categories.length ? categories : ['Openings'],
      hours,
      chapters,
      stats: parsed.stats,
    };
  } catch (error) {
    return { error: `${label}${error.message}` };
  }
}
/** Adds whole chapters to a book, from position `start`. */
export async function insertImportedChapters(client, bookId, chapters, start = 0) {
  for (const [c, chapter] of chapters.entries()) {
    const {
      rows: [chapterRow],
    } = await client.query('INSERT INTO chapters(book_id,title,position) VALUES($1,$2,$3) RETURNING id', [
      bookId,
      chapter.title,
      start + c,
    ]);
    for (const [l, lesson] of chapter.lessons.entries()) {
      const {
        rows: [lessonRow],
      } = await client.query(
        "INSERT INTO lessons (chapter_id,title,body,pgn,starting_fen,key_idea,content,position) VALUES ($1,$2,$3,'',NULL,'',$4::jsonb,$5) RETURNING id",
        [chapterRow.id, lesson.title, lesson.intro || '', JSON.stringify(lesson.content), l],
      );
      await persistLessonPages(client, lessonRow.id, lesson.pages);
    }
  }
  await applyTrial(client, bookId);
}
