/**
 * Classes: an instructor's students, who join with a link. The instructor sees the students' names and their
 * progress in the books of the class, and nothing else about them: no email, no other book.
 */
import { randomInt } from 'node:crypto';
import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { currentUser, requireUser } from '../lib/auth.js';
import { CODE_ALPHABET, courseInstructor } from '../lib/orders.js';
import { notifyInstructor } from '../lib/instructorPage.js';
import { giveBook } from '../lib/instructorGive.js';
import { emailAboutBook } from '../lib/instructorSaleList.js';
import { siteCurrency, track } from '../features.js';
import { homeworkState, MAX_CLASSES, MAX_HOMEWORK, MAX_MEMBERS, normalizeClassCode, normalizeClassName, normalizeDue } from '../../src/commerce/classes.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An answer that is not a success, thrown so a transaction is rolled back. */
class Refused extends Error { constructor(status, message) { super(message); this.status = status; } }

async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}

const newCode = () => Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
const read = (work, value) => { try { return work(value); } catch (error) { throw new Refused(400, error.message); } };
const noClass = () => new Refused(404, 'This class is no longer there.');

/** Has the book in any language, bought or enrolled. `b` is the class's book, `m` the member. */
const HAS = `EXISTS(SELECT 1 FROM books f WHERE (f.id=b.id OR (b.edition_group IS NOT NULL AND f.edition_group=b.edition_group))
  AND (EXISTS(SELECT 1 FROM purchases p WHERE p.book_id=f.id AND p.user_id=m.user_id) OR EXISTS(SELECT 1 FROM course_enrollments e WHERE e.book_id=f.id AND e.user_id=m.user_id)))`;

/** Members get the class's free books at once: everybody can have those. Paid ones are given by the instructor. */
const openFreeBooks = (db, classId, { userId = null, bookId = null } = {}) => db.query(
  `INSERT INTO course_enrollments(user_id,book_id) SELECT m.user_id,b.id FROM class_members m JOIN class_books cb ON cb.class_id=m.class_id JOIN books b ON b.id=cb.book_id AND b.status='published' AND b.price=0
   WHERE m.class_id=$1 AND ($2::uuid IS NULL OR m.user_id=$2) AND ($3::text IS NULL OR b.id=$3) ON CONFLICT(user_id,book_id) DO NOTHING`, [classId, userId, bookId]);

// ---------------------------------------------------------------- the instructor

const classList = async ownerId => (await pool.query(
  `SELECT c.id,c.name,c.code,(SELECT COUNT(*)::int FROM class_members m WHERE m.class_id=c.id) AS students,(SELECT COUNT(*)::int FROM class_books b WHERE b.class_id=c.id) AS books
   FROM classes c WHERE c.owner_id=$1 ORDER BY c.created_at`, [ownerId])).rows;

/** The question a step asks, for the list of hard steps. */
function questionOf(content, stepId) {
  const block = (Array.isArray(content) ? content : []).find(item => item?.id === stepId);
  return String(block?.type === 'quiz' ? block.explanation || block.title || '' : block?.title || block?.text || '').replace(/\s+/g, ' ').trim().slice(0, 160);
}

/** Everything on a class's page. */
async function classPage(id) {
  const [{ rows: [info] }, { rows: books }, { rows: homework }, { rows: members }, { rows: lessons }, { rows: done }, { rows: stuck }] = await Promise.all([
    pool.query('SELECT id,name,code FROM classes WHERE id=$1', [id]),
    pool.query(`SELECT b.id,b.title,b.price::float AS price,b.status FROM class_books cb JOIN books b ON b.id=cb.book_id WHERE cb.class_id=$1 ORDER BY cb.added_at`, [id]),
    pool.query(`SELECT h.id,h.book_id AS "bookId",h.lesson_id AS "lessonId",l.title AS lesson,b.title AS book,to_char(h.due_on,'YYYY-MM-DD') AS due FROM class_homework h JOIN lessons l ON l.id=h.lesson_id JOIN books b ON b.id=h.book_id WHERE h.class_id=$1 ORDER BY h.due_on,h.created_at`, [id]),
    pool.query(
      `SELECT m.user_id AS id,u.display_name AS name,m.joined_at AS "joinedAt",
        (SELECT MAX(p.last_opened_at) FROM lesson_progress p JOIN class_books cb ON cb.book_id=p.book_id AND cb.class_id=m.class_id WHERE p.user_id=m.user_id) AS "lastActive",
        ARRAY(SELECT b.id FROM class_books cb JOIN books b ON b.id=cb.book_id WHERE cb.class_id=m.class_id AND ${HAS}) AS has
       FROM class_members m JOIN users u ON u.id=m.user_id WHERE m.class_id=$1 ORDER BY LOWER(u.display_name)`, [id]),
    pool.query(`SELECT l.id,l.title,c.book_id AS "bookId" FROM class_books cb JOIN chapters c ON c.book_id=cb.book_id JOIN lessons l ON l.chapter_id=c.id WHERE cb.class_id=$1 ORDER BY cb.added_at,c.position,l.position`, [id]),
    pool.query(`SELECT p.user_id AS "userId",p.lesson_id AS "lessonId",p.completed_at AS at FROM lesson_progress p JOIN class_books cb ON cb.book_id=p.book_id AND cb.class_id=$1 JOIN class_members m ON m.class_id=$1 AND m.user_id=p.user_id WHERE p.completed_at IS NOT NULL`, [id]),
    pool.query(
      `SELECT e.book_id AS "bookId",e.lesson_id AS "lessonId",e.step_id AS "stepId",l.title AS lesson,l.content,COUNT(*)::int AS times,COUNT(DISTINCT e.user_id)::int AS students
       FROM analytics_events e JOIN class_members m ON m.class_id=$1 AND m.user_id=e.user_id JOIN class_books cb ON cb.class_id=$1 AND cb.book_id=e.book_id JOIN lessons l ON l.id=e.lesson_id
       WHERE e.name='exercise_wrong' AND e.created_at > NOW() - INTERVAL '90 days' GROUP BY e.book_id,e.lesson_id,e.step_id,l.id ORDER BY students DESC,times DESC LIMIT 8`, [id]),
  ]);
  const finished = new Map(done.map(row => [`${row.userId} ${row.lessonId}`, row.at]));
  return {
    ...info, books, homework, lessons,
    members: members.map(member => ({
      ...member,
      done: lessons.filter(lesson => finished.has(`${member.id} ${lesson.id}`)).length,
      homework: Object.fromEntries(homework.map(item => [item.id, homeworkState(item.due, finished.get(`${member.id} ${item.lessonId}`) || null)])),
    })),
    stuck: stuck.map(({ content, ...row }) => ({ ...row, question: questionOf(content, row.stepId) })),
  };
}

/** A published book by this instructor. A private copy or a draft never reaches a class. */
async function ownPublished(db, user, bookId) {
  const { rows: [book] } = await db.query("SELECT id,title,price::float AS price,edition_group,language FROM books WHERE id=$1 AND status='published' AND draft_of IS NULL", [String(bookId || '')]);
  if (!book || (await courseInstructor(db, book.id))?.id !== user.id) throw new Refused(403, 'Choose one of your published books.');
  return book;
}

/** Opens a paid book for the members who do not have it yet. Returns how many got it. */
async function giveToClass(user, classId, bookId, paid) {
  const book = await ownPublished(pool, user, bookId);
  if (!(await pool.query('SELECT 1 FROM class_books WHERE class_id=$1 AND book_id=$2', [classId, book.id])).rowCount) throw new Refused(404, 'This book is not in the class.');
  const currency = await siteCurrency(pool);
  const { rows: members } = await pool.query(`SELECT m.user_id AS id FROM class_members m JOIN books b ON b.id=$2 WHERE m.class_id=$1 AND NOT ${HAS} ORDER BY m.user_id`, [classId, book.id]);
  let given = 0;
  // one student at a time: a problem with one leaves the others with their book
  for (const { id } of members) {
    const person = await transaction(async client => {
      const { rows: [student] } = await client.query('SELECT u.id,u.email,u.display_name AS name FROM users u JOIN class_members m ON m.user_id=u.id AND m.class_id=$2 WHERE u.id=$1 FOR NO KEY UPDATE OF u', [id, classId]);
      return student && await giveBook(client, { person: student, book, seller: user.id, currency, free: !paid }) ? student : null;
    });
    if (!person) continue;
    given += 1;
    await track(pool, 'purchase', { userId: person.id, bookId: book.id });
    emailAboutBook('bookGiven', { to: person.email, name: person.name, title: book.title, language: book.language, path: `/courses/${encodeURIComponent(book.id)}` });
  }
  return given;
}

async function instructorRoute(req, res, url) {
  const user = await requireUser(req, res);
  if (!user) return;
  if (user.role !== 'instructor') throw new Refused(403, 'Only instructors can do this.');
  const { method } = req;
  const [, , , id, part, item, action] = url.pathname.split('/').map(decodeURIComponent);

  if (!id) {
    if (method === 'GET') return send(res, 200, await classList(user.id));
    if (method !== 'POST') throw new Refused(404, 'Not found.');
    const name = read(normalizeClassName, (await body(req)).name);
    const made = await transaction(async client => {
      await client.query('SELECT 1 FROM users WHERE id=$1 FOR NO KEY UPDATE', [user.id]); // two at once cannot pass the limit
      if ((await client.query('SELECT 1 FROM classes WHERE owner_id=$1', [user.id])).rowCount >= MAX_CLASSES) throw new Refused(409, 'You have reached the limit of classes. Delete one you no longer teach.');
      return (await client.query('INSERT INTO classes(owner_id,name,code) VALUES($1,$2,$3) RETURNING id', [user.id, name, newCode()])).rows[0];
    });
    return send(res, 201, await classPage(made.id));
  }
  if (!UUID.test(id) || !(await pool.query('SELECT 1 FROM classes WHERE id=$1 AND owner_id=$2', [id, user.id])).rowCount) throw noClass();
  const answer = async (status = 200, more = {}) => send(res, status, { ...await classPage(id), ...more });

  if (!part) {
    if (method === 'GET') return answer();
    if (method === 'PATCH') {
      await pool.query('UPDATE classes SET name=$2 WHERE id=$1', [id, read(normalizeClassName, (await body(req)).name)]);
      return answer();
    }
    if (method === 'DELETE') {
      await pool.query('DELETE FROM classes WHERE id=$1', [id]);
      return send(res, 200, { ok: true });
    }
  }
  if (part === 'code' && method === 'POST' && !item) {
    await pool.query('UPDATE classes SET code=$2 WHERE id=$1', [id, newCode()]);
    return answer();
  }
  if (part === 'members' && item && method === 'DELETE') {
    if (UUID.test(item)) await pool.query('DELETE FROM class_members WHERE class_id=$1 AND user_id=$2', [id, item]);
    return answer();
  }
  if (part === 'books') {
    if (method === 'POST' && !item) {
      const book = await ownPublished(pool, user, (await body(req)).bookId);
      await pool.query('INSERT INTO class_books(class_id,book_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [id, book.id]);
      await openFreeBooks(pool, id, { bookId: book.id });
      return answer(201);
    }
    if (method === 'POST' && action === 'give') {
      const { paid } = await body(req);
      if (typeof paid !== 'boolean') throw new Refused(400, 'Say whether the students paid you.');
      const given = await giveToClass(user, id, item, paid);
      return answer(200, { given });
    }
    if (method === 'DELETE' && item) {
      await transaction(async client => {
        await client.query('DELETE FROM class_homework WHERE class_id=$1 AND book_id=$2', [id, item]);
        await client.query('DELETE FROM class_books WHERE class_id=$1 AND book_id=$2', [id, item]);
      });
      return answer();
    }
  }
  if (part === 'homework') {
    if (method === 'POST' && !item) {
      const data = await body(req);
      const due = read(normalizeDue, data.due);
      const { rows: [lesson] } = UUID.test(data.lessonId) ? await pool.query(
        "SELECT l.id,b.id AS book FROM lessons l JOIN chapters c ON c.id=l.chapter_id JOIN books b ON b.id=c.book_id AND b.status='published' JOIN class_books cb ON cb.book_id=b.id AND cb.class_id=$2 WHERE l.id=$1", [data.lessonId, id]) : { rows: [] };
      if (!lesson) throw new Refused(400, 'Choose a lesson from a book of this class.');
      if ((await pool.query('SELECT 1 FROM class_homework WHERE class_id=$1', [id])).rowCount >= MAX_HOMEWORK) throw new Refused(409, 'This class has too much homework. Delete some of the old ones.');
      await pool.query('INSERT INTO class_homework(class_id,book_id,lesson_id,due_on) VALUES($1,$2,$3,$4) ON CONFLICT(class_id,lesson_id) DO UPDATE SET due_on=EXCLUDED.due_on', [id, lesson.book, lesson.id, due]);
      return answer(201);
    }
    if (method === 'DELETE' && item) {
      if (UUID.test(item)) await pool.query('DELETE FROM class_homework WHERE class_id=$1 AND id=$2', [id, item]);
      return answer();
    }
  }
  throw new Refused(404, 'Not found.');
}

// ---------------------------------------------------------------- the student

async function joinRoute(req, res, url) {
  const code = normalizeClassCode(decodeURIComponent(url.pathname.slice('/api/join/'.length)));
  const { rows: [found] } = code ? await pool.query("SELECT c.id,c.name,c.owner_id,u.display_name AS teacher FROM classes c JOIN users u ON u.id=c.owner_id AND u.role='instructor' WHERE c.code=$1", [code]) : { rows: [] };
  const missing = new Refused(404, 'This class link does not work. Ask your coach for a new one.');
  if (req.method === 'GET') {
    if (!found) throw missing;
    const user = await currentUser(req);
    const member = Boolean(user) && (await pool.query('SELECT 1 FROM class_members WHERE class_id=$1 AND user_id=$2', [found.id, user.id])).rowCount > 0;
    return send(res, 200, { name: found.name, teacher: found.teacher, member, own: user?.id === found.owner_id });
  }
  const user = await requireUser(req, res);
  if (!user) return;
  if (!found) throw missing;
  if (found.owner_id === user.id) throw new Refused(409, 'This is your own class.');
  const fresh = await transaction(async client => {
    await client.query('SELECT 1 FROM classes WHERE id=$1 FOR NO KEY UPDATE', [found.id]);
    if ((await client.query('SELECT 1 FROM class_members WHERE class_id=$1 AND user_id<>$2', [found.id, user.id])).rowCount >= MAX_MEMBERS) throw new Refused(409, 'This class is full. Tell your coach.');
    const { rowCount } = await client.query('INSERT INTO class_members(class_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [found.id, user.id]);
    await openFreeBooks(client, found.id, { userId: user.id });
    return rowCount > 0;
  });
  if (fresh) notifyInstructor(pool, found.owner_id, 'member', { room: found.name, student: user.name }, '/studio');
  return send(res, 200, { name: found.name, teacher: found.teacher, member: true });
}

/** The top of My library: the student's classes, and homework that is open or was due in the last month. */
async function myHomework(req, res) {
  const user = await requireUser(req, res);
  if (!user) return;
  const [{ rows: classes }, { rows: homework }] = await Promise.all([
    pool.query("SELECT c.id,c.name,u.display_name AS teacher FROM class_members m JOIN classes c ON c.id=m.class_id JOIN users u ON u.id=c.owner_id AND u.role='instructor' WHERE m.user_id=$1 ORDER BY m.joined_at", [user.id]),
    pool.query(
      `SELECT h.id,h.class_id AS "classId",h.book_id AS "bookId",h.lesson_id AS "lessonId",l.title AS lesson,b.title AS book,to_char(h.due_on,'YYYY-MM-DD') AS due,p.completed_at AS "doneAt",${HAS} AS "hasBook"
       FROM class_members m JOIN class_homework h ON h.class_id=m.class_id JOIN classes c ON c.id=m.class_id JOIN users u ON u.id=c.owner_id AND u.role='instructor'
       JOIN lessons l ON l.id=h.lesson_id JOIN books b ON b.id=h.book_id AND b.status='published' LEFT JOIN lesson_progress p ON p.lesson_id=h.lesson_id AND p.user_id=m.user_id
       WHERE m.user_id=$1 AND h.due_on > CURRENT_DATE - 30 ORDER BY h.due_on,h.created_at LIMIT 100`, [user.id]),
  ]);
  return send(res, 200, { classes, homework: homework.map(({ doneAt, ...row }) => ({ ...row, state: homeworkState(row.due, doneAt) })) });
}

export async function handleClassRoute(req, res, url) {
  const { pathname } = url, { method } = req;
  const leave = pathname.match(/^\/api\/classes\/([^/]+)\/me$/);
  const join = /^\/api\/join\/[^/]+$/.test(pathname) && ['GET', 'POST'].includes(method);
  if (!join && pathname !== '/api/homework' && pathname !== '/api/classes' && !pathname.startsWith('/api/classes/')) return NOT_HANDLED;
  try {
    if (join) return await joinRoute(req, res, url);
    if (pathname === '/api/homework') return method === 'GET' ? await myHomework(req, res) : NOT_HANDLED;
    if (leave && method === 'DELETE') {
      const user = await requireUser(req, res);
      if (!user) return;
      if (UUID.test(leave[1])) await pool.query('DELETE FROM class_members WHERE class_id=$1 AND user_id=$2', [leave[1], user.id]);
      return send(res, 200, { ok: true });
    }
    return await instructorRoute(req, res, url);
  } catch (error) {
    if (error instanceof Refused) return send(res, error.status, { error: error.message });
    if (error instanceof URIError) return send(res, 404, { error: 'Not found.' });
    throw error;
  }
}
