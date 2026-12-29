/** Puzzle packs (import, starter pack) and the choice of a learner's next puzzle. */
import fs from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { pool } from '../../db/pool.js';
import { parsePuzzleText } from '../../src/import/puzzleText.js';
import { clampRating } from '../../src/puzzles/rating.js';
import { catalogOf } from '../../src/puzzles/themes.js';

const STARTER = new URL('../data/starter-puzzles.txt', import.meta.url);
/** The big sets that come with the site, one per category. A new file here is added to every site once. */
export const SETS = ['finish', 'win', 'defend', 'think', 'stages', 'finish-2', 'win-2', 'defend-2', 'think-2', 'stages-2'];
export const setText = key => fs.readFile(new URL(`../data/sets/${key}.txt`, import.meta.url), 'utf8');
export const starterText = () => fs.readFile(STARTER, 'utf8');

/** The site's categories: the built-in ones, as changed in the Studio. */
export async function readCatalog(db = pool) {
  const { rows } = await db.query("SELECT value FROM app_settings WHERE key='puzzle_categories'");
  return catalogOf(rows[0]?.value);
}

/**
 * Compares a checked file with what is stored: its pack (found by name), which puzzles are new, which
 * exist already and which belong to another pack (those are left alone), and which have left the file.
 */
export async function compareFile(db, parsed) {
  const { rows: [pack] } = await db.query('SELECT id,title FROM puzzle_packs WHERE LOWER(title)=LOWER($1)', [parsed.pack.title]);
  const { rows } = await db.query(
    'SELECT p.id,p.signature,p.pack_id,k.title FROM puzzles p JOIN puzzle_packs k ON k.id=p.pack_id WHERE p.signature=ANY($1) OR p.pack_id=$2',
    [parsed.puzzles.map(puzzle => puzzle.signature), pack?.id || null],
  );
  const stored = new Map(rows.map(row => [row.signature, row]));
  const elsewhere = new Map();
  let added = 0, updated = 0;
  for (const puzzle of parsed.puzzles) {
    const row = stored.get(puzzle.signature);
    if (!row) added += 1;
    else if (row.pack_id === pack?.id) updated += 1;
    else elsewhere.set(puzzle.signature, row.title);
  }
  const inFile = new Set(parsed.puzzles.map(puzzle => puzzle.signature));
  const missing = rows.filter(row => row.pack_id === pack?.id && !inFile.has(row.signature)).map(row => row.id);
  return { pack: pack || null, added, updated, elsewhere, missing };
}

/** Saves a checked file. The same puzzle is updated, never doubled, and learners keep their results. */
export async function saveFile(db, parsed, { text, userId = null, removeMissing = false }) {
  const found = await compareFile(db, parsed);
  const { pack } = parsed;
  const { rows: [row] } = found.pack
    ? await db.query('UPDATE puzzle_packs SET title=$2,author=$3,description=$4,source_text=$5,updated_at=NOW() WHERE id=$1 RETURNING id', [found.pack.id, pack.title, pack.author, pack.description, text])
    : await db.query('INSERT INTO puzzle_packs(title,author,description,source_text,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id', [pack.title, pack.author, pack.description, text, userId]);
  const rows = parsed.puzzles.filter(puzzle => !found.elsewhere.has(puzzle.signature)).map((puzzle, position) => ({
    position, signature: puzzle.signature, title: puzzle.title, step: puzzle.step, themes: puzzle.themes, elo_min: puzzle.elo.min, elo_max: puzzle.elo.max, language: puzzle.language,
  }));
  await db.query(
    `INSERT INTO puzzles(pack_id,position,signature,title,step,themes,elo_min,elo_max,rating,language)
     SELECT $1,x.position,x.signature,x.title,x.step,ARRAY(SELECT jsonb_array_elements_text(x.themes)),x.elo_min,x.elo_max,(x.elo_min+x.elo_max)/2,x.language
     FROM jsonb_to_recordset($2::jsonb) AS x(position int,signature text,title text,step jsonb,themes jsonb,elo_min int,elo_max int,language text)
     ON CONFLICT(signature) DO UPDATE SET position=EXCLUDED.position,title=EXCLUDED.title,step=EXCLUDED.step,themes=EXCLUDED.themes,language=EXCLUDED.language,
       elo_min=EXCLUDED.elo_min,elo_max=EXCLUDED.elo_max,
       rating=CASE WHEN puzzles.rating BETWEEN EXCLUDED.elo_min AND EXCLUDED.elo_max THEN puzzles.rating ELSE EXCLUDED.rating END`,
    [row.id, JSON.stringify(rows)],
  );
  if (removeMissing && found.missing.length) await db.query('DELETE FROM puzzles WHERE id=ANY($1)', [found.missing]);
  return { id: row.id, added: found.added, updated: found.updated, elsewhere: found.elsewhere.size, removed: removeMissing ? found.missing.length : 0 };
}

/** Runs `work` in one transaction. */
export async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const value = await work(client);
    await client.query('COMMIT');
    return value;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}

const readApart = (text, categories) => new Promise((resolve, reject) => {
  const worker = new Worker(new URL('./puzzleReader.js', import.meta.url), { workerData: { text, categories } });
  worker.once('message', resolve); worker.once('error', reject);
});
/** The packs a site was given so far: 'starter' and the keys of SETS. */
async function givenPacks(db) {
  const { rows } = await db.query("SELECT key,value FROM app_settings WHERE key IN ('puzzle_starter','puzzle_sets')");
  return [...(rows.some(row => row.key === 'puzzle_starter') ? ['starter'] : []), ...(rows.find(row => row.key === 'puzzle_sets')?.value || [])];
}
/** Once in a site's life the starter pack and each set are added, so the page opens with puzzles. Deleting one is final. */
export async function seedPacks() {
  if (process.env.PUZZLE_STARTER === 'off') return;
  for (const key of ['starter', ...SETS]) {
    if ((await givenPacks(pool)).includes(key)) continue;
    const text = await (key === 'starter' ? starterText() : setText(key));
    const { rows } = await pool.query("SELECT value FROM app_settings WHERE key='puzzle_categories'");
    const parsed = await readApart(text, rows[0]?.value);
    await transaction(async db => {
      await db.query("SELECT pg_advisory_xact_lock(hashtext('puzzle-starter'))");
      const given = await givenPacks(db); // another server may have been first
      if (given.includes(key)) return;
      await saveFile(db, parsed, { text });
      const [name, value] = key === 'starter' ? ['puzzle_starter', true] : ['puzzle_sets', [...given.filter(k => k !== 'starter'), key]];
      await db.query('INSERT INTO app_settings(key,value) VALUES($1,$2::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value', [name, JSON.stringify(value)]);
    });
  }
}

const NOTES_VERSION = 2;
/** The closing tip of every shipped puzzle, by its source line. */
export const notesIn = text => new Map(text.split(/^## PUZZLE:/m).slice(1).map(block => [block.match(/^SOURCE: (.+)$/m)?.[1], block.match(/^NOTE: (.+)$/m)?.[1]]).filter(([source, note]) => source && note));
const english = note => String(note ?? '').split(' || ')[0];
/** The same file with the corrected tips. A tip someone wrote in the Studio is kept. */
export function withNotes(text, notes, shipped) {
  return text.split(/^(?=## PUZZLE:)/m).map(block => {
    const note = notes.get(block.match(/^SOURCE: (.+?)\r?$/m)?.[1]);
    return note ? block.replace(/^NOTE: (.+?)(\r?)$/m, (line, old, end) => (shipped.has(english(old)) ? `NOTE: ${note}${end}` : line)) : block;
  }).join('');
}
/** Once per version: puzzles a site was given earlier get the corrected tips. Results and own edits stay. */
export async function refreshNotes() {
  const { rows: [done] } = await pool.query("SELECT value FROM app_settings WHERE key='puzzle_notes'");
  if (Number(done?.value) >= NOTES_VERSION) return;
  const notes = notesIn((await Promise.all([starterText(), ...SETS.map(setText)])).join('\n'));
  const shipped = new Set([...notes.values()].map(english));
  await transaction(async db => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('puzzle-starter'))");
    await db.query(
      `UPDATE puzzles p SET step=jsonb_set(p.step,'{note}',to_jsonb(x.note)) FROM jsonb_to_recordset($1::jsonb) AS x(source text,note text)
       WHERE p.step->>'source'=x.source AND p.step->>'note' IS DISTINCT FROM x.note AND split_part(p.step->>'note',' || ',1)=ANY($2)`,
      [JSON.stringify([...notes].map(([source, note]) => ({ source, note }))), [...shipped]],
    );
    const { rows } = await db.query('SELECT id,source_text AS text FROM puzzle_packs WHERE source_text IS NOT NULL');
    for (const pack of rows) {
      const text = withNotes(pack.text, notes, shipped);
      if (text !== pack.text) await db.query('UPDATE puzzle_packs SET source_text=$2 WHERE id=$1', [pack.id, text]);
    }
    await db.query("INSERT INTO app_settings(key,value) VALUES('puzzle_notes',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value", [JSON.stringify(NOTES_VERSION)]);
  });
}

/* ---------- Learners ---------- */

const PLAYER = `rating,rd,vol,peak,played,won,drawn,streak,best_streak AS "bestStreak",best_win AS "bestWin",since_rematch AS "sinceRematch",history`;
export async function readPlayer(db, userId, { lock = false } = {}) {
  const { rows } = await db.query(`SELECT ${PLAYER} FROM puzzle_players WHERE user_id=$1${lock ? ' FOR UPDATE' : ''}`, [userId]);
  return rows[0] || null;
}
export async function writePlayer(db, userId, player) {
  await db.query(
    `INSERT INTO puzzle_players(user_id,rating,peak,played,won,drawn,streak,best_streak,best_win,since_rematch,history,rd,vol)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13)
     ON CONFLICT(user_id) DO UPDATE SET rating=$2,peak=$3,played=$4,won=$5,drawn=$6,streak=$7,best_streak=$8,best_win=$9,since_rematch=$10,history=$11::jsonb,rd=$12,vol=$13,updated_at=NOW()`,
    [userId, player.rating, player.peak, player.played, player.won, player.drawn, player.streak, player.bestStreak, player.bestWin, player.sinceRematch || 0, JSON.stringify(player.history), player.rd ?? null, player.vol ?? null],
  );
}

export const OPEN = 'k.published AND NOT p.hidden';
const CARD = 'p.id,p.step,p.themes,p.rating,p.plays,p.wins';
const FROM = 'FROM puzzles p JOIN puzzle_packs k ON k.id=p.pack_id';

/** A new puzzle close to `target`, one the learner has not met. Their own language comes first, and in a
 *  category the puzzles where it is the main idea. */
export async function freshPuzzle(db, { userId, theme, language, target, seen }) {
  const { rows } = await db.query(
    `SELECT * FROM (
       SELECT ${CARD},ABS(p.rating-$1)+(CASE WHEN p.language IN ('both',$2) THEN 0 ELSE 150 END)+(CASE WHEN $3::text IS NULL OR p.themes[1]=$3 THEN 0 ELSE 120 END) AS distance
       ${FROM} WHERE ${OPEN} AND ($3::text IS NULL OR $3=ANY(p.themes)) AND NOT (p.id=ANY($4::uuid[]))
         AND NOT EXISTS(SELECT 1 FROM puzzle_attempts a WHERE a.user_id=$5 AND a.puzzle_id=p.id)
       ORDER BY distance LIMIT 8) near
     ORDER BY distance + RANDOM()*60 LIMIT 1`,
    [clampRating(target), language, theme, seen, userId],
  );
  return rows[0] || null;
}
/** Everything near has been played: one from before, for practice only. `last` is not repeated at once. */
export async function oldPuzzle(db, { theme, target, last }) {
  const { rows } = await db.query(
    `SELECT * FROM (SELECT ${CARD},ABS(p.rating-$1) AS distance ${FROM} WHERE ${OPEN} AND ($2::text IS NULL OR $2=ANY(p.themes)) AND p.id IS DISTINCT FROM $3::uuid ORDER BY distance LIMIT 25) near ORDER BY RANDOM() LIMIT 1`,
    [clampRating(target), theme, last],
  );
  return rows[0] || null;
}
/** A puzzle that beat the learner and still holds their points. Not one from the last ten minutes: that would be memory. */
export async function rematchPuzzle(db, { userId, theme, seen }) {
  const { rows } = await db.query(
    `SELECT ${CARD},a.owed,a.created_at AS "lostAt" ${FROM} JOIN puzzle_attempts a ON a.puzzle_id=p.id AND a.user_id=$1
     WHERE ${OPEN} AND a.owed>0 AND a.created_at<NOW()-INTERVAL '10 minutes' AND ($2::text IS NULL OR $2=ANY(p.themes)) AND NOT (p.id=ANY($3::uuid[])) ORDER BY a.created_at LIMIT 1`,
    [userId, theme, seen],
  );
  return rows[0] || null;
}
export async function puzzleById(db, id) {
  const { rows } = await db.query(`SELECT ${CARD},p.title,p.elo_min AS min,p.elo_max AS max ${FROM} WHERE ${OPEN} AND p.id=$1`, [id]);
  return rows[0] || null;
}
export async function countRematches(db, userId) {
  const { rows } = await db.query(
    `SELECT COUNT(*)::int AS waiting,COUNT(*) FILTER (WHERE a.created_at<NOW()-INTERVAL '10 minutes')::int AS ready,COALESCE(SUM(a.owed),0)::int AS points
     ${FROM} JOIN puzzle_attempts a ON a.puzzle_id=p.id AND a.user_id=$1 WHERE ${OPEN} AND a.owed>0`, [userId]);
  return rows[0];
}
