import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { currentUser, requireAdmin, requireUser } from '../lib/auth.js';
import { recordActivity } from '../lib/activity.js';
import {
  OPEN, compareFile, countRematches, freshPuzzle, oldPuzzle, puzzleById, readCatalog, readPlayer, rematchPuzzle, saveFile, starterText, transaction, writePlayer,
} from '../lib/puzzles.js';
import { parsePuzzleText } from '../../src/import/puzzleText.js';
import { MAX_RATING, MIN_RATING, RESULTS, START_RATING, applyResult, clampRating, freshPlayer, puzzleDrift, returnPoints, targetRating } from '../../src/puzzles/rating.js';
import { MAX_THEMES, catalogOf, checkCatalog } from '../../src/puzzles/themes.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isRating = value => Number.isInteger(value) && value >= MIN_RATING && value <= MAX_RATING;
const REMATCH_EVERY = 6;
/** A learner without a result yet stands at the start of the climb. */
const playerOf = async (db, userId, options) => await readPlayer(db, userId, options) || { ...freshPlayer(START_RATING), sinceRematch: 0 };

/** Counts a first, rated result: the learner's new record, the attempt, and the puzzle's own rating. */
async function settle(db, userId, player, puzzle, result, called) {
  const after = applyResult(player, { puzzle: puzzle.rating, result, called, title: puzzle.title });
  after.player.sinceRematch = (player.sinceRematch || 0) + 1;
  await db.query('INSERT INTO puzzle_attempts(user_id,puzzle_id,result,called,delta,owed) VALUES($1,$2,$3,$4,$5,$6)',
    [userId, puzzle.id, result, called, after.delta, result === 'loss' ? -after.delta : 0]);
  await db.query('UPDATE puzzles SET plays=plays+1,wins=wins+$2,rating=$3 WHERE id=$1',
    [puzzle.id, result === 'win' ? 1 : 0, puzzleDrift({ rating: player.rating, puzzle: puzzle.rating, result, min: puzzle.min, max: puzzle.max })]);
  return after;
}

async function overview(res, user) {
  const [catalog, { rows: themes }, { rows: [all] }, me, rematches] = await Promise.all([
    readCatalog(),
    pool.query(`SELECT theme,COUNT(*)::int AS count FROM puzzles p JOIN puzzle_packs k ON k.id=p.pack_id, UNNEST(p.themes) AS theme WHERE ${OPEN} GROUP BY theme`),
    pool.query(`SELECT COUNT(*)::int AS count FROM puzzles p JOIN puzzle_packs k ON k.id=p.pack_id WHERE ${OPEN}`),
    user ? playerOf(pool, user.id) : null,
    user ? countRematches(pool, user.id) : null,
  ]);
  const counts = new Map(themes.map(row => [row.theme, row.count]));
  // only what there is to play: shown, and with puzzles in it
  const categories = catalog.categories.filter(category => !category.hidden).map(({ key, name, nameAr, color, themes: list }) => ({
    key, name, nameAr, color,
    themes: list.filter(theme => !theme.hidden && counts.get(theme.key)).map(theme => ({ key: theme.key, name: theme.name, nameAr: theme.nameAr, about: theme.about, aboutAr: theme.aboutAr, art: theme.art, color })),
  })).filter(category => category.themes.length);
  send(res, 200, { total: all.count, categories, me, rematches });
}

async function next(req, res, user) {
  const data = await body(req);
  const theme = data.theme ?? null;
  const seen = Array.isArray(data.seen) ? data.seen.filter(id => UUID.test(id)).slice(-2000) : [];
  if (theme !== null && !(await readCatalog()).theme(theme)?.open) return send(res, 400, { error: 'There is no such category.' });
  const language = data.language === 'ar' ? 'ar' : 'en';
  const reply = (puzzle, extra = {}) => {
    const { distance, title, min, max, owed, lostAt, ...card } = puzzle;
    send(res, 200, { puzzle: card, ...extra });
  };

  const player = await playerOf(pool, user.id);
  if (data.mode === 'rematch' || player.sinceRematch >= REMATCH_EVERY - 1) {
    const lost = await rematchPuzzle(pool, { userId: user.id, theme: data.mode === 'rematch' ? null : theme, seen });
    if (lost) return reply(lost, { rematch: { owed: lost.owed, lostAt: lost.lostAt } });
    if (data.mode === 'rematch') return send(res, 200, { puzzle: null });
  }
  const target = targetRating(player.rating);
  const puzzle = await freshPuzzle(pool, { userId: user.id, theme, language, target, seen });
  if (puzzle) return reply(puzzle);
  const old = await oldPuzzle(pool, { theme, target, last: UUID.test(data.last) ? data.last : null });
  return old ? reply(old, { replay: true }) : send(res, 200, { puzzle: null });
}

async function result(req, res, user, id) {
  const data = await body(req);
  if (!(data.result in RESULTS)) return send(res, 400, { error: 'This result could not be read.' });
  const answer = await transaction(async db => {
    const puzzle = await puzzleById(db, id);
    if (!puzzle) return null;
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`puzzles:${user.id}`]);
    const player = await playerOf(db, user.id, { lock: true });
    const { rows: [before] } = await db.query('SELECT owed FROM puzzle_attempts WHERE user_id=$1 AND puzzle_id=$2', [user.id, id]);
    if (!before) {
      const after = await settle(db, user.id, player, puzzle, data.result, data.called === true);
      await writePlayer(db, user.id, after.player);
      return { delta: after.delta, me: after.player };
    }
    // a rematch: winning takes the lost points back, anything else costs nothing
    if (!(before.owed > 0)) return { delta: 0, me: player };
    player.sinceRematch = 0; // counted once played, so leaving the page does not lose the rematch
    if (data.result !== 'win') { await writePlayer(db, user.id, player); return { delta: 0, me: player }; }
    const after = returnPoints(player, before.owed);
    await db.query('UPDATE puzzle_attempts SET owed=0,rematched_at=NOW() WHERE user_id=$1 AND puzzle_id=$2', [user.id, id]);
    await writePlayer(db, user.id, after);
    return { delta: before.owed, returned: true, me: after };
  });
  if (!answer) return send(res, 404, { error: 'This puzzle is no longer here.' });
  await recordActivity(pool, user.id, req);
  return send(res, 200, { ...answer, rematches: await countRematches(pool, user.id) });
}

/* ---------- The Studio ---------- */

const PACK = `k.id,k.title,k.author,k.description,k.published,k.created_at AS "createdAt",k.updated_at AS "updatedAt"`;
async function listPacks(res) {
  const { rows } = await pool.query(
    `SELECT ${PACK},COUNT(p.id)::int AS puzzles,COUNT(p.id) FILTER (WHERE p.hidden)::int AS hidden,COALESCE(SUM(p.plays),0)::int AS plays,MIN(p.elo_min) AS min,MAX(p.elo_max) AS max
     FROM puzzle_packs k LEFT JOIN puzzles p ON p.pack_id=k.id GROUP BY k.id ORDER BY k.created_at DESC`);
  return send(res, 200, rows);
}
async function importFile(res, user, text, { check = false, removeMissing = false } = {}) {
  if (typeof text !== 'string' || !text.trim()) return send(res, 400, { error: 'The file is empty.' });
  const parsed = parsePuzzleText(text, await readCatalog());
  if (parsed.errors.length) return send(res, 400, { error: `Line ${parsed.errors[0].line}: ${parsed.errors[0].message}`, errors: parsed.errors.slice(0, 50) });
  if (check) {
    const found = await compareFile(pool, parsed);
    return send(res, 200, { pack: found.pack, added: found.added, updated: found.updated, elsewhere: found.elsewhere.size, elsewhereIn: [...new Set(found.elsewhere.values())], missing: found.missing.length });
  }
  return send(res, 201, await transaction(db => saveFile(db, parsed, { text, userId: user.id, removeMissing })));
}
async function patchPack(req, res, id) {
  const data = await body(req);
  const title = data.title === undefined ? null : String(data.title).trim();
  if (title !== null && (!title || title.length > 160)) return send(res, 400, { error: 'Give the pack a name of at most 160 characters.' });
  if (data.published !== undefined && typeof data.published !== 'boolean') return send(res, 400, { error: 'Published must be true or false.' });
  const { rows } = await pool.query(`UPDATE puzzle_packs k SET title=COALESCE($2,title),published=COALESCE($3,published),updated_at=NOW() WHERE id=$1 RETURNING ${PACK}`, [id, title, data.published ?? null]);
  return rows[0] ? send(res, 200, rows[0]) : send(res, 404, { error: 'Pack not found.' });
}
async function patchPuzzle(req, res, id) {
  const data = await body(req);
  const catalog = await readCatalog();
  const { rows: [old] } = await pool.query('SELECT * FROM puzzles WHERE id=$1', [id]);
  if (!old) return send(res, 404, { error: 'Puzzle not found.' });
  const min = data.min ?? old.elo_min, max = data.max ?? old.elo_max, themes = data.themes ?? old.themes, hidden = data.hidden ?? old.hidden;
  if (!isRating(min) || !isRating(max) || min > max) return send(res, 400, { error: `Elo must be a range between ${MIN_RATING} and ${MAX_RATING}, lowest first.` });
  if (!Array.isArray(themes) || !themes.length || themes.length > MAX_THEMES || themes.some(key => !catalog.theme(key)) || new Set(themes).size !== themes.length) return send(res, 400, { error: 'Choose one to four sub-categories.' });
  if (typeof hidden !== 'boolean') return send(res, 400, { error: 'Hidden must be true or false.' });
  const rating = old.rating >= min && old.rating <= max ? old.rating : clampRating((min + max) / 2);
  const { rows } = await pool.query(`UPDATE puzzles SET elo_min=$2,elo_max=$3,themes=$4,hidden=$5,rating=$6 WHERE id=$1 RETURNING ${ROW}`, [id, min, max, themes, hidden, rating]);
  return send(res, 200, rows[0]);
}
const ROW = 'id,title,step,themes,elo_min AS min,elo_max AS max,rating,language,hidden,plays,wins';

/** The categories as the Studio manages them, with how many puzzles each sub-category holds at each level. */
async function categories(res, db = pool) {
  const [catalog, { rows }, { rows: [all] }] = await Promise.all([
    readCatalog(db),
    db.query(`SELECT theme,COUNT(*)::int AS puzzles,COUNT(*) FILTER (WHERE hidden)::int AS hidden,
        ARRAY[COUNT(*) FILTER (WHERE rating<600),COUNT(*) FILTER (WHERE rating>=600 AND rating<1000),COUNT(*) FILTER (WHERE rating>=1000 AND rating<1400),COUNT(*) FILTER (WHERE rating>=1400 AND rating<1800),COUNT(*) FILTER (WHERE rating>=1800)]::int[] AS levels
      FROM puzzles, UNNEST(themes) AS theme GROUP BY theme`),
    db.query('SELECT COUNT(*)::int AS puzzles FROM puzzles'),
  ]);
  return send(res, 200, { categories: catalog.categories, counts: Object.fromEntries(rows.map(({ theme, ...row }) => [theme, row])), total: all.puzzles });
}
/** `from` becomes `to` in a puzzle's sub-categories, without naming one twice. */
const RENAMED = (from, to) => `ARRAY(SELECT key FROM UNNEST(ARRAY_REPLACE(themes,${from},${to})) WITH ORDINALITY AS list(key,place) GROUP BY key ORDER BY MIN(place))`;

/** Saves the whole list. A sub-category that is gone must be empty, or `move` says where its puzzles go. */
async function saveCategories(req, res) {
  const data = await body(req);
  const checked = checkCatalog(data.categories);
  if (checked.error) return send(res, 400, { error: checked.error });
  const next = catalogOf(checked), move = data.move && typeof data.move === 'object' ? data.move : {};
  const problem = await transaction(async db => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('puzzle-categories'))");
    for (const theme of (await readCatalog(db)).themes.filter(item => !next.theme(item.key))) {
      const to = move[theme.key];
      if (to && next.theme(to)) await db.query(`UPDATE puzzles SET themes=${RENAMED('$1', '$2')} WHERE $1=ANY(themes)`, [theme.key, to]);
      const { rows: [left] } = await db.query('SELECT COUNT(*)::int AS n FROM puzzles WHERE $1=ANY(themes)', [theme.key]);
      if (left.n) return `“${theme.name}” still holds ${left.n} ${left.n === 1 ? 'puzzle' : 'puzzles'}. Choose where they should go.`;
    }
    await db.query("INSERT INTO app_settings(key,value) VALUES('puzzle_categories',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value", [JSON.stringify(checked)]);
    return '';
  });
  return problem ? send(res, 400, { error: problem }) : categories(res);
}

const LIBRARY_PAGE = 40;
/** Every stored puzzle, whatever its pack, filtered; `ids` are all that match, to change them together. */
async function library(res, query) {
  const themes = (query.get('themes') || '').split(',').filter(Boolean).slice(0, 250);
  const number = name => (Number.isInteger(Number(query.get(name) || NaN)) ? Number(query.get(name)) : null);
  const status = query.get('status'), pack = query.get('pack');
  const { rows } = await pool.query(
    `SELECT p.id FROM puzzles p JOIN puzzle_packs k ON k.id=p.pack_id
     WHERE ($1::text[] IS NULL OR p.themes && $1) AND ($2::int IS NULL OR p.rating>=$2) AND ($3::int IS NULL OR p.rating<$3)
       AND ($4::boolean IS NULL OR p.hidden=$4) AND ($5::uuid IS NULL OR p.pack_id=$5)
       AND ($6='' OR POSITION(LOWER($6) IN LOWER(p.title||' '||COALESCE(p.step->>'explanation','')||' '||COALESCE(p.step->>'source','')))>0)
     ORDER BY p.rating,p.id`,
    [themes.length ? themes : null, number('min'), number('max'), status === 'hidden' ? true : status === 'shown' ? false : null, UUID.test(pack || '') ? pack : null, (query.get('q') || '').trim().slice(0, 100)]);
  const ids = rows.map(row => row.id), offset = Math.max(0, number('offset') || 0);
  const { rows: puzzles } = await pool.query(`SELECT ${ROW},pack_id AS "packId" FROM puzzles WHERE id=ANY($1) ORDER BY rating,id`, [ids.slice(offset, offset + LIBRARY_PAGE)]);
  return send(res, 200, { ids, puzzles });
}
/** One change for many puzzles: show, hide, delete, add to a sub-category, or move there (from `from`, or from their main one). */
async function changeMany(req, res) {
  const { ids, action, theme, from } = await body(req);
  if (!Array.isArray(ids) || !ids.length || ids.length > 20_000 || ids.some(id => !UUID.test(id))) return send(res, 400, { error: 'Choose at least one puzzle.' });
  if (['move', 'add'].includes(action) && !(await readCatalog()).theme(theme)) return send(res, 400, { error: 'Choose a sub-category.' });
  const run = {
    show: () => pool.query('UPDATE puzzles SET hidden=FALSE WHERE id=ANY($1)', [ids]),
    hide: () => pool.query('UPDATE puzzles SET hidden=TRUE WHERE id=ANY($1)', [ids]),
    delete: () => pool.query('DELETE FROM puzzles WHERE id=ANY($1)', [ids]),
    add: () => pool.query(`UPDATE puzzles SET themes=themes||$2::text WHERE id=ANY($1) AND NOT ($2=ANY(themes)) AND CARDINALITY(themes)<${MAX_THEMES}`, [ids, theme]),
    move: () => pool.query(`UPDATE puzzles SET themes=${RENAMED('(CASE WHEN $3::text=ANY(themes) THEN $3 ELSE themes[1] END)', '$2::text')} WHERE id=ANY($1)`, [ids, theme, typeof from === 'string' ? from : null]),
  }[action];
  if (!run) return send(res, 400, { error: 'This change is not known.' });
  const { rowCount } = await run();
  return send(res, 200, { changed: rowCount });
}

async function handleAdmin(req, res, url) {
  const path = url.pathname;
  const user = await requireAdmin(req, res);
  if (!user) return undefined;
  if (path === '/api/puzzle-categories') return req.method === 'GET' ? categories(res) : req.method === 'PUT' ? saveCategories(req, res) : NOT_HANDLED;
  if (path === '/api/puzzle-library') return req.method === 'GET' ? library(res, url.searchParams) : req.method === 'POST' ? changeMany(req, res) : NOT_HANDLED;
  const [, area, id, part] = path.match(/^\/api\/(puzzle-packs|puzzles)(?:\/([^/]+))?(?:\/([^/]+))?$/) || [];
  if (area === 'puzzles') {
    if (req.method === 'PATCH') return patchPuzzle(req, res, id);
    const { rowCount } = await pool.query('DELETE FROM puzzles WHERE id=$1', [id]);
    return rowCount ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Puzzle not found.' });
  }
  if (!id) return req.method === 'GET' ? listPacks(res) : NOT_HANDLED;
  if (req.method === 'POST' && id === 'import') {
    const data = await body(req);
    return importFile(res, user, data.text, { check: data.check === true, removeMissing: data.removeMissing === true });
  }
  if (req.method === 'POST' && id === 'starter') return importFile(res, user, await starterText());
  if (!UUID.test(id)) return NOT_HANDLED;
  if (req.method === 'GET' && part === 'puzzles') return send(res, 200, (await pool.query(`SELECT ${ROW} FROM puzzles WHERE pack_id=$1 ORDER BY position`, [id])).rows);
  if (req.method === 'GET' && part === 'source') {
    const { rows } = await pool.query('SELECT title,source_text AS text FROM puzzle_packs WHERE id=$1', [id]);
    return rows[0] ? send(res, 200, rows[0]) : send(res, 404, { error: 'Pack not found.' });
  }
  if (req.method === 'PATCH' && !part) return patchPack(req, res, id);
  if (req.method === 'DELETE' && !part) {
    const { rowCount } = await pool.query('DELETE FROM puzzle_packs WHERE id=$1', [id]);
    return rowCount ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Pack not found.' });
  }
  return NOT_HANDLED;
}

/** The Puzzles page, and its packs in the Studio. */
export async function handlePuzzlesRoute(req, res, url) {
  const path = url.pathname;
  const studio = ['/api/puzzle-packs', '/api/puzzle-categories', '/api/puzzle-library'].some(start => path === start || path.startsWith(`${start}/`));
  if (!studio && path !== '/api/puzzles' && !path.startsWith('/api/puzzles/')) return NOT_HANDLED;
  if (studio) return handleAdmin(req, res, url);
  if (path === '/api/puzzles' && req.method === 'GET') return overview(res, await currentUser(req));
  const [, id, part] = path.match(/^\/api\/puzzles\/([^/]+)(?:\/([^/]+))?$/) || [];
  const isNext = id === 'next' && !part;
  if (!isNext && !UUID.test(id || '')) return NOT_HANDLED;
  if (req.method === 'POST' && (isNext || part === 'result')) {
    const user = await requireUser(req, res); // a rating needs an account to live in
    if (!user) return undefined;
    return isNext ? next(req, res, user) : result(req, res, user, id);
  }
  if (!isNext && !part && ['PATCH', 'DELETE'].includes(req.method)) return handleAdmin(req, res, url);
  return NOT_HANDLED;
}
