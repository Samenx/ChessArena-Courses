/*
 * Bot builds, server side. The server never analyses: it fetches the player's games (pass 1), hands
 * them to the bot owner's browser, which runs passes 2–7 (src/botcore/build.js) on that device, and
 * stores the result after checking it is well formed.
 */
import { DEFAULT_LIMITS, normalizeLimits } from '../../src/bots/plans.js';
import { fetchGames } from './importers.js';

export const settings = () => ({
  maxGames: Math.min(500, Number(process.env.BOT_MAX_GAMES || 200)),
  fastGames: Math.min(200, Number(process.env.BOT_FAST_GAMES || 50)),
  masterGames: Math.min(2000, Number(process.env.BOT_MASTER_GAMES || 2000)),
  minGames: Number(process.env.BOT_MIN_GAMES || 20),
  testShare: 0.2,
});

async function insertGames(db, versionId, games) {
  const rows = [];
  for (const g of games) {
    const { rows: [row] } = await db.query(
      `INSERT INTO bot_source_games(version_id,platform,external_id,played_at,time_class,player_color,player_rating,opponent_rating,result,split,pgn)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(version_id,external_id) DO NOTHING RETURNING id`,
      [versionId, g.platform, g.externalId, g.playedAt, g.timeClass, g.playerColor, g.playerRating, g.opponentRating, g.result, g.split, g.pgn]);
    if (row) rows.push({ ...g, id: row.id });
  }
  return rows;
}

/** The game counts and bot limits before the admin saves any: from the environment, else the defaults. */
export function defaultLimits() {
  const cfg = settings();
  return { ...DEFAULT_LIMITS, fastGames: cfg.fastGames, deepGames: cfg.maxGames, masterGames: cfg.masterGames, maxBots: Number(process.env.BOT_MAX_PER_SUBSCRIBER || DEFAULT_LIMITS.maxBots) };
}

/** The limits the admin set in Site settings → Pricing (stored with the bot settings). */
async function savedLimits(db) {
  const { rows: [row] } = await db.query("SELECT value FROM app_settings WHERE key='bots'");
  try { return normalizeLimits(row?.value?.limits || {}, defaultLimits()); } catch { return defaultLimits(); }
}

/**
 * Pass 1: fetch the player's latest games (network only) and store them with a chronological
 * train/test split. The version then waits for the owner's browser to build it.
 */
export async function ingestGames(db, versionId) {
  const cfg = settings();
  const { rows: [version] } = await db.query('SELECT v.*,b.source_platform,b.source_username FROM bot_versions v JOIN bots b ON b.id=v.bot_id WHERE v.id=$1', [versionId]);
  if (!version) throw new Error('Bot version not found.');
  await db.query("UPDATE bot_versions SET status='fetching',stage='fetching',progress=2,error=NULL WHERE id=$1", [versionId]);
  await db.query('DELETE FROM bot_source_games WHERE version_id=$1', [versionId]);
  try {
    const platform = version.source === 'upload' ? 'pgn' : version.source_platform;
    const limits = await savedLimits(db);
    const limit = version.tier === 'fast' ? limits.fastGames : version.tier === 'master' ? limits.masterGames : limits.deepGames;
    const { games, skipped } = await fetchGames(platform, version.source_username, { limit, pgn: version.upload_pgn });
    if (games.length < cfg.minGames) throw new Error(`Only ${games.length} standard games were found for this player. At least ${cfg.minGames} are needed.`);
    games.sort((a, b) => String(a.playedAt || '').localeCompare(String(b.playedAt || '')));
    // the held-out games are the newest of the latest 200 (a Master bot analyses those 200 in full)
    const testCount = Math.max(1, Math.round(Math.min(games.length, 200) * cfg.testShare));
    games.forEach((g, i) => { g.split = i >= games.length - testCount ? 'test' : 'train'; });
    const stored = await insertGames(db, versionId, games);
    // The PGN upload has done its job once the games are stored.
    await db.query("UPDATE bot_versions SET status='waiting',stage='waiting',progress=5,game_count=$2,validation=$3::jsonb,upload_pgn=NULL WHERE id=$1",
      [versionId, stored.length, JSON.stringify({ skipped: skipped || 0 })]);
    return stored.length;
  } catch (error) {
    await db.query("UPDATE bot_versions SET status='failed',stage='failed',error=$2,finished_at=NOW() WHERE id=$1", [versionId, String(error.message || error).slice(0, 500)]);
    throw error;
  }
}

/** The stored games, in the form src/botcore/build.js expects. */
export async function gamesForBuild(db, versionId) {
  const { rows } = await db.query(`SELECT id,platform,external_id AS "externalId",played_at AS "playedAt",time_class AS "timeClass",player_color AS "playerColor",
    player_rating AS "playerRating",opponent_rating AS "opponentRating",result,split,pgn FROM bot_source_games WHERE version_id=$1 ORDER BY played_at`, [versionId]);
  return rows;
}

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const finite = v => typeof v === 'number' && Number.isFinite(v);
const text = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max;
const optionalInt = v => v === null || v === undefined || (Number.isInteger(v) && Math.abs(v) <= 1e6);
/** A clock reading: classical and daily games run to days (a daily move may take 14), within the INT column. */
const optionalClock = v => v === null || v === undefined || (Number.isInteger(v) && v >= 0 && v <= 2e9);

/** Checks analysed positions sent by a browser (all at once, or one part of them). */
export function decisionsProblem(decisions, gameIds, max = 80000) {
  if (!Array.isArray(decisions) || !decisions.length || decisions.length > max) return 'The analysed positions are missing.';
  for (const d of decisions) {
    if (!isObject(d) || !gameIds.has(d.gameId)) return 'A position does not belong to this bot’s games.';
    if (!Number.isInteger(d.ply) || d.ply < 0 || d.ply > 2000) return 'A position is not valid.';
    if (!text(d.fen, 100) || !text(d.posKey, 120) || !text(d.structKey, 200) || !text(d.materialKey, 60)) return 'A position is not valid.';
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(d.uci) || !text(d.san, 12)) return 'A move is not valid.';
    if (!['opening', 'middlegame', 'endgame'].includes(d.phase) || !['train', 'test'].includes(d.split) || !text(d.timeClass, 20)) return 'A position is not valid.';
    if (!optionalClock(d.clockMs) || !optionalInt(d.playedEval) || !optionalInt(d.bestEval) || !optionalInt(d.cpLoss)) return 'A position is not valid.';
    if (!isObject(d.context) || !Array.isArray(d.tags) || d.tags.length > 40 || !d.tags.every(t => text(t, 60))) return 'A position is not valid.';
  }
  return null;
}

/**
 * Checks a build sent by a browser before anything is stored. Returns the problem as a sentence, or
 * null. It cannot prove the analysis is honest (the owner's device did it); it keeps the data well
 * formed, bounded and tied to this version's games, so a bad upload can only spoil the owner's own bot.
 * The positions come either inside the result or beforehand in parts (`decisionCount` says how many).
 */
export function buildProblem(result, gameIds) {
  if (!isObject(result)) return 'The build result is missing.';
  const { model, profile, validation, decisions } = result;
  if (!isObject(model) || !isObject(model.weights) || !Object.values(model.weights).every(finite)) return 'The bot model is not valid.';
  if (!isObject(model.temperatures) || !Object.values(model.temperatures).every(t => finite(t) && t > 0 && t < 100)) return 'The bot model is not valid.';
  if (!Number.isInteger(model.depth) || model.depth < 6 || model.depth > 22 || !Number.isInteger(model.multipv) || model.multipv < 1 || model.multipv > 8) return 'The analysis settings are not valid.';
  if (!isObject(profile) || !isObject(validation) || typeof validation.passed !== 'boolean') return 'The bot profile is not valid.';
  if (decisions === undefined) return Number.isInteger(result.decisionCount) && result.decisionCount > 0 ? null : 'The analysed positions are missing.';
  return decisionsProblem(decisions, gameIds);
}

const DECISION_COLS = ['version_id', 'game_id', 'ply', 'fen', 'pos_key', 'struct_key', 'material_key', 'move_uci', 'move_san', 'phase', 'time_class', 'clock_ms', 'split', 'context', 'played_eval', 'best_eval', 'cp_loss', 'tags'];

async function insertDecisions(client, versionId, decisions) {
  for (let i = 0; i < decisions.length; i += 300) {
    const values = [], params = [];
    for (const d of decisions.slice(i, i + 300)) {
      const row = [versionId, d.gameId, d.ply, d.fen, d.posKey, d.structKey, d.materialKey, d.uci, d.san, d.phase, d.timeClass, d.clockMs ?? null, d.split, JSON.stringify(d.context), d.playedEval ?? null, d.bestEval ?? null, d.cpLoss ?? null, d.tags];
      values.push(`(${row.map((_, j) => `$${params.length + j + 1}`).join(',')})`);
      params.push(...row);
    }
    await client.query(`INSERT INTO bot_decisions(${DECISION_COLS.join(',')}) VALUES ${values.join(',')}`, params);
  }
}

/** Stores one part of a build's analysed positions; `reset` clears what an earlier attempt sent. */
export async function storeDecisions(db, versionId, decisions, { reset = false } = {}) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    if (reset) await client.query('DELETE FROM bot_decisions WHERE version_id=$1', [versionId]);
    await insertDecisions(client, versionId, decisions);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}

/**
 * Stores a finished build and activates it when it passed validation (the previous version stays
 * until a new one passes). One transaction: a half-stored build never becomes active.
 */
export async function storeBuild(db, versionId, result) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const { rows: [v] } = await client.query('SELECT bot_id,validation FROM bot_versions WHERE id=$1 FOR UPDATE', [versionId]);
    let count;
    if (result.decisions) {
      await client.query('DELETE FROM bot_decisions WHERE version_id=$1', [versionId]);
      await insertDecisions(client, versionId, result.decisions);
      count = result.decisions.length;
    } else {
      ({ rows: [{ count }] } = await client.query('SELECT COUNT(*)::int AS count FROM bot_decisions WHERE version_id=$1', [versionId]));
      if (count !== result.decisionCount) throw Object.assign(new Error('Some analysed positions did not arrive. Build the bot again.'), { status: 409 });
    }
    const passed = result.validation.passed;
    const validation = { ...result.validation, skipped: v.validation?.skipped ?? 0 };
    await client.query(`UPDATE bot_versions SET status=$2,stage='done',progress=100,profile=$3::jsonb,model=$4::jsonb,validation=$5::jsonb,game_count=$6,decision_count=$7,finished_at=NOW(),error=$8 WHERE id=$1`,
      [versionId, passed ? 'ready' : 'failed', JSON.stringify(result.profile), JSON.stringify(result.model), JSON.stringify(validation), result.gameCount, count,
        passed ? null : 'This version did not predict the player’s moves better than plain Stockfish on held-out games, so it was not activated.']);
    if (passed) {
      await client.query("UPDATE bot_versions SET status='archived' WHERE bot_id=$1 AND id<>$2 AND status='ready'", [v.bot_id, versionId]);
      await client.query('UPDATE bots SET active_version_id=$2,updated_at=NOW() WHERE id=$1', [v.bot_id, versionId]);
    }
    await client.query('COMMIT');
    return passed;
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}
