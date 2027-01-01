import { normalizeLessonNotes } from '../../src/courses/bookChecks.js';
import { normalizePlayProductId } from '../../src/commerce/playProducts.js';
import { createHash, randomUUID } from 'node:crypto';

/** Book imports of the last two minutes, per person and file: a repeat returns the first result. */
const recentImports = new Map();
const IMPORT_REPEAT_MS = 2 * 60 * 1000;
import { pool } from '../../db/pool.js';
import { normalizePractice } from '../../src/openingbot/strength.js';
import { isExactReorder } from '../../src/courses/order.js';
import { normalizeCategories, normalizeHours, normalizeObjectives } from '../../src/courses/metadata.js';
import { normalizePricing } from '../../src/commerce/discount.js';
import { flattenLessonPages, normalizeLessonPages } from '../../src/courses/pages.js';
import { normalizeFreePuzzles, translateFreePuzzles } from '../../src/courses/lessonPuzzles.js';
import { normalizeCoverDesign } from '../../src/courses/cover.js';
import { normalizeBadgeSettings } from '../../src/courses/badge.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { requireAdmin, requireCourseManager, requireBookEditor, requireBookManager } from '../lib/auth.js';
import { DRAFTS_FULL, draftsFull, emailAdminsBookReview } from '../lib/instructors.js';
import { emailAboutBook } from '../lib/instructorSaleList.js';
import { FEE_ERROR, feeMissing, feePaidSql, instructorSoldSql } from '../lib/instructorSales.js';
import { courseInstructor } from '../lib/orders.js';
import { notifyInstructor } from '../lib/instructorPage.js';
import {
  validBookInput,
  validateLessonContent,
  persistLessonPages,
  planImportedBook,
  insertImportedChapters,
} from '../lib/catalog.js';
import { applyTrial } from '../lib/trial.js';
import { outlineChapters } from '../../src/courses/outlines.js';

/** Copies the puzzles marked free in `bookId` to the same puzzles in its other language editions (`drafts`: only the unpublished ones). */
export async function syncFreePuzzles(db, bookId, { drafts = false } = {}) {
  const { rows: editions } = await db.query(
    `SELECT id,free_puzzles FROM books WHERE id=$1 OR (edition_group IS NOT NULL AND edition_group=(SELECT edition_group FROM books WHERE id=$1)${drafts ? " AND status='draft'" : ''})`,
    [bookId],
  );
  if (editions.length < 2) return;
  const { rows } = await db.query(
    'SELECT c.book_id,c.id AS chapter,l.id,l.content FROM chapters c LEFT JOIN lessons l ON l.chapter_id=c.id WHERE c.book_id=ANY($1) ORDER BY c.position,c.id,l.position,l.id',
    [editions.map(row => row.id)],
  );
  const chaptersOf = id => {
    const chapters = new Map();
    for (const row of rows) if (row.book_id === id) {
      if (!chapters.has(row.chapter)) chapters.set(row.chapter, { lessons: [] });
      if (row.id) chapters.get(row.chapter).lessons.push({ id: row.id, content: row.content });
    }
    return [...chapters.values()];
  };
  const keys = editions.find(row => row.id === bookId)?.free_puzzles || [];
  const from = chaptersOf(bookId);
  for (const other of editions) if (other.id !== bookId) await db.query('UPDATE books SET free_puzzles=$2 WHERE id=$1', [other.id, translateFreePuzzles(keys, from, chaptersOf(other.id))]);
}

/** The longest each text of a book may be; the database itself has no limit. */
const TEXT_LIMITS = { author: 180, description: 20_000, category: 80, level: 80, duration: 80, cover: 400, coverImage: 2_000, coverType: 20 };

/** Book import, editions, books, chapters and lessons (course managers). Returns NOT_HANDLED when the request is for another route. */
export async function handleAuthoringRoute(req, res, url) {
  if (req.method === 'POST' && url.pathname === '/api/books/import') {
    // Text book import: the server re-parses each source with the same parser the preview used,
    // and creates the whole book in one transaction — or nothing at all. An optional second file
    // in the other language becomes a linked edition of the same course. Admins only.
    const creator = await requireAdmin(req, res);
    if (!creator) return;
    const data = await body(req);
    if (typeof data.text !== 'string' || !data.text.trim())
      return send(res, 400, { error: 'Upload the book text first.' });
    const sources = [data.text];
    if (typeof data.secondText === 'string' && data.secondText.trim()) sources.push(data.secondText);
    const plans = [];
    for (const [index, source] of sources.entries()) {
      const planned = planImportedBook(source, sources.length > 1 ? (index ? 'Second file: ' : 'First file: ') : '');
      if (planned.error) return send(res, 400, planned);
      plans.push(planned);
    }
    if (plans.length === 2 && plans[0].book.language === plans[1].book.language)
      return send(res, 400, {
        error:
          'The two files must be in different languages: set LANGUAGE: English in one and LANGUAGE: Arabic in the other.',
      });
    // The same file sent twice (a double click, or a retry after a slow answer) creates the book once.
    const importKey = `${creator.id}:${createHash('sha256').update(sources.join('\u0000')).digest('hex')}`;
    const earlier = recentImports.get(importKey);
    if (earlier && Date.now() - earlier.at < IMPORT_REPEAT_MS) {
      const first = await earlier.result.catch(() => null);
      // only while that book still exists: deleting it and importing again makes a new one
      if (first && (await pool.query('SELECT 1 FROM books WHERE id=$1', [first.id])).rowCount)
        return send(res, 200, { ...first, repeated: true });
    }
    if (await draftsFull(pool, creator)) return send(res, 409, { error: DRAFTS_FULL });
    const group = plans.length > 1 ? randomUUID() : null,
      ids = [],
      work = (async () => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          for (const plan of plans) {
            const book = plan.book,
              id = `book-${randomUUID()}`;
            ids.push(id);
            await client.query(
              `INSERT INTO books (id,title,author,description,category,categories,expected_hours,level,price,cover,duration,objectives,status,language,created_by,edition_group) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'cover-new','New book',$10,'draft',$11,$12,$13)`,
              [
                id,
                book.title.trim(),
                book.author,
                book.description,
                plan.categories[0],
                plan.categories,
                plan.hours,
                book.level,
                book.price,
                JSON.stringify(plan.objectives),
                book.language,
                creator.id,
                group,
              ],
            );
            await insertImportedChapters(client, id, plan.chapters);
          }
          await client.query('COMMIT');
          return { id: ids[0], ids, stats: plans[0].stats };
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
      })();
    for (const [key, entry] of recentImports) if (Date.now() - entry.at > IMPORT_REPEAT_MS) recentImports.delete(key);
    recentImports.set(importKey, { at: Date.now(), result: work });
    try {
      return send(res, 201, await work);
    } catch (error) {
      recentImports.delete(importKey);
      throw error;
    }
  }
  const editionImportMatch = url.pathname.match(/^\/api\/books\/([^/]+)\/edition\/import$/);
  if (req.method === 'POST' && editionImportMatch) {
    // Upload the same course in the other language from a template file. The translation becomes
    // (or replaces the content of) this course's edition in that language; price, cover, level,
    // categories and publishing state are taken from this course. Admins only.
    const manager = await requireAdmin(req, res);
    if (!manager) return;
    const data = await body(req);
    if (typeof data.text !== 'string' || !data.text.trim())
      return send(res, 400, { error: 'Upload the translated book text first.' });
    const plan = planImportedBook(data.text, '');
    if (plan.error) return send(res, 400, plan);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const {
        rows: [self],
      } = await client.query('SELECT * FROM books WHERE id=$1 FOR UPDATE', [editionImportMatch[1]]);
      if (!self) {
        await client.query('ROLLBACK');
        return send(res, 404, { error: 'Course not found.' });
      }
      const language = ['en', 'ar'].includes(data.language) ? data.language : plan.book.language;
      if (language === self.language) {
        await client.query('ROLLBACK');
        const name = language === 'ar' ? 'Arabic' : 'English',
          other = language === 'ar' ? 'English' : 'Arabic';
        return send(res, 400, {
          error: `This file says LANGUAGE: ${name}, the same language as this course. Set LANGUAGE: ${other} at the top of the translated file.`,
        });
      }
      const group = self.edition_group || randomUUID();
      if (!self.edition_group) await client.query('UPDATE books SET edition_group=$1 WHERE id=$2', [group, self.id]);
      const {
        rows: [existing],
      } = await client.query('SELECT id FROM books WHERE edition_group=$1 AND language=$2 AND id<>$3 FOR UPDATE', [
        group,
        language,
        self.id,
      ]);
      // what an instructor imports is read by an admin before students see it
      if (manager.role !== 'admin' && (self.status === 'published' || existing)) {
        const { rowCount: live } = await client.query("SELECT 1 FROM books WHERE id = ANY($1::text[]) AND status='published'", [[self.id, existing?.id].filter(Boolean)]);
        if (live) {
          await client.query('ROLLBACK');
          return send(res, 409, { error: 'This book is published, so only an admin can import its translation.' });
        }
      }
      let id;
      if (existing) {
        id = existing.id;
        await client.query(
          'UPDATE books SET title=$2,author=$3,description=$4,objectives=$5,updated_at=NOW() WHERE id=$1',
          [
            id,
            plan.book.title.trim(),
            plan.book.author || self.author,
            plan.book.description,
            JSON.stringify(plan.objectives),
          ],
        );
        await client.query('DELETE FROM chapters WHERE book_id=$1', [id]);
      } else {
        id = `book-${randomUUID()}`;
        await client.query(
          `INSERT INTO books (id,title,author,description,category,categories,expected_hours,level,price,list_price,cover,cover_image,cover_media_type,duration,objectives,status,language,created_by,edition_group)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
          [
            id,
            plan.book.title.trim(),
            plan.book.author || self.author,
            plan.book.description,
            self.category,
            self.categories,
            self.expected_hours,
            self.level,
            self.price,
            self.list_price,
            self.cover,
            self.cover_image,
            self.cover_media_type,
            self.duration,
            JSON.stringify(plan.objectives),
            self.status === 'archived' ? 'draft' : self.status,
            language,
            self.created_by,
            group,
          ],
        );
      }
      await insertImportedChapters(client, id, plan.chapters);
      await syncFreePuzzles(client, self.id);
      await client.query('COMMIT');
      return send(res, existing ? 200 : 201, { ok: true, id, replaced: Boolean(existing), stats: plan.stats });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  const editionMatch = url.pathname.match(/^\/api\/books\/([^/]+)\/edition$/);
  if (req.method === 'PUT' && editionMatch) {
    // Link this course with its translation (or unlink it with otherId: null).
    const linker = await requireBookManager(req, res, editionMatch[1]);
    if (!linker) return;
    const data = await body(req);
    if (linker.role !== 'admin' && data.otherId &&
      !(await pool.query('SELECT 1 FROM books WHERE id=$1 AND created_by=$2', [String(data.otherId), linker.id])).rowCount)
      return send(res, 403, { error: 'You can only link books you created.' });
    if ((await pool.query('SELECT 1 FROM books WHERE id = ANY($1::text[]) AND draft_of IS NOT NULL', [[editionMatch[1], String(data.otherId || '')]])).rowCount)
      return send(res, 409, { error: 'This is a private copy. Update the published book from it instead.' });
    if (linker.role !== 'admin' && (await pool.query("SELECT 1 FROM books WHERE id = ANY($1::text[]) AND status='published'", [[editionMatch[1], String(data.otherId || '')]])).rowCount)
      return send(res, 409, { error: 'One of these books is published, so an admin links or separates them. Write to us.' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const {
        rows: [self],
      } = await client.query('SELECT id,language,edition_group FROM books WHERE id=$1 FOR UPDATE', [editionMatch[1]]);
      if (!self) {
        await client.query('ROLLBACK');
        return send(res, 404, { error: 'Course not found.' });
      }
      if (!data.otherId) {
        // the fee covered both as one book. On its own, a paid book whose own fee is not marked goes back to drafts
        if (self.edition_group)
          await client.query(
            `UPDATE books b SET status='draft' WHERE b.edition_group=$1 AND b.status='published' AND b.fee_paid_at IS NULL AND ${instructorSoldSql('b')} AND ${feePaidSql('b')}`,
            [self.edition_group],
          );
        // a course on its own gets its own Google Play product: it no longer shares the old one
        await client.query('UPDATE books SET edition_group=NULL,play_product_id=NULL WHERE id=$1 AND edition_group IS NOT NULL', [self.id]);
        await client.query('UPDATE books SET edition_group=NULL WHERE id=$1', [self.id]);
        if (self.edition_group)
          await client.query(
            'UPDATE books SET edition_group=NULL WHERE edition_group=$1 AND (SELECT COUNT(*) FROM books x WHERE x.edition_group=$1)<2',
            [self.edition_group],
          );
        await client.query('COMMIT');
        return send(res, 200, { ok: true, editionGroup: null });
      }
      const {
        rows: [other],
      } = await client.query('SELECT id,language,edition_group FROM books WHERE id=$1 FOR UPDATE', [
        String(data.otherId),
      ]);
      if (!other || other.id === self.id) {
        await client.query('ROLLBACK');
        return send(res, 404, { error: 'Choose another course to link.' });
      }
      if (other.language === self.language) {
        await client.query('ROLLBACK');
        return send(res, 400, { error: 'Linked editions must be in different languages.' });
      }
      const group = self.edition_group || other.edition_group || randomUUID();
      const {
        rows: [clash],
      } = await client.query('SELECT id FROM books WHERE edition_group=$1 AND language=$2 AND id<>$3', [
        group,
        other.language,
        other.id,
      ]);
      if (clash) {
        await client.query('ROLLBACK');
        return send(res, 409, { error: 'This course already has an edition in that language.' });
      }
      await client.query('UPDATE books SET edition_group=$1 WHERE id IN ($2,$3)', [group, self.id, other.id]);
      // linked editions sell as one Google Play product, the English edition's when both had one
      await client.query(
        `UPDATE books SET play_product_id=(SELECT play_product_id FROM books WHERE edition_group=$1 AND play_product_id IS NOT NULL ORDER BY (language='en') DESC, created_at LIMIT 1) WHERE edition_group=$1`,
        [group],
      );
      // linking must not turn a live book of the store into an instructor's book without the fee
      const { rowCount: unpaid } = await client.query(
        `SELECT 1 FROM books b WHERE b.edition_group=$1 AND b.status='published' AND ${instructorSoldSql('b')} AND NOT ${feePaidSql('b')}`, [group]);
      if (unpaid) {
        await client.query('ROLLBACK');
        return send(res, 409, { error: FEE_ERROR });
      }
      await client.query('COMMIT');
      return send(res, 200, { ok: true, editionGroup: group });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  if (req.method === 'POST' && url.pathname === '/api/books') {
    const creator = await requireCourseManager(req, res);
    if (!creator) return;
    const data = await body(req);
    if (!validBookInput(data)) return send(res, 400, { error: 'A book title is required (max 180 characters).' });
    const status = creator.role === 'admin' ? data.status || 'draft' : 'draft';
    if (!['draft', 'published'].includes(status))
      return send(res, 400, { error: 'New books can be saved as drafts or published.' });
    if (data.language !== undefined && !['en', 'ar'].includes(data.language))
      return send(res, 400, { error: 'Course language must be en or ar.' });
    let objectives, categories, hours;
    try {
      objectives = normalizeObjectives(data.objectives || []);
      categories = normalizeCategories(data.categories ?? [data.category || 'Openings']);
      hours = normalizeHours(data.expectedHours);
    } catch (error) {
      return send(res, 400, { error: error.message });
    }
    if (!categories.length) categories = ['Openings'];
    // chapters and lessons to start from (src/courses/outlines.js)
    const chapters = data.outline === undefined ? [] : outlineChapters(data.outline, data.language);
    if (!chapters) return send(res, 400, { error: 'Unknown outline.' });
    if (await draftsFull(pool, creator)) return send(res, 409, { error: DRAFTS_FULL });
    const id = (creator.role === 'admin' && data.id) || `book-${randomUUID()}`;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // an instructor's new book starts with what they wrote about themselves
      const bio = creator.role === 'instructor' ? (await client.query("SELECT instructor_profile->>'bio' AS bio FROM users WHERE id=$1", [creator.id])).rows[0]?.bio : null;
      const { rows } = await client.query(
        `INSERT INTO books (id,title,author,description,category,level,price,list_price,cover,cover_image,cover_media_type,duration,objectives,status,language,created_by,categories,expected_hours)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`,
        [
          id,
          data.title.trim(),
          data.author || '',
          data.description || '',
          categories[0],
          data.level || 'Beginner',
          Math.max(0, Number(data.price) || 0),
          data.was || null,
          data.cover || 'cover-new',
          data.coverImage || null,
          data.coverType || 'image',
          data.duration || 'New book',
          JSON.stringify(objectives),
          status,
          data.language || 'en',
          creator.id,
          categories,
          hours,
        ],
      );
      if (bio) await client.query('UPDATE books SET author_bio=$2 WHERE id=$1', [id, bio]);
      await insertImportedChapters(client, id, chapters);
      const { rows: [first] } = await client.query('SELECT l.id FROM lessons l JOIN chapters c ON c.id=l.chapter_id WHERE c.book_id=$1 ORDER BY c.position,l.position LIMIT 1', [id]);
      await client.query('COMMIT');
      return send(res, 201, { id: rows[0].id, ...(first ? { lessonId: first.id } : {}) });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  const bookMatch = url.pathname.match(/^\/api\/books\/([^/]+)$/);
  if (req.method === 'DELETE' && bookMatch) {
    const remover = await requireBookManager(req, res, bookMatch[1]);
    if (!remover) return;
    // ?editions=all deletes the course in every language (the Studio's "Delete book"); without it,
    // only this edition goes (removing a translation). A course that was ever ordered stays.
    const all = url.searchParams.get('editions') === 'all';
    const { rows: targets } = await pool.query(
      all
        ? 'SELECT id FROM books WHERE id=$1 OR (edition_group IS NOT NULL AND edition_group=(SELECT edition_group FROM books WHERE id=$1))'
        : 'SELECT id FROM books WHERE id=$1',
      [bookMatch[1]],
    );
    if (!targets.length) return send(res, 404, { error: 'Book not found.' });
    const ids = targets.map(row => row.id);
    // a live course has learners: only an admin takes it down
    if (remover.role !== 'admin' && (await pool.query("SELECT 1 FROM books WHERE id = ANY($1::text[]) AND status='published'", [ids])).rowCount)
      return send(res, 409, { error: 'This book is published, so only an admin can delete it.' });
    if ((await pool.query('SELECT 1 FROM order_items WHERE book_id = ANY($1::text[]) LIMIT 1', [ids])).rowCount)
      return send(res, 409, { error: 'This book is part of an order, so it cannot be deleted. Move it back to drafts instead.' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: group } = await client.query('SELECT edition_group FROM books WHERE id=$1', [bookMatch[1]]);
      await client.query('DELETE FROM books WHERE id = ANY($1::text[])', [ids]);
      // a translation left on its own is a plain book again
      if (group[0]?.edition_group)
        await client.query(
          'UPDATE books SET edition_group=NULL WHERE edition_group=$1 AND (SELECT COUNT(*) FROM books x WHERE x.edition_group=$1)<2',
          [group[0].edition_group],
        );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    return send(res, 200, { ok: true, ids });
  }
  if (req.method === 'PATCH' && bookMatch) {
    const manager = await requireBookEditor(req, res, bookMatch[1]);
    if (!manager) return;
    const data = await body(req);
    // the private copy of a published book: it is not sold, reviewed or published itself
    const { rows: [target] } = await pool.query('SELECT draft_of FROM books WHERE id=$1', [bookMatch[1]]);
    if (target?.draft_of) {
      if (['status', 'review', 'feePaid', 'playProductId'].some(key => data[key] !== undefined)) return send(res, 409, { error: 'This is a private copy. Update the published book from it instead.' });
      delete data.language;
    }
    // the Google Play product: set by an admin, since it must match the Play Console
    if (data.playProductId !== undefined) {
      if (manager.role !== 'admin') return send(res, 403, { error: 'Only an admin can link a course to Google Play.' });
      try { data.playProductId = normalizePlayProductId(data.playProductId) || null; } catch (error) { return send(res, 400, { error: error.message }); }
      // one product per course: its language editions share it, anything else may not
      if (data.playProductId && (await pool.query('SELECT 1 FROM books o WHERE o.play_product_id=$1 AND o.id<>$2 AND (o.edition_group IS NULL OR o.edition_group IS DISTINCT FROM (SELECT edition_group FROM books WHERE id=$2))', [data.playProductId, bookMatch[1]])).rowCount)
        return send(res, 409, { error: 'Another course already uses that Google Play product ID.' });
    }
    // the one-time fee is paid outside the app; an admin marks it
    if (data.feePaid !== undefined) {
      if (manager.role !== 'admin') return send(res, 403, { error: 'Only an admin can mark the fee as paid.' });
      if (typeof data.feePaid !== 'boolean') return send(res, 400, { error: 'No supported changes provided.' });
    }
    if (data.title !== undefined && !validBookInput(data)) return send(res, 400, { error: 'Book title is required.' });
    if (data.language !== undefined && !['en', 'ar'].includes(data.language))
      return send(res, 400, { error: 'Course language must be en or ar.' });
    if (data.authorBio !== undefined) {
      if (typeof data.authorBio !== 'string' || data.authorBio.length > 3000)
        return send(res, 400, { error: 'The instructor bio must be text of at most 3000 characters.' });
      data.authorBio = data.authorBio.trim();
    }
    let objectives;
    if (data.objectives !== undefined) {
      try {
        objectives = normalizeObjectives(data.objectives);
      } catch (error) {
        return send(res, 400, { error: error.message });
      }
    }
    try {
      const pricing = normalizePricing(data);
      if (pricing.price !== undefined) data.price = pricing.price;
      if (pricing.was !== undefined) data.was = pricing.was;
    } catch (error) {
      return send(res, 400, { error: error.message });
    }
    for (const [key, max] of Object.entries(TEXT_LIMITS))
      if (data[key] != null && (typeof data[key] !== 'string' || data[key].length > max)) return send(res, 400, { error: 'One of the texts is too long.' });
    const allowed = {
      title: 'title',
      author: 'author',
      language: 'language',
      description: 'description',
      level: 'level',
      price: 'price',
      was: 'list_price',
      duration: 'duration',
      authorBio: 'author_bio',
      cover: 'cover',
      coverImage: 'cover_image',
      coverType: 'cover_media_type',
      objectives: 'objectives',
      playProductId: 'play_product_id',
    };
    const sets = [],
      values = [];
    if (data.category !== undefined && data.categories === undefined) {
      values.push(data.category);
      sets.push(`category=$${values.length}`);
    }
    for (const [key, col] of Object.entries(allowed))
      if (data[key] !== undefined) {
        values.push(key === 'objectives' ? JSON.stringify(objectives) : data[key]);
        sets.push(`${col}=$${values.length}`);
      }
    if (data.categories !== undefined) {
      let categories;
      try {
        categories = normalizeCategories(data.categories);
      } catch (error) {
        return send(res, 400, { error: error.message });
      }
      if (!categories.length) return send(res, 400, { error: 'Choose at least one category.' });
      values.push(categories);
      sets.push(`categories=$${values.length}`);
      values.push(categories[0]);
      sets.push(`category=$${values.length}`);
    }
    if (data.expectedHours !== undefined) {
      let hours;
      try {
        hours = normalizeHours(data.expectedHours);
      } catch (error) {
        return send(res, 400, { error: error.message });
      }
      values.push(hours);
      sets.push(`expected_hours=$${values.length}`);
    }
    if (data.badge !== undefined) {
      let badge;
      try {
        badge = normalizeBadgeSettings(data.badge);
      } catch (error) {
        return send(res, 400, { error: error.message });
      }
      values.push(badge === null ? null : JSON.stringify(badge));
      sets.push(`badge=$${values.length}::jsonb`);
    }
    if (data.coverDesign !== undefined) {
      let design;
      try {
        design = normalizeCoverDesign(data.coverDesign);
      } catch (error) {
        return send(res, 400, { error: error.message });
      }
      values.push(design === null ? null : JSON.stringify(design));
      sets.push(`cover_design=$${values.length}::jsonb`);
    }
    if (data.practice !== undefined) {
      let practice;
      try {
        practice = normalizePractice(data.practice);
      } catch (error) {
        return send(res, 400, { error: error.message });
      }
      values.push(practice === null ? null : JSON.stringify(practice));
      sets.push(`practice=$${values.length}::jsonb`);
    }
    if (data.freePuzzles !== undefined) {
      try {
        values.push(normalizeFreePuzzles(data.freePuzzles));
      } catch (error) {
        return send(res, 400, { error: error.message });
      }
      sets.push(`free_puzzles=$${values.length}`);
    }
    if (data.status !== undefined) {
      if (manager.role !== 'admin') return send(res, 403, { error: 'An admin publishes your book after a review. Send it for review instead.' });
      if (!['draft', 'published', 'archived'].includes(data.status))
        return send(res, 400, { error: 'Invalid book status.' });
      values.push(data.status);
      sets.push(`status=$${values.length}`);
      // published (or taken down): the review is over
      sets.push('review_requested_at=NULL');
      if (data.status === 'published') sets.push("review_note=NULL,review_lesson_notes='[]'");
    }
    // an instructor's draft, sent to the admins to publish (or taken back)
    if (data.review !== undefined && data.status === undefined) {
      if (typeof data.review !== 'boolean') return send(res, 400, { error: 'Invalid review request.' });
      const { rows: [current] } = await pool.query('SELECT status FROM books WHERE id=$1', [bookMatch[1]]);
      if (data.review && current?.status !== 'draft') return send(res, 409, { error: 'Only a draft can be sent for review.' });
      if (data.review && (await pool.query(`SELECT 1 FROM books b JOIN users u ON u.id=$2 AND u.role='instructor' WHERE b.id=$1 AND b.price>0 AND u.whatsapp IS NULL`, [bookMatch[1], manager.id])).rowCount)
        return send(res, 409, { error: 'Add your WhatsApp number first, so students can buy the book from you.' });
      sets.push(data.review ? 'review_requested_at=NOW()' : 'review_requested_at=NULL');
      if (data.review) sets.push("review_note=NULL,review_lesson_notes='[]'");
      // an admin sends it back with what to change
      else if (data.reviewNote !== undefined) {
        const note = typeof data.reviewNote === 'string' ? data.reviewNote.trim() : '';
        if (manager.role !== 'admin') return send(res, 403, { error: 'Only an admin can send a book back.' });
        if (current?.status !== 'draft') return send(res, 409, { error: 'Only a draft can be sent back.' });
        let lessonNotes;
        try {
          const { rows } = await pool.query('SELECT l.id FROM lessons l JOIN chapters c ON c.id=l.chapter_id WHERE c.book_id=$1', [bookMatch[1]]);
          lessonNotes = normalizeLessonNotes(data.lessonNotes, rows.map(row => row.id));
        } catch (error) { return send(res, 400, { error: error.message }); }
        if ((!note && !lessonNotes.length) || note.length > 2000) return send(res, 400, { error: 'Write what to change, in up to 2,000 characters.' });
        values.push(note, JSON.stringify(lessonNotes));
        sets.push(`review_note=$${values.length - 1},review_lesson_notes=$${values.length}::jsonb`);
      }
    }
    if (data.feePaid !== undefined) sets.push(data.feePaid ? 'fee_paid_at=COALESCE(fee_paid_at,NOW())' : 'fee_paid_at=NULL');
    if (!sets.length) return send(res, 400, { error: 'No supported changes provided.' });
    if ((data.status !== undefined || data.price !== undefined) && data.feePaid !== true && await feeMissing(pool, bookMatch[1], data))
      return send(res, 409, { error: FEE_ERROR });
    const { rows: [before] } = await pool.query('SELECT status FROM books WHERE id=$1', [bookMatch[1]]);
    values.push(bookMatch[1]);
    const result = await pool.query(
      `UPDATE books SET ${sets.join(',')},updated_at=NOW() WHERE id=$${values.length} RETURNING id`,
      values,
    );
    if (!result.rowCount) return send(res, 404, { error: 'Book not found.' });
    if (data.freePuzzles !== undefined) await syncFreePuzzles(pool, bookMatch[1], { drafts: manager.role !== 'admin' });
    // tell the instructor what the admin decided
    const decided = data.status === 'published' && before?.status === 'draft' ? 'bookPublished' : data.review === false && data.reviewNote !== undefined && data.status === undefined ? 'bookChanges' : '';
    if (decided && manager.role === 'admin') {
      const { rows: [author] } = await pool.query("SELECT u.id,u.email,u.display_name AS name,b.title,b.language,CONCAT_WS(E'\\n\\n',NULLIF(b.review_note,''),(SELECT string_agg(l.title||': '||(n->>'note'),E'\\n') FROM jsonb_array_elements(b.review_lesson_notes) n JOIN lessons l ON l.id=(n->>'lessonId')::uuid)) AS review_note FROM books b JOIN users u ON u.id=b.created_by AND u.role='instructor' WHERE b.id=$1", [bookMatch[1]]);
      if (author) {
        const path = decided === 'bookChanges' ? '/studio' : `/courses/${encodeURIComponent(bookMatch[1])}`;
        emailAboutBook(decided, { to: author.email, name: author.name, title: author.title, language: author.language, note: decided === 'bookChanges' ? author.review_note : '', path });
        notifyInstructor(pool, author.id, decided, { book: author.title }, path);
      }
    }
    // one fee for the book in every language
    if (data.feePaid !== undefined)
      await pool.query('UPDATE books o SET fee_paid_at=b.fee_paid_at FROM books b WHERE b.id=$1 AND b.edition_group IS NOT NULL AND o.edition_group=b.edition_group AND o.id<>b.id', [bookMatch[1]]);
    if (data.review === true && data.status === undefined) {
      const { rows: [book] } = await pool.query('SELECT title FROM books WHERE id=$1', [bookMatch[1]]);
      emailAdminsBookReview(pool, { title: book?.title || 'A book', instructor: manager.name });
    }
    // Language editions are one course: keep what the learner pays for and sees on the shelf identical.
    if (
      ['price', 'was', 'level', 'category', 'categories', 'expectedHours', 'coverImage', 'coverType', 'status', 'practice', 'playProductId'].some(
        key => data[key] !== undefined,
      )
    )
      await pool.query(
        `UPDATE books o SET price=b.price,list_price=b.list_price,level=b.level,category=b.category,categories=b.categories,expected_hours=b.expected_hours,cover_image=b.cover_image,cover_media_type=b.cover_media_type,practice=b.practice,play_product_id=b.play_product_id,status=CASE WHEN b.status='archived' THEN o.status ELSE b.status END,updated_at=NOW() FROM books b WHERE b.id=$1 AND b.edition_group IS NOT NULL AND o.edition_group=b.edition_group AND o.id<>b.id AND ($2::boolean OR o.status='draft')`,
        [bookMatch[1], manager.role === 'admin'], // a draft by an instructor never changes its published edition
      );
    return send(res, 200, { ok: true });
  }
  const chapterOrderMatch = url.pathname.match(/^\/api\/books\/([^/]+)\/chapters\/order$/);
  const chapterEditMatch = url.pathname.match(/^\/api\/books\/([^/]+)\/chapters\/([^/]+)$/);
  if (req.method === 'PATCH' && chapterEditMatch && !chapterOrderMatch) {
    if (!(await requireBookEditor(req, res, chapterEditMatch[1]))) return;
    const data = await body(req),
      title = typeof data.title === 'string' ? data.title.trim() : '';
    if (!title || title.length > 180)
      return send(res, 400, { error: 'Chapter name is required (max 180 characters).' });
    const { rows } = await pool.query(
      'UPDATE chapters SET title=$3 WHERE id=$2 AND book_id=$1 RETURNING id,title,position',
      [chapterEditMatch[1], chapterEditMatch[2], title],
    );
    return rows.length ? send(res, 200, rows[0]) : send(res, 404, { error: 'Chapter not found in this book.' });
  }
  if (req.method === 'DELETE' && chapterEditMatch) {
    if (!(await requireBookEditor(req, res, chapterEditMatch[1]))) return;
    const { rows } = await pool.query('DELETE FROM chapters WHERE id=$2 AND book_id=$1 RETURNING id', [
      chapterEditMatch[1],
      chapterEditMatch[2],
    ]);
    if (rows.length) await applyTrial(pool, chapterEditMatch[1]);
    return rows.length
      ? send(res, 200, { ok: true, id: rows[0].id })
      : send(res, 404, { error: 'Chapter not found in this book.' });
  }
  if (req.method === 'PATCH' && chapterOrderMatch) {
    if (!(await requireBookEditor(req, res, chapterOrderMatch[1]))) return;
    const data = await body(req);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query('SELECT id FROM chapters WHERE book_id=$1 ORDER BY position FOR UPDATE', [
        chapterOrderMatch[1],
      ]);
      const ids = rows.map(row => row.id);
      if (!isExactReorder(ids, data.ids)) {
        await client.query('ROLLBACK');
        return send(res, 400, { error: 'Provide each chapter ID exactly once to reorder this course.' });
      }
      if (ids.length) {
        const {
          rows: [maximum],
        } = await client.query('SELECT COALESCE(MAX(position),-1)+1 AS offset FROM chapters WHERE book_id=$1', [
          chapterOrderMatch[1],
        ]);
        await client.query('UPDATE chapters SET position=position+$2 WHERE book_id=$1', [
          chapterOrderMatch[1],
          maximum.offset,
        ]);
        await client.query(
          'UPDATE chapters item SET position=ordered.ordinality-1 FROM unnest($2::uuid[]) WITH ORDINALITY AS ordered(id,ordinality) WHERE item.id=ordered.id AND item.book_id=$1',
          [chapterOrderMatch[1], data.ids],
        );
      }
      await applyTrial(client, chapterOrderMatch[1]);
      await client.query('COMMIT');
      return send(res, 200, { ok: true });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  const lessonOrderMatch = url.pathname.match(/^\/api\/books\/([^/]+)\/chapters\/([^/]+)\/lessons\/order$/);
  if (req.method === 'PATCH' && lessonOrderMatch) {
    if (!(await requireBookEditor(req, res, lessonOrderMatch[1]))) return;
    const data = await body(req);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        'SELECT l.id FROM lessons l JOIN chapters c ON c.id=l.chapter_id WHERE c.book_id=$1 AND c.id=$2 ORDER BY l.position FOR UPDATE OF l',
        [lessonOrderMatch[1], lessonOrderMatch[2]],
      );
      const ids = rows.map(row => row.id);
      if (!isExactReorder(ids, data.ids)) {
        await client.query('ROLLBACK');
        return send(res, 400, { error: 'Provide each lesson ID exactly once to reorder this chapter.' });
      }
      if (ids.length) {
        const {
          rows: [maximum],
        } = await client.query('SELECT COALESCE(MAX(position),-1)+1 AS offset FROM lessons WHERE chapter_id=$1', [
          lessonOrderMatch[2],
        ]);
        await client.query('UPDATE lessons SET position=position+$2 WHERE chapter_id=$1', [
          lessonOrderMatch[2],
          maximum.offset,
        ]);
        await client.query(
          'UPDATE lessons item SET position=ordered.ordinality-1 FROM unnest($2::uuid[]) WITH ORDINALITY AS ordered(id,ordinality) WHERE item.id=ordered.id AND item.chapter_id=$1',
          [lessonOrderMatch[2], data.ids],
        );
      }
      await applyTrial(client, lessonOrderMatch[1]);
      await client.query('COMMIT');
      return send(res, 200, { ok: true });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  const chapterMatch = url.pathname.match(/^\/api\/books\/([^/]+)\/chapters$/);
  if (req.method === 'POST' && chapterMatch) {
    if (!(await requireBookEditor(req, res, chapterMatch[1]))) return;
    const data = await body(req);
    const title = String(data.title || '').trim();
    if (!title || title.length > 180)
      return send(res, 400, { error: 'Chapter name is required (max 180 characters).' });
    const book = await pool.query('SELECT id FROM books WHERE id=$1', [chapterMatch[1]]);
    if (!book.rowCount) return send(res, 404, { error: 'Book not found.' });
    const position = await pool.query('SELECT COALESCE(MAX(position),-1)+1 AS n FROM chapters WHERE book_id=$1', [
      chapterMatch[1],
    ]);
    const { rows } = await pool.query(
      'INSERT INTO chapters(book_id,title,position) VALUES($1,$2,$3) RETURNING id,title,position',
      [chapterMatch[1], title, position.rows[0].n],
    );
    return send(res, 201, rows[0]);
  }
  const lessonMatch = url.pathname.match(/^\/api\/books\/([^/]+)\/lessons$/);
  const lessonEditMatch = url.pathname.match(/^\/api\/books\/([^/]+)\/lessons\/([^/]+)$/);
  if (req.method === 'DELETE' && lessonEditMatch) {
    if (!(await requireBookEditor(req, res, lessonEditMatch[1]))) return;
    const { rows } = await pool.query(
      'DELETE FROM lessons WHERE id=$2 AND chapter_id IN (SELECT id FROM chapters WHERE book_id=$1) RETURNING id',
      [lessonEditMatch[1], lessonEditMatch[2]],
    );
    if (rows.length) await applyTrial(pool, lessonEditMatch[1]);
    return rows.length
      ? send(res, 200, { ok: true, id: rows[0].id })
      : send(res, 404, { error: 'Lesson not found in this book.' });
  }
  if (req.method === 'PATCH' && lessonEditMatch) {
    if (!(await requireBookEditor(req, res, lessonEditMatch[1]))) return;
    const data = await body(req);
    if (!validBookInput({ title: data.title })) return send(res, 400, { error: 'Lesson title is required.' });
    let pages, content;
    try {
      pages = normalizeLessonPages(data);
      content = flattenLessonPages(pages);
      validateLessonContent(content);
    } catch (error) {
      return send(res, 400, { error: error.message });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `UPDATE lessons SET title=$3,body=$4,pgn=$5,starting_fen=$6,key_idea=$7,content=$8::jsonb WHERE id=$2 AND chapter_id IN (SELECT id FROM chapters WHERE book_id=$1) RETURNING id`,
        [
          lessonEditMatch[1],
          lessonEditMatch[2],
          data.title.trim(),
          data.text || '',
          data.pgn || '',
          data.fen || null,
          data.note || '',
          JSON.stringify(content),
        ],
      );
      if (!rows.length) {
        await client.query('ROLLBACK');
        return send(res, 404, { error: 'Lesson not found in this book.' });
      }
      await persistLessonPages(client, rows[0].id, pages);
      await client.query('COMMIT');
      return send(res, 200, { id: rows[0].id });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  if (req.method === 'POST' && lessonMatch) {
    if (!(await requireBookEditor(req, res, lessonMatch[1]))) return;
    const data = await body(req);
    if (!validBookInput({ title: data.title })) return send(res, 400, { error: 'Lesson title is required.' });
    let pages, content;
    try {
      pages = normalizeLessonPages(data);
      content = flattenLessonPages(pages);
      validateLessonContent(content);
    } catch (error) {
      return send(res, 400, { error: error.message });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const bookResult = await client.query('SELECT id FROM books WHERE id=$1', [lessonMatch[1]]);
      if (!bookResult.rowCount) {
        await client.query('ROLLBACK');
        return send(res, 404, { error: 'Book not found.' });
      }
      const chapterTitle =
        typeof data.chapterTitle === 'string' && data.chapterTitle.trim() ? data.chapterTitle.trim() : 'Chapter 1';
      let chapter = data.chapterId
        ? await client.query('SELECT id FROM chapters WHERE book_id=$1 AND id=$2', [lessonMatch[1], data.chapterId])
        : await client.query('SELECT id FROM chapters WHERE book_id=$1 AND title=$2', [lessonMatch[1], chapterTitle]);
      if (!chapter.rowCount) {
        const pos = await client.query('SELECT COALESCE(MAX(position),-1)+1 AS n FROM chapters WHERE book_id=$1', [
          lessonMatch[1],
        ]);
        chapter = await client.query('INSERT INTO chapters (book_id,title,position) VALUES ($1,$2,$3) RETURNING id', [
          lessonMatch[1],
          chapterTitle,
          pos.rows[0].n,
        ]);
      }
      const pos = await client.query('SELECT COALESCE(MAX(position),-1)+1 AS n FROM lessons WHERE chapter_id=$1', [
        chapter.rows[0].id,
      ]);
      const lesson = await client.query(
        'INSERT INTO lessons (chapter_id,title,body,pgn,starting_fen,key_idea,content,position) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8) RETURNING id',
        [
          chapter.rows[0].id,
          data.title,
          data.text || '',
          data.pgn || '',
          data.fen || null,
          data.note || '',
          JSON.stringify(content),
          pos.rows[0].n,
        ],
      );
      await persistLessonPages(client, lesson.rows[0].id, pages);
      for (const [ply, explanation] of Object.entries(data.annotations || {}))
        if (explanation)
          await client.query(
            'INSERT INTO move_annotations (lesson_id,ply,explanation) VALUES ($1,$2,$3) ON CONFLICT (lesson_id,ply) DO UPDATE SET explanation=EXCLUDED.explanation',
            [lesson.rows[0].id, Number(ply), explanation],
          );
      await applyTrial(client, lessonMatch[1]);
      await client.query('COMMIT');
      return send(res, 201, { id: lesson.rows[0].id });
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
  return NOT_HANDLED;
}
