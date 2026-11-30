/*
 * HTTP routes for personalized bots. Returns true when it answered.
 * Access rules: one bot per user; each person gets one free game per bot (one for their own bot,
 * kept even if they delete and recreate it); after that an active monthly subscription is needed.
 * Subscriptions are paid manually and confirmed by an admin. Admins are never locked out.
 */
import { randomBytes } from 'node:crypto';
import { chargeMove, clockFor, liveClock } from '../../src/bots/clock.js';
import { sleep, thinkMs } from './think.js';
import { Chess } from 'chess.js';
import { EnginePool } from './engine.js';
import { chooseMove, applyUci } from './select.js';
import { reviewState } from './review.js';
import { wakeWorker } from '../lib/workerWake.js';
import { USERNAME_RE, gamesFromPgn } from './importers.js';
import { playerNames } from './pgn.js';
import { settings as analysisSettings } from './analysis.js';
import { normalizeCurrency } from '../../src/commerce/money.js';
import { newReference, whatsappLink } from '../../src/commerce/whatsapp.js';
import { DEFAULT_PLANS, normalizePlans, planLabel } from '../../src/bots/plans.js';
import { translate } from '../../src/i18n.js';
import { paymentSettings } from '../lib/orders.js';
import { normalizeAvatar } from '../../src/ui/avatar.js';

let playEngines = null;
const enginesForPlay = () => (playEngines ||= new EnginePool(Number(process.env.BOT_PLAY_ENGINES || 1), 'play'));

const DEFAULT_SETTINGS = { enabled: true, plans: DEFAULT_PLANS.map(p => ({ ...p })), price: DEFAULT_PLANS[0].price, days: DEFAULT_PLANS[0].days, instructions: '' };
const MAX_PGN = 5_000_000;
const REFRESH_COOLDOWN_HOURS = 24;

/**
 * Bot settings. `plans` are the subscription lengths on sale; `price` and `days` mirror the
 * shortest plan for the places that say "from X".
 */
export function normalizeBotSettings(input = {}) {
  const plans = normalizePlans(input);
  const instructions = String(input.instructions ?? '').slice(0, 1000);
  return { enabled: input.enabled !== false, plans, price: plans[0].price, days: plans[0].days, instructions };
}

async function botSettings(db) {
  const { rows } = await db.query("SELECT key,value FROM app_settings WHERE key IN ('bots','currency')");
  const map = Object.fromEntries(rows.map(r => [r.key, r.value]));
  let s = DEFAULT_SETTINGS; try { s = normalizeBotSettings(map.bots || {}); } catch { /* keep defaults */ }
  let currency; try { currency = normalizeCurrency(map.currency); } catch { currency = normalizeCurrency(undefined); }
  return { ...s, currency, whatsapp: (await paymentSettings(db)).whatsapp };
}

async function activeSubscription(db, userId) {
  const { rows } = await db.query("SELECT id,starts_at AS \"startsAt\",ends_at AS \"endsAt\" FROM bot_subscriptions WHERE user_id=$1 AND status='active' AND ends_at>NOW() ORDER BY ends_at DESC LIMIT 1", [userId]);
  return rows[0] || null;
}

/** What this user may do with this bot right now. */
export async function accessFor(db, user, bot) {
  const isOwner = bot.owner_id === user.id;
  const isAdmin = user.role === 'admin';
  let shared = false;
  if (!isOwner && !isAdmin) shared = (await db.query('SELECT 1 FROM bot_access WHERE bot_id=$1 AND user_id=$2', [bot.id, user.id])).rowCount > 0;
  const canView = isOwner || isAdmin || shared;
  const scope = isOwner ? 'own' : bot.id;
  const subscription = await activeSubscription(db, user.id);
  const freeUsed = (await db.query('SELECT 1 FROM bot_free_games WHERE user_id=$1 AND scope=$2', [user.id, scope])).rowCount > 0;
  const { rows: [pending] } = await db.query("SELECT id,reference,amount::float AS amount,days,plan,created_at AS \"createdAt\" FROM bot_subscriptions WHERE user_id=$1 AND status='pending'", [user.id]);
  return {
    isOwner, isAdmin, canView, scope,
    subscription, pending: pending || null,
    freeAvailable: !freeUsed,
    canPlay: canView && (isAdmin || Boolean(subscription) || !freeUsed),
  };
}

const latestVersion = async (db, botId) => (await db.query('SELECT id,version,source,status,stage,progress,error,game_count AS "gameCount",created_at AS "createdAt",finished_at AS "finishedAt" FROM bot_versions WHERE bot_id=$1 ORDER BY version DESC LIMIT 1', [botId])).rows[0] || null;

async function botView(db, bot, { full = false } = {}) {
  const latest = await latestVersion(db, bot.id);
  let active = null;
  if (bot.active_version_id) {
    const { rows: [v] } = await db.query(`SELECT id,version,source,game_count AS "gameCount",decision_count AS "decisionCount",finished_at AS "finishedAt"${full ? ',profile,validation,model' : ",profile->'summary' AS summary,profile->'repertoire'->'white'->0->>'san' AS \"firstMove\",model->'timeClasses' AS \"timeClasses\""} FROM bot_versions WHERE id=$1`, [bot.active_version_id]);
    active = v || null;
    if (active?.model) active = { ...active, timeClasses: active.model.timeClasses, model: undefined, validation: undefined };
    if (active && full) {
      const { rows: games } = await db.query('SELECT played_at AS "playedAt",time_class AS "timeClass",player_color AS color,player_rating AS rating,opponent_rating AS "opponentRating",result FROM bot_source_games WHERE version_id=$1 ORDER BY played_at', [active.id]);
      active.games = games;
    }
  }
  const { rows: [owner] } = await db.query('SELECT display_name AS name,avatar FROM users WHERE id=$1', [bot.owner_id]);
  return {
    id: bot.id, name: bot.name, platform: bot.source_platform, username: bot.source_username, ownerName: owner?.name || '', avatar: bot.avatar || null,
    createdAt: bot.created_at, shareToken: undefined, latest, active,
  };
}

async function loadBot(db, id) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return (await db.query('SELECT * FROM bots WHERE id=$1', [id])).rows[0] || null;
}

async function queueVersion(db, botId, source, uploadPgn = null) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const { rows: [{ next }] } = await client.query('SELECT COALESCE(MAX(version),0)+1 AS next FROM bot_versions WHERE bot_id=$1', [botId]);
    const { rows: [v] } = await client.query('INSERT INTO bot_versions(bot_id,version,source,upload_pgn) VALUES($1,$2,$3,$4) RETURNING id', [botId, next, source, uploadPgn]);
    await client.query('INSERT INTO bot_jobs(version_id) VALUES($1)', [v.id]);
    await client.query('COMMIT');
    wakeWorker(); // after the commit, so the worker can see the job
    return v.id;
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}

function validatePgnSource(data) {
  const pgn = String(data.pgn || '');
  if (!pgn.trim()) throw new Error('Choose a PGN file with the games.');
  if (pgn.length > MAX_PGN) throw new Error('The PGN file is too large (5 MB at most).');
  const player = String(data.player || '').trim();
  if (!player || player.length > 60) throw new Error('Choose which player in the file the bot should learn from.');
  const { games } = gamesFromPgn(pgn, player, 200);
  const { minGames } = analysisSettings();
  if (games.length < minGames) throw new Error(`The file has ${games.length} standard games by ${player}. At least ${minGames} are needed.`);
  return { pgn, player };
}

/** Replay a stored game into its current state. */
function gameState(row) {
  const chess = new Chess();
  const sans = [];
  for (const uci of row.moves) sans.push(applyUci(chess, uci)?.san);
  return {
    id: row.id, botId: row.bot_id, userColor: row.user_color, timeClass: row.time_class, moves: row.moves, sans, fen: chess.fen(),
    status: row.status, result: row.result, ending: row.ending, reasons: row.reasons, free: row.free, createdAt: row.created_at,
    clock: row.white_ms == null ? null : { white: row.white_ms, black: row.black_ms, increment: row.increment_ms, turnStartedAt: row.turn_started_at, serverNow: new Date().toISOString() },
  };
}

const sideToMove = row => (row.moves.length % 2 === 0 ? 'w' : 'b');

/** Ends a timed game whose side to move has run out of time. Returns the (possibly updated) row. */
async function flagIfExpired(client, row) {
  if (row.white_ms == null || row.status !== 'active' || !row.turn_started_at) return row;
  const side = sideToMove(row);
  const live = liveClock({ white: row.white_ms, black: row.black_ms, turnStartedAt: row.turn_started_at }, side);
  if ((side === 'w' ? live.white : live.black) > 0) return row;
  const result = side === row.user_color ? 'loss' : 'win';
  const { rows: [done] } = await client.query(
    "UPDATE bot_games SET status='finished',result=$2,ending='timeout',white_ms=$3,black_ms=$4,updated_at=NOW() WHERE id=$1 RETURNING *",
    [row.id, result, live.white, live.black],
  );
  return done;
}

/** How the game ended, from the user's side, or null if it goes on. */
function ending(chess, userColor) {
  if (chess.isCheckmate()) return { result: chess.turn() === userColor ? 'loss' : 'win', ending: 'checkmate' };
  if (chess.isStalemate()) return { result: 'draw', ending: 'stalemate' };
  if (chess.isThreefoldRepetition()) return { result: 'draw', ending: 'repetition' };
  if (chess.isInsufficientMaterial()) return { result: 'draw', ending: 'insufficient' };
  if (chess.isDraw()) return { result: 'draw', ending: 'fifty' };
  return null;
}

async function botReply(db, bot, row) {
  const { rows: [version] } = await db.query("SELECT id,model,profile->'summary'->'ratings' AS ratings FROM bot_versions WHERE id=$1", [row.version_id]);
  if (!version?.model) throw new Error('This bot is not ready yet.');
  const engines = enginesForPlay();
  if (engines.waiting.length > 20) throw Object.assign(new Error('The bots are very busy right now. Try your move again in a moment.'), { status: 503 });
  return chooseMove({ db, engines, version, moves: row.moves, timeClass: row.time_class });
}

export async function handleBotRoute(req, res, url, ctx) {
  const { pool: db, send, body, requireUser, requireAdmin } = ctx;
  const { pathname } = url;
  const method = req.method;
  if (!pathname.startsWith('/api/bot') && !pathname.startsWith('/api/admin/bot')) return false;
  let m;

  if (method === 'GET' && pathname === '/api/bot-settings') {
    const s = await botSettings(db);
    send(res, 200, s); return true;
  }

  if (method === 'PUT' && pathname === '/api/admin/bot-settings') {
    if (!await requireAdmin(req, res)) return true;
    let s; try { s = normalizeBotSettings(await body(req)); } catch (error) { send(res, 400, { error: error.message }); return true; }
    await db.query("INSERT INTO app_settings(key,value) VALUES('bots',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value", [JSON.stringify(s)]);
    send(res, 200, await botSettings(db)); return true;
  }

  if (method === 'GET' && pathname === '/api/bots/me') {
    const user = await requireUser(req, res); if (!user) return true;
    const { rows: [own] } = await db.query('SELECT * FROM bots WHERE owner_id=$1', [user.id]);
    const { rows: sharedRows } = await db.query('SELECT b.* FROM bot_access a JOIN bots b ON b.id=a.bot_id WHERE a.user_id=$1 ORDER BY a.created_at DESC', [user.id]);
    const bot = own ? { ...(await botView(db, own)), access: await accessFor(db, user, own), shareToken: own.share_token } : null;
    const shared = [];
    for (const b of sharedRows) shared.push({ ...(await botView(db, b)), access: await accessFor(db, user, b) });
    const subscription = await activeSubscription(db, user.id);
    const { rows: [pending] } = await db.query("SELECT id,reference,amount::float AS amount,days,plan,created_at AS \"createdAt\" FROM bot_subscriptions WHERE user_id=$1 AND status='pending'", [user.id]);
    send(res, 200, { bot, shared, subscription, pending: pending || null, settings: await botSettings(db), minGames: analysisSettings().minGames });
    return true;
  }

  if (method === 'POST' && pathname === '/api/bots/players') {
    if (!await requireUser(req, res)) return true;
    const data = await body(req);
    const pgn = String(data.pgn || '');
    if (pgn.length > MAX_PGN) { send(res, 400, { error: 'The PGN file is too large (5 MB at most).' }); return true; }
    send(res, 200, { players: playerNames(pgn).slice(0, 20) }); return true;
  }

  if (method === 'POST' && pathname === '/api/bots') {
    const user = await requireUser(req, res); if (!user) return true;
    const s = await botSettings(db);
    if (!s.enabled && user.role !== 'admin') { send(res, 403, { error: 'Personal bots are not available right now.' }); return true; }
    const data = await body(req);
    const name = String(data.name || '').trim();
    const platform = String(data.platform || '');
    if (!name || name.length > 60) { send(res, 400, { error: 'Give the bot a name (up to 60 characters).' }); return true; }
    if (!['lichess', 'chesscom', 'pgn'].includes(platform)) { send(res, 400, { error: 'Choose where the games come from.' }); return true; }
    let username = String(data.username || '').trim(), pgn = null;
    if (platform === 'pgn') {
      try { ({ pgn, player: username } = validatePgnSource(data)); } catch (error) { send(res, 400, { error: error.message }); return true; }
    } else if (!USERNAME_RE.test(username)) { send(res, 400, { error: 'Enter a valid username.' }); return true; }
    let bot;
    try {
      ({ rows: [bot] } = await db.query('INSERT INTO bots(owner_id,name,source_platform,source_username) VALUES($1,$2,$3,$4) RETURNING *', [user.id, name, platform, username]));
    } catch (error) {
      if (error.code === '23505') { send(res, 409, { error: 'You already have a bot. Each account can create one.' }); return true; }
      throw error;
    }
    await queueVersion(db, bot.id, 'import', pgn);
    send(res, 201, { ...(await botView(db, bot)), access: await accessFor(db, user, bot) }); return true;
  }

  if ((m = pathname.match(/^\/api\/bots\/shared\/([A-Za-z0-9_-]{16,64})(\/join)?$/))) {
    const { rows: [bot] } = await db.query('SELECT * FROM bots WHERE share_token=$1', [m[1]]);
    if (!bot) { send(res, 404, { error: 'This share link is no longer valid.' }); return true; }
    if (method === 'GET' && !m[2]) { const v = await botView(db, bot); send(res, 200, { id: v.id, name: v.name, platform: v.platform, username: v.username, ownerName: v.ownerName, avatar: v.avatar, ready: Boolean(v.active) }); return true; }
    if (method === 'POST' && m[2]) {
      const user = await requireUser(req, res); if (!user) return true;
      if (bot.owner_id !== user.id) await db.query('INSERT INTO bot_access(bot_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [bot.id, user.id]);
      send(res, 200, { id: bot.id }); return true;
    }
  }

  if ((m = pathname.match(/^\/api\/bots\/([0-9a-f-]{36})(?:\/(versions|refresh|upload|share|games|leave|avatar))?$/i))) {
    const user = await requireUser(req, res); if (!user) return true;
    const bot = await loadBot(db, m[1]);
    if (!bot) { send(res, 404, { error: 'Bot not found.' }); return true; }
    const access = await accessFor(db, user, bot);
    if (!access.canView) { send(res, 404, { error: 'Bot not found.' }); return true; }
    const action = m[2] || '';
    const manage = access.isOwner || access.isAdmin;

    if (method === 'GET' && !action) { send(res, 200, { ...(await botView(db, bot, { full: true })), access, shareToken: manage ? bot.share_token : undefined }); return true; }

    if (method === 'PUT' && action === 'avatar') {
      if (!manage) { send(res, 403, { error: 'Only the bot’s creator can change it.' }); return true; }
      const avatar = normalizeAvatar((await body(req)).avatar);
      if (!avatar) { send(res, 400, { error: 'Choose an avatar first.' }); return true; }
      await db.query('UPDATE bots SET avatar=$2::jsonb,updated_at=NOW() WHERE id=$1', [bot.id, JSON.stringify(avatar)]);
      send(res, 200, { avatar }); return true;
    }

    if (method === 'GET' && action === 'versions') {
      const { rows } = await db.query('SELECT id,version,source,status,stage,progress,error,game_count AS "gameCount",created_at AS "createdAt",finished_at AS "finishedAt",validation->\'agreement\' AS agreement,validation->\'engineAgreement\' AS "engineAgreement" FROM bot_versions WHERE bot_id=$1 ORDER BY version DESC', [bot.id]);
      send(res, 200, rows.map(r => ({ ...r, active: r.id === bot.active_version_id }))); return true;
    }

    if (method === 'DELETE' && !action) {
      if (!manage) { send(res, 403, { error: 'Only the bot’s creator can delete it.' }); return true; }
      await db.query('DELETE FROM bots WHERE id=$1', [bot.id]);
      send(res, 200, { deleted: true }); return true;
    }

    if (method === 'POST' && action === 'leave') {
      await db.query('DELETE FROM bot_access WHERE bot_id=$1 AND user_id=$2', [bot.id, user.id]);
      send(res, 200, { left: true }); return true;
    }

    if (method === 'POST' && (action === 'refresh' || action === 'upload')) {
      if (!manage) { send(res, 403, { error: 'Only the bot’s creator can update it.' }); return true; }
      if (!access.isAdmin && !access.subscription) { send(res, 402, { error: 'Updating a bot needs an active subscription.' }); return true; }
      const latest = await latestVersion(db, bot.id);
      if (latest && ['queued', 'analysing'].includes(latest.status)) { send(res, 409, { error: 'This bot is already being analysed.' }); return true; }
      if (!access.isAdmin && latest && Date.now() - new Date(latest.createdAt).getTime() < REFRESH_COOLDOWN_HOURS * 3600e3) { send(res, 429, { error: 'A bot can be updated once a day. Try again tomorrow.' }); return true; }
      let pgn = null;
      if (action === 'refresh' && bot.source_platform === 'pgn') { send(res, 400, { error: 'This bot was built from a file. Upload a new PGN file instead.' }); return true; }
      if (action === 'upload') {
        try { const v = validatePgnSource(await body(req)); pgn = v.pgn; if (v.player.toLowerCase() !== bot.source_username.toLowerCase()) await db.query('UPDATE bots SET source_username=$2 WHERE id=$1', [bot.id, v.player]); } catch (error) { send(res, 400, { error: error.message }); return true; }
      }
      await queueVersion(db, bot.id, action === 'refresh' ? 'refresh' : 'upload', pgn);
      send(res, 202, await botView(db, { ...bot, ...(await loadBot(db, bot.id)) })); return true;
    }

    if (action === 'share' && (method === 'POST' || method === 'DELETE')) {
      if (!manage) { send(res, 403, { error: 'Only the bot’s creator can share it.' }); return true; }
      if (method === 'POST') {
        const token = randomBytes(18).toString('base64url');
        await db.query('UPDATE bots SET share_token=$2 WHERE id=$1', [bot.id, token]);
        send(res, 200, { shareToken: token }); return true;
      }
      // stop sharing: the link stops working and everyone it was shared with loses access
      await db.query('UPDATE bots SET share_token=NULL WHERE id=$1', [bot.id]);
      await db.query('DELETE FROM bot_access WHERE bot_id=$1', [bot.id]);
      send(res, 200, { shareToken: null }); return true;
    }

    if (method === 'GET' && action === 'games') {
      const { rows } = await db.query('SELECT * FROM bot_games WHERE bot_id=$1 AND user_id=$2 ORDER BY created_at DESC LIMIT 30', [bot.id, user.id]);
      send(res, 200, rows.map(gameState)); return true;
    }

    if (method === 'POST' && action === 'games') {
      if (!bot.active_version_id) { send(res, 409, { error: 'This bot is not ready yet.' }); return true; }
      const { rows: [current] } = await db.query("SELECT * FROM bot_games WHERE bot_id=$1 AND user_id=$2 AND status='active'", [bot.id, user.id]);
      if (current) { send(res, 200, gameState(current)); return true; }
      if (!access.canPlay) { send(res, 402, { error: 'Your free game with this bot is used. Subscribe to keep playing.', locked: true }); return true; }
      const data = await body(req);
      const color = data.color === 'b' ? 'b' : data.color === 'w' ? 'w' : (Math.random() < 0.5 ? 'w' : 'b');
      const { rows: [version] } = await db.query('SELECT model FROM bot_versions WHERE id=$1', [bot.active_version_id]);
      const classes = version.model?.timeClasses || [];
      const timeClass = classes.includes(data.timeClass) ? data.timeClass : classes[0] || 'blitz';
      const free = !access.isAdmin && !access.subscription;
      const clock = clockFor(data.clock);
      const client = await db.connect();
      let row;
      try {
        await client.query('BEGIN');
        if (free) {
          const used = await client.query('INSERT INTO bot_free_games(user_id,scope) VALUES($1,$2) ON CONFLICT DO NOTHING', [user.id, access.scope]);
          if (!used.rowCount) { await client.query('ROLLBACK'); send(res, 402, { error: 'Your free game with this bot is used. Subscribe to keep playing.', locked: true }); return true; }
        }
        ({ rows: [row] } = await client.query('INSERT INTO bot_games(bot_id,version_id,user_id,user_color,time_class,free,white_ms,black_ms,increment_ms,turn_started_at) VALUES($1,$2,$3,$4,$5,$6,$7,$7,$8,$9) RETURNING *',
          [bot.id, bot.active_version_id, user.id, color, timeClass, free, clock?.initial ?? null, clock?.increment ?? 0, clock ? new Date() : null]));
        await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
      if (color === 'b') {
        const started = Date.now();
        const move = await botReply(db, bot, row);
        await sleep(Math.max(0, thinkMs({ timeClass, ply: 0, obvious: move.reason?.obvious }) - (Date.now() - started)));
        // The clock starts for the learner once the bot's first move is on the board.
        ({ rows: [row] } = await db.query('UPDATE bot_games SET moves=array_append(moves,$2),reasons=reasons || $3::jsonb,turn_started_at=CASE WHEN white_ms IS NULL THEN NULL ELSE clock_timestamp() END,updated_at=NOW() WHERE id=$1 RETURNING *', [row.id, move.uci, JSON.stringify([{ ply: 0, ...move.reason }])]));
      }
      send(res, 201, gameState(row)); return true;
    }
  }

  // Game review: engine analysis of a finished game, made once by the worker. POST asks for it.
  if ((m = pathname.match(/^\/api\/bot-games\/([0-9a-f-]{36})\/analysis$/i)) && (method === 'GET' || method === 'POST')) {
    const user = await requireUser(req, res); if (!user) return true;
    const { rows: [game] } = await db.query('SELECT id,status FROM bot_games WHERE id=$1 AND user_id=$2', [m[1], user.id]);
    if (!game) { send(res, 404, { error: 'Game not found.' }); return true; }
    if (method === 'POST') {
      if (game.status !== 'finished') { send(res, 409, { error: 'Finish the game to review it.' }); return true; }
      // Queue it once; a failed review can be asked for again.
      await db.query(`INSERT INTO bot_game_reviews(game_id) VALUES($1)
        ON CONFLICT (game_id) DO UPDATE SET status='queued',attempts=0,progress=0,error=NULL,created_at=NOW() WHERE bot_game_reviews.status='failed'`, [game.id]);
    }
    const { rows: [review] } = await db.query('SELECT status,progress,analysis FROM bot_game_reviews WHERE game_id=$1', [game.id]);
    if (method === 'POST' && review?.status === 'queued') wakeWorker();
    send(res, 200, reviewState(review)); return true;
  }

  if ((m = pathname.match(/^\/api\/bot-games\/([0-9a-f-]{36})(?:\/(move|resign|undo|hint))?$/i))) {
    const user = await requireUser(req, res); if (!user) return true;
    const action = m[2] || '';
    const client = await db.connect();
    let deferred = null; // a bot reply shown after its thinking pause, once the connection is back in the pool
    try {
      await client.query('BEGIN');
      const { rows: [locked] } = await client.query('SELECT * FROM bot_games WHERE id=$1 AND user_id=$2 FOR UPDATE', [m[1], user.id]);
      if (!locked) { await client.query('ROLLBACK'); send(res, 404, { error: 'Game not found.' }); return true; }
      const row = await flagIfExpired(client, locked);
      if (method === 'GET' && !action) { await client.query('COMMIT'); send(res, 200, gameState(row)); return true; }
      if (row !== locked) { await client.query('COMMIT'); send(res, 409, { error: 'Your time ran out.', game: gameState(row) }); return true; }
      if (method !== 'POST' || !action) { await client.query('ROLLBACK'); return false; }
      if (row.status !== 'active') { await client.query('ROLLBACK'); send(res, 409, { error: 'This game is over.' }); return true; }
      if (action === 'undo') {
        // take back the user's last move and the bot's reply to it
        const userTurn = (row.moves.length % 2 === 0) === (row.user_color === 'w');
        const drop = userTurn ? 2 : 1;
        const keep = row.moves.length - drop;
        if (keep < (row.user_color === 'b' ? 1 : 0)) { await client.query('ROLLBACK'); send(res, 409, { error: 'There is no move to take back.' }); return true; }
        // In a timed game both clocks keep what they have left, and the learner's starts again from now.
        const { rows: [next] } = await client.query('UPDATE bot_games SET moves=$2,reasons=$3::jsonb,turn_started_at=CASE WHEN white_ms IS NULL THEN NULL ELSE clock_timestamp() END,updated_at=NOW() WHERE id=$1 RETURNING *', [row.id, row.moves.slice(0, keep), JSON.stringify(row.reasons.filter(r => r.ply < keep))]);
        await client.query('COMMIT'); send(res, 200, gameState(next)); return true;
      }
      if (action === 'hint') {
        await client.query('ROLLBACK');
        const chess = new Chess();
        for (const uci of row.moves) applyUci(chess, uci);
        if (chess.turn() !== row.user_color) { send(res, 409, { error: 'Wait for the bot to move.' }); return true; }
        const [best] = await enginesForPlay().analyse(chess.fen(), { depth: 10, multipv: 1 });
        send(res, 200, { from: best?.move?.slice(0, 2) || null, to: best?.move?.slice(2, 4) || null }); return true;
      }
      if (action === 'resign') {
        const { rows: [done] } = await client.query("UPDATE bot_games SET status='finished',result='loss',ending='resigned',updated_at=NOW() WHERE id=$1 RETURNING *", [row.id]);
        await client.query('COMMIT'); send(res, 200, gameState(done)); return true;
      }
      const data = await body(req);
      const chess = new Chess();
      for (const uci of row.moves) applyUci(chess, uci);
      if (chess.turn() !== row.user_color) { await client.query('ROLLBACK'); send(res, 409, { error: 'Wait for the bot to move.' }); return true; }
      if (Number.isInteger(data.ply) && data.ply !== row.moves.length) { await client.query('ROLLBACK'); send(res, 409, { error: 'The game moved on. Reload to continue.' }); return true; }
      const played = applyUci(chess, String(data.uci || ''));
      if (!played) { await client.query('ROLLBACK'); send(res, 400, { error: 'That move is not legal.' }); return true; }
      const moves = [...row.moves, played.from + played.to + (played.promotion || '')];
      let over = ending(chess, row.user_color), reasons = row.reasons;
      // Timed game: charge the learner for their thinking time, then the bot for its own.
      let times = row.white_ms == null ? null : chargeMove({ white: row.white_ms, black: row.black_ms, increment: row.increment_ms }, row.user_color, Date.now() - new Date(row.turn_started_at).getTime());
      if (times?.flagged) { moves.pop(); over = { result: 'loss', ending: 'timeout' }; }
      // Human pace: the reply appears after a short think. The pause is charged to the bot's clock and
      // the learner's clock starts when the move appears; the lock is released before waiting.
      let pause = 0;
      if (!over) {
        const bot = await loadBot(client, row.bot_id);
        const thinking = Date.now();
        const reply = await botReply(db, bot, { ...row, moves });
        const computed = Date.now() - thinking;
        const botSide = row.user_color === 'w' ? 'b' : 'w';
        const remaining = times ? (botSide === 'w' ? times.white : times.black) : null;
        pause = Math.max(0, thinkMs({ timeClass: row.time_class, ply: moves.length, obvious: reply.reason?.obvious, remainingMs: remaining }) - computed);
        moves.push(reply.uci);
        applyUci(chess, reply.uci);
        reasons = [...reasons, { ply: moves.length - 1, ...reply.reason }];
        over = ending(chess, row.user_color);
        if (times) {
          times = chargeMove({ ...times, increment: row.increment_ms }, botSide, computed + pause);
          if (times.flagged && !over) over = { result: 'win', ending: 'timeout' };
        }
      }
      const { rows: [next] } = await client.query('UPDATE bot_games SET moves=$2,reasons=$3::jsonb,status=$4,result=$5,ending=$6,white_ms=COALESCE($7,white_ms),black_ms=COALESCE($8,black_ms),turn_started_at=CASE WHEN white_ms IS NULL THEN NULL ELSE clock_timestamp() + make_interval(secs => $9::float / 1000) END,updated_at=NOW() WHERE id=$1 RETURNING *',
        [row.id, moves, JSON.stringify(reasons), over ? 'finished' : 'active', over?.result || null, over?.ending || null, times?.white ?? null, times?.black ?? null, pause]);
      await client.query('COMMIT');
      deferred = { next, pause };
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); if (error.status) { send(res, error.status, { error: error.message }); return true; } throw error; } finally { client.release(); }
    if (deferred) {
      if (deferred.pause) await sleep(deferred.pause);
      const shown = gameState(deferred.next);
      if (shown.clock) shown.clock.serverNow = new Date().toISOString();
      send(res, 200, shown);
    }
    return true;
  }

  if (method === 'POST' && pathname === '/api/bot-subscription') {
    const user = await requireUser(req, res); if (!user) return true;
    const s = await botSettings(db);
    const data = await body(req);
    // paying on WhatsApp: the request gets a short order reference the customer quotes in the chat
    const viaWhatsapp = Boolean(data.whatsapp && s.whatsapp);
    const plan = data.planId ? s.plans.find(p => p.id === data.planId) : s.plans[0];
    if (!plan) { send(res, 400, { error: 'Choose one of the plans.' }); return true; }
    const reference = viaWhatsapp ? newReference() : String(data.reference || '').trim().slice(0, 200);
    const language = data.language === 'ar' ? 'ar' : 'en';
    try {
      const { rows: [row] } = await db.query("INSERT INTO bot_subscriptions(user_id,amount,currency,days,reference,plan) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,reference,amount::float AS amount,days,plan,created_at AS \"createdAt\"", [user.id, plan.price, s.currency.code, plan.days, reference, plan.id]);
      const label = planLabel(plan.days, (text, params) => translate(text, language, params));
      const whatsappUrl = viaWhatsapp
        ? whatsappLink(s.whatsapp, { reference, days: plan.days, plan: label, total: plan.price, name: user.name, email: user.email }, s.currency, language)
        : '';
      send(res, 201, { pending: row, whatsappUrl });
    } catch (error) {
      if (error.code === '23505') { send(res, 409, { error: 'Your payment is already waiting for confirmation.' }); return true; }
      throw error;
    }
    return true;
  }

  if (method === 'GET' && pathname === '/api/admin/bot-subscriptions') {
    if (!await requireAdmin(req, res)) return true;
    const { rows } = await db.query(`SELECT s.id,s.status,s.amount,s.currency,s.days,s.plan,s.reference,s.starts_at AS "startsAt",s.ends_at AS "endsAt",s.created_at AS "createdAt",s.reviewed_at AS "reviewedAt",
      u.display_name AS "userName",u.email AS "userEmail" FROM bot_subscriptions s JOIN users u ON u.id=s.user_id ORDER BY (s.status='pending') DESC,s.created_at DESC LIMIT 200`);
    send(res, 200, rows); return true;
  }

  if (method === 'PATCH' && (m = pathname.match(/^\/api\/admin\/bot-subscriptions\/([0-9a-f-]{36})$/i))) {
    const admin = await requireAdmin(req, res); if (!admin) return true;
    const { action } = await body(req);
    if (!['confirm', 'reject'].includes(action)) { send(res, 400, { error: 'Choose confirm or reject.' }); return true; }
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const { rows: [sub] } = await client.query("SELECT * FROM bot_subscriptions WHERE id=$1 AND status='pending' FOR UPDATE", [m[1]]);
      if (!sub) { await client.query('ROLLBACK'); send(res, 404, { error: 'This request was already handled.' }); return true; }
      if (action === 'reject') await client.query("UPDATE bot_subscriptions SET status='rejected',reviewed_by=$2,reviewed_at=NOW() WHERE id=$1", [sub.id, admin.id]);
      else {
        // a renewal starts when the current month ends, so paying early never loses days
        const { rows: [{ start }] } = await client.query("SELECT GREATEST(NOW(), COALESCE((SELECT MAX(ends_at) FROM bot_subscriptions WHERE user_id=$1 AND status='active'), NOW())) AS start", [sub.user_id]);
        await client.query("UPDATE bot_subscriptions SET status='active',starts_at=$3,ends_at=$3::timestamptz + make_interval(days => days),reviewed_by=$2,reviewed_at=NOW() WHERE id=$1", [sub.id, admin.id, start]);
      }
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
    send(res, 200, { ok: true }); return true;
  }

  if (method === 'GET' && pathname === '/api/admin/bots') {
    if (!await requireAdmin(req, res)) return true;
    const { rows } = await db.query(`SELECT b.id,b.name,b.source_platform AS platform,b.source_username AS username,b.created_at AS "createdAt",u.display_name AS "ownerName",
      v.status,v.stage,v.progress,v.error,v.version,(SELECT COUNT(*)::int FROM bot_games g WHERE g.bot_id=b.id) AS games
      FROM bots b JOIN users u ON u.id=b.owner_id LEFT JOIN LATERAL (SELECT * FROM bot_versions WHERE bot_id=b.id ORDER BY version DESC LIMIT 1) v ON TRUE ORDER BY b.created_at DESC`);
    send(res, 200, rows); return true;
  }

  return false;
}
