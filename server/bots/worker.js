/*
 * Bot analysis worker: `npm run bots:worker`. Runs separately from the web server so long
 * analysis jobs never slow down live games. Jobs are claimed from PostgreSQL with SKIP LOCKED;
 * a job whose worker stopped sending heartbeats is picked up again.
 */
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { pool } from '../../db/pool.js';
import { EnginePool } from './engine.js';
import { buildVersion } from './analysis.js';
import { claimReview, runReview } from './review.js';
import { createWakeListener } from '../lib/workerWake.js';

const WORKER = `${os.hostname()}-${process.pid}`;
const STALE = "INTERVAL '10 minutes'";

export async function claimJob(db) {
  const { rows } = await db.query(`UPDATE bot_jobs SET status='running',attempts=attempts+1,locked_by=$1,heartbeat_at=NOW()
    WHERE id=(SELECT id FROM bot_jobs WHERE (status='queued' OR (status='running' AND heartbeat_at < NOW()-${STALE})) AND attempts < 3
              ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`, [WORKER]);
  return rows[0] || null;
}

/** Store the result and decide whether the new version replaces the active one. */
export async function finishVersion(db, versionId, result) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const { rows: [v] } = await client.query('SELECT bot_id FROM bot_versions WHERE id=$1 FOR UPDATE', [versionId]);
    const passed = result.validation.passed;
    await client.query(`UPDATE bot_versions SET status=$2,stage='done',progress=100,profile=$3::jsonb,model=$4::jsonb,validation=$5::jsonb,game_count=$6,decision_count=$7,finished_at=NOW(),upload_pgn=NULL,
      error=$8 WHERE id=$1`, [versionId, passed ? 'ready' : 'failed', JSON.stringify(result.profile), JSON.stringify(result.model), JSON.stringify(result.validation), result.gameCount, result.decisionCount,
      passed ? null : 'This version did not predict the player’s moves better than plain Stockfish on held-out games, so it was not activated.']);
    if (passed) {
      // the previous version stays until the new one has passed validation
      await client.query("UPDATE bot_versions SET status='archived' WHERE bot_id=$1 AND id<>$2 AND status='ready'", [v.bot_id, versionId]);
      await client.query('UPDATE bots SET active_version_id=$2,updated_at=NOW() WHERE id=$1', [v.bot_id, versionId]);
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}

export async function runJob(db, engines, job, log = console.log) {
  const heartbeat = () => db.query('UPDATE bot_jobs SET heartbeat_at=NOW() WHERE id=$1', [job.id]);
  try {
    const result = await buildVersion(db, engines, job.version_id, { log: m => log(`[${job.version_id}] ${m}`), heartbeat });
    await finishVersion(db, job.version_id, result);
    await db.query("UPDATE bot_jobs SET status='done',finished_at=NOW() WHERE id=$1", [job.id]);
    log(`[${job.version_id}] ready (agreement ${result.validation.agreement}% vs engine ${result.validation.engineAgreement}%)`);
  } catch (error) {
    const message = String(error.message || error).slice(0, 500);
    await db.query("UPDATE bot_jobs SET status='failed',error=$2,finished_at=NOW() WHERE id=$1", [job.id, message]);
    await db.query("UPDATE bot_versions SET status='failed',stage='failed',error=$2,finished_at=NOW() WHERE id=$1", [job.version_id, message]);
    log(`[${job.version_id}] failed: ${message}`);
  }
}

async function main() {
  const engines = new EnginePool(Number(process.env.BOT_ANALYSIS_ENGINES || 2), 'analysis');
  let stopping = false;
  const stop = () => { stopping = true; engines.close(); setTimeout(() => process.exit(0), 200); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  // How long to wait for work when there is none. Locally the worker checks every few seconds; in
  // production (with WORKER_WAKE_PORT) the web server wakes it, so it can check rarely and let a
  // serverless database sleep.
  const idle = Number(process.env.BOT_WORKER_IDLE_MS) || (process.env.WORKER_WAKE_PORT ? 30 * 60 * 1000 : 3000);
  const wake = createWakeListener();
  process.on('exit', () => wake.close());
  console.log(`Bot worker ${WORKER} started`);
  // On a brand-new database the web server creates the tables at startup; wait for them.
  for (let tries = 0; !stopping; tries++) {
    try { if ((await pool.query("SELECT to_regclass('public.bot_game_reviews') IS NOT NULL AS ready")).rows[0].ready) break; }
    catch (error) { if (tries % 10 === 0) console.error('Waiting for the database:', error.message); }
    await new Promise(r => setTimeout(r, 3000));
  }
  // Game reviews run in their own loop with their own engine, so a review never waits behind a bot build.
  const reviewEngines = new EnginePool(Number(process.env.BOT_REVIEW_ENGINES || 1), 'review');
  process.on('exit', () => reviewEngines.close());
  (async () => {
    while (!stopping) {
      let review = null;
      try { review = await claimReview(pool); } catch (error) { console.error('Could not read reviews:', error.message); }
      if (review) await runReview(pool, reviewEngines, review);
      else await wake.wait(Math.min(idle, idle === 3000 ? 1500 : idle));
    }
  })();
  while (!stopping) {
    let job = null;
    try { job = await claimJob(pool); } catch (error) { console.error('Could not read jobs:', error.message); }
    if (job) await runJob(pool, engines, job);
    else await wake.wait(idle);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
