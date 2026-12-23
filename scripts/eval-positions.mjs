/**
 * Evaluate the Position: find positions in bulk with several engines, on your own computer.
 *
 *   EVAL_DATABASE_URL=postgres://… node scripts/eval-positions.mjs find --want 40 --engines 3
 *   EVAL_DATABASE_URL=postgres://… node scripts/eval-positions.mjs find --live 220 --cap 34 --engines 5 --minutes 600
 *   EVAL_DATABASE_URL=postgres://… node scripts/eval-positions.mjs rerate --engines 5
 *   EVAL_DATABASE_URL=postgres://… node scripts/eval-positions.mjs export positions.json
 *
 * `--live N` keeps looking until N positions are live; `--cap N` keeps at most N positions of one idea, so
 * every kind of strategy is there. `rerate` works out the difficulty again for positions nobody has
 * played yet (after a change to the rating rules).
 *
 * `find` reads Lichess broadcast tournaments into that database (it must already have the tables:
 * start the server against it once). `export` writes its live and review positions to a file, which an
 * admin imports in Studio → Evaluate → Import. The database is named on purpose (EVAL_DATABASE_URL,
 * not DATABASE_URL), so the script never writes into the wrong one by accident.
 */
import fs from 'node:fs/promises';
import pg from 'pg';
import { EnginePool } from '../server/bots/engine.js';
import { Chess } from 'chess.js';
import { DEEP_DEPTH, findPositions } from '../server/lib/evalPositions.js';
import { judgeLines, positionRating } from '../src/evaluate/core.js';
import { uciMove } from '../src/evaluate/themes.js';

const [command = 'find', ...rest] = process.argv.slice(2);
const flag = (name, fallback) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? Number(rest[i + 1]) : fallback; };
const url = process.env.EVAL_DATABASE_URL;
if (!url) { console.error('Set EVAL_DATABASE_URL to the database to use.'); process.exit(1); }
const db = new pg.Pool({ connectionString: url, max: 4 });

try {
  if (command === 'find') {
    const want = flag('want', 30), size = flag('engines', 3), depth = flag('depth', DEEP_DEPTH), pages = flag('pages', 3), minutes = flag('minutes', 60);
    const live = flag('live', 0), cap = flag('cap', 0);
    const pool = new EnginePool(size, 'evaluate');
    // several engines: games are examined side by side, each on its own engine
    const engine = { analyse: (fen, options) => pool.analyse(fen, options) };
    const started = Date.now(), deadline = started + minutes * 60_000;
    // at most `cap` positions of one idea (live or waiting for review)
    const accept = cap ? async found => (await db.query("SELECT COUNT(*)::int AS n FROM eval_positions WHERE theme=$1 AND status<>'hidden'", [found.theme])).rows[0].n < cap : null;
    const liveNow = async () => (await db.query("SELECT COUNT(*)::int AS n FROM eval_positions WHERE status='live'")).rows[0].n;
    const result = { saved: 0, tours: 0 };
    do {
      const round = live ? Math.max(size, Math.min(want, live - await liveNow())) : want;
      console.log(`Looking for ${round} positions with ${size} engines at depth ${depth}…`);
      const r = await findPositionsParallel(engine, size, { want: round, depth, pages: live ? Math.max(pages, 10) : pages, deadline, accept });
      result.saved += r.saved; result.tours += r.tours;
      if (!r.tours && !r.saved) break; // no tournament left to read
    } while (live && await liveNow() < live && Date.now() < deadline);
    pool.close();
    const { rows } = await db.query('SELECT status,COUNT(*)::int AS n FROM eval_positions GROUP BY status');
    console.log(`Saved ${result.saved} new positions from ${result.tours} tournaments in ${Math.round((Date.now() - started) / 1000)}s.`, Object.fromEntries(rows.map(r => [r.status, r.n])));
  } else if (command === 'rerate') {
    const size = flag('engines', 3);
    const pool = new EnginePool(size, 'evaluate');
    const { rows } = await db.query("SELECT id,fen,lines,theme,master_uci,eval_cp,rating FROM eval_positions WHERE plays=0 AND status<>'hidden'");
    let done = 0;
    await Promise.all(rows.map(async p => {
      const best = p.lines[0];
      let facts = {};
      try { const m = new Chess(p.fen).move(uciMove(best.move)); facts = { capture: Boolean(m.captured), check: /[+#]/.test(m.san), promotion: Boolean(m.promotion) }; } catch { return; }
      const verdict = judgeLines(p.lines, facts);
      const strong = verdict.strong || [best.move];
      const [quick] = await pool.analyse(p.fen, { multipv: 3, depth: 10 });
      const rating = positionRating({ gap: verdict.gap ?? 10, theme: p.theme, masterFound: strong.includes(p.master_uci), strongCount: strong.length, quickAgrees: quick?.move === best.move, evalCp: p.eval_cp });
      await db.query('UPDATE eval_positions SET rating=$2,rating_min=$3,rating_max=$4 WHERE id=$1', [p.id, rating.rating, rating.min, rating.max]);
      if (++done % 20 === 0) console.log(`${done}/${rows.length}`);
    }));
    pool.close();
    console.log(`Rated ${done} positions again.`);
  } else if (command === 'export') {
    const file = rest[0] || 'eval-positions.json';
    const { rows } = await db.query("SELECT * FROM eval_positions WHERE status IN ('live','review') ORDER BY quality DESC");
    const positions = rows.map(r => ({
      fen: r.fen, lines: r.lines, evalCp: r.eval_cp, bestUci: r.best_uci, depth: r.depth, theme: r.theme, explanation: r.explanation, route: r.route,
      quality: r.quality, status: r.status, masterUci: r.master_uci, nextMoves: r.next_moves, white: r.white, black: r.black, whiteElo: r.white_elo,
      blackElo: r.black_elo, event: r.event, year: r.year, url: r.game_url, rating: { rating: r.rating, min: r.rating_min, max: r.rating_max },
    }));
    await fs.writeFile(file, JSON.stringify({ kind: 'chess-arena-eval-positions', version: 1, positions }, null, 1));
    console.log(`Wrote ${positions.length} positions to ${file}.`);
  } else if (command === 'import') {
    // the same checks as Studio → Evaluate → Import
    const { validImport } = await import('../server/routes/evaluate.js');
    const { savePosition } = await import('../server/lib/evalPositions.js');
    const file = JSON.parse(await fs.readFile(rest[0] || 'eval-positions.json', 'utf8'));
    let added = 0, skipped = 0;
    for (const x of (file.positions || []).slice(0, 5000)) {
      const p = validImport(x);
      if (p && await savePosition(db, p, p.game)) added++; else skipped++;
    }
    const { rows } = await db.query('SELECT status,COUNT(*)::int AS n FROM eval_positions GROUP BY status');
    console.log(`Imported ${added}, skipped ${skipped}.`, Object.fromEntries(rows.map(r => [r.status, r.n])));
  } else {
    console.error('Commands: find, rerate, export, import');
    process.exitCode = 1;
  }
} finally { await db.end(); }

/** Several finders at once share the work: each takes the next tournament. */
async function findPositionsParallel(engine, workers, options) {
  let saved = 0, tours = 0;
  const per = Math.ceil(options.want / workers);
  const claimed = new Set();
  const results = await Promise.all(Array.from({ length: workers }, (_, i) =>
    new Promise(resolve => setTimeout(resolve, i * 1500)).then(() => findPositions(db, engine, { ...options, want: per, claimed, log: line => console.log(`[${i + 1}] ${line}`) }))));
  for (const r of results) { saved += r.saved; tours += r.tours; }
  return { saved, tours };
}
