import { pool } from '../../db/pool.js';
import { send, NOT_HANDLED } from '../lib/http.js';

/**
 * Course links for the "Chess Arena Opening Guide" browser add-on (lichess.org / chess.com).
 * Each rule names opening families (from the Lichess opening list) and a course by its edition group,
 * so the link always points at the published English or Arabic edition and its first free sample lesson.
 * Public: it holds only course titles and addresses. The add-on caches it for a day.
 */
const SITE = 'https://chessarenas.games';
export const EXT_RULES = [
  { families: ['Italian Game'], group: 'a9036f8e-3389-49c4-8045-2b87afeabee7', label: { en: 'Learn this opening', ar: 'تعلّم هذا الافتتاح' } },
  { families: ['Ponziani Opening'], group: '8190f23a-abe9-4c05-8b15-403d786051b3', label: { en: 'Learn this opening', ar: 'تعلّم هذا الافتتاح' } },
  { families: ['Caro-Kann Defense'], group: 'cec1e7b7-189a-4b74-bf73-d3426ff51f5e', label: { en: 'Beat it with the Alien Gambit', ar: 'اهزمه بجامبيت الفضائي' } },
  { families: ['Bongcloud Attack'], group: '85481d96-ae82-402d-a384-ceb80ee1eef4', label: { en: 'Play it with style', ar: 'العبه بأسلوب' } },
];
export const EXT_FALLBACK = { group: '78a6775d-ca95-4106-b8c5-b7ec2bdb420a', label: { en: 'Win more games like this', ar: 'اربح مباريات أكثر' } };
const FREE = { en: ': free lesson', ar: ': درس مجاني' };

/** One edition per language for each group, newest first, with its first free lesson's number (1-based, book order). */
async function editions(groups) {
  const { rows } = await pool.query(
    `SELECT b.id, b.title, b.language, b.edition_group,
       (SELECT n FROM (SELECT l.is_preview, row_number() OVER (ORDER BY ch.position, l.position) AS n
                       FROM lessons l JOIN chapters ch ON ch.id = l.chapter_id WHERE ch.book_id = b.id) x
        WHERE x.is_preview ORDER BY n LIMIT 1) AS free_no
     FROM books b WHERE b.status = 'published' AND b.edition_group = ANY($1::uuid[])
     ORDER BY b.updated_at DESC`,
    [groups],
  );
  const out = {};
  for (const r of rows) {
    const k = `${r.edition_group}|${r.language === 'ar' ? 'ar' : 'en'}`;
    // Prefer an edition that has a free lesson; otherwise the most recently updated one.
    if (!out[k] || (out[k].free_no == null && r.free_no != null)) out[k] = r;
  }
  return out;
}

function entry(book, label, lang) {
  if (!book) return null;
  const free = book.free_no != null;
  return {
    title: book.title,
    label: label[lang] + (free ? FREE[lang] : ''),
    url: free ? `${SITE}/learn/${book.id}/${book.free_no}` : `${SITE}/courses/${book.id}`,
  };
}

let cached = null;
let cachedAt = 0;
export async function buildExtLinks() {
  if (cached && Date.now() - cachedAt < 10 * 60 * 1000) return cached;
  const all = [...EXT_RULES, EXT_FALLBACK];
  const ed = await editions(all.map((r) => r.group));
  const side = (r) => {
    const en = entry(ed[`${r.group}|en`], r.label, 'en');
    const ar = entry(ed[`${r.group}|ar`], r.label, 'ar') || en;
    return en ? { en, ar } : null;
  };
  const rules = EXT_RULES.map((r) => { const s = side(r); return s && { families: r.families, ...s }; }).filter(Boolean);
  const fallback = side(EXT_FALLBACK);
  cached = { version: 1, rules, fallback };
  cachedAt = Date.now();
  return cached;
}

export async function handleExtLinksRoute(req, res, url) {
  if (req.method !== 'GET' || url.pathname !== '/api/ext/links') return NOT_HANDLED;
  const links = await buildExtLinks();
  if (!links.fallback) return send(res, 503, { error: 'No course is published for the add-on yet.' });
  return send(res, 200, links, { 'cache-control': 'public, max-age=3600' });
}
