/*
 * HTTP routes for personalized bots. Returns true when it answered.
 * Access rules (src/bots/plans.js):
 *  - Fast bots (latest 50 games) are free to build and play, as often as you like.
 *  - In-depth bots (200 games) need Pro; Master bots (up to 2,000 games) need Premium. Without the
 *    subscription they are kept but locked until it is renewed.
 *  - One bot per account without a subscription (its "free pick"); up to 10 with one. When the
 *    subscription ends, only the free pick keeps playing (if it is a Fast bot).
 * Subscriptions are paid by card (server/routes/cardPayments.js), by CliQ (arranged on WhatsApp, confirmed by an admin)
 * or in the Android app (server/routes/playBilling.js). Admins are never locked out.
 */
import { randomBytes } from 'node:crypto';
import { chargeMove, clockFor, liveClock } from '../../src/bots/clock.js';
import { Chess } from 'chess.js';
import { applyUci } from '../../src/botcore/select.js';
import { analysisProblem, reviewState, storeAnalysis } from './review.js';
import { USERNAME_RE, fetchGames, gamesFromPgn } from './importers.js';
import { playerNames } from '../../src/botcore/pgn.js';
import { buildProblem, decisionsProblem, gamesForBuild, ingestGames, settings as analysisSettings, storeBuild, storeDecisions } from './analysis.js';
import { normalizeCurrency } from '../../src/commerce/money.js';
import { whatsappLink } from '../../src/commerce/whatsapp.js';
import { BOT_TIERS, DEFAULT_PLANS, DEFAULT_PREMIUM_PLANS, SUB_TIERS, botLimit, normalizeLimits, normalizePlans, planLabel, tierAtLeast } from '../../src/bots/plans.js';
import { defaultLimits } from './analysis.js';
import { notifyBotReady } from '../lib/push.js';
import { normalizeCopy } from '../../src/bots/planCopy.js';
import { lookupPlayer } from './importers.js';
import { translate } from '../../src/i18n.arabic.js';
import { newReference, paymentSettings } from '../lib/orders.js';
import { findPromo, lockUser, promoUsed, redeemPromo, spendPromo } from '../lib/promos.js';
import { applyPromo, describePromo, normalizePromoCode, promoProblem, subscriptionPromoProblem } from '../../src/commerce/promo.js';
import { normalizeAvatar } from '../../src/ui/avatar.js';


const DEFAULT_SETTINGS = { enabled: true, plans: DEFAULT_PLANS.map(p => ({ ...p })), premiumPlans: DEFAULT_PREMIUM_PLANS.map(p => ({ ...p })), price: DEFAULT_PLANS[0].price, days: DEFAULT_PLANS[0].days };
const BUILDING = ['queued', 'fetching', 'waiting', 'analysing'];
const MAX_PGN = 5_000_000;
const REFRESH_COOLDOWN_HOURS = 24;

/**
 * Bot settings. `plans` are the Pro lengths on sale and `premiumPlans` the Premium ones; `price` and
 * `days` mirror the shortest Pro plan for the places that say "from X".
 */
export function normalizeBotSettings(input = {}) {
  const plans = normalizePlans(input);
  const premiumPlans = normalizePlans({ plans: input.premiumPlans }, DEFAULT_PREMIUM_PLANS);
  // limits saved before they were settings fall back to the server's defaults (environment variables)
  const limits = normalizeLimits(input.limits || {}, defaultLimits());
  const copy = normalizeCopy(input.copy);
  return { enabled: input.enabled !== false, plans, premiumPlans, price: plans[0].price, days: plans[0].days, premiumPrice: premiumPlans[0].price, limits, maxBots: limits.maxBots, copy };
}

export async function botSettings(db) {
  const { rows } = await db.query("SELECT key,value FROM app_settings WHERE key IN ('bots','currency')");
  const map = Object.fromEntries(rows.map(r => [r.key, r.value]));
  let s = DEFAULT_SETTINGS; try { s = normalizeBotSettings(map.bots || {}); } catch { /* keep defaults */ }
  let currency; try { currency = normalizeCurrency(map.currency); } catch { currency = normalizeCurrency(undefined); }
  return { ...s, currency, whatsapp: (await paymentSettings(db)).whatsapp };
}

/** The user's best active subscription ({ id, tier, startsAt, endsAt }), Premium before Pro. */
export async function activeSubscription(db, userId) {
  const { rows } = await db.query("SELECT id,tier,starts_at AS \"startsAt\",ends_at AS \"endsAt\" FROM bot_subscriptions WHERE user_id=$1 AND status='active' AND starts_at<=NOW() AND ends_at>NOW() ORDER BY (tier='premium') DESC,ends_at DESC LIMIT 1", [userId]);
  return rows[0] || null;
}

const pendingSubscription = async (db, userId) => (await db.query("SELECT id,tier,reference,amount::float AS amount,discount::float AS discount,days,plan,created_at AS \"createdAt\" FROM bot_subscriptions WHERE user_id=$1 AND status='pending'", [userId])).rows[0] || null;

/** The kind of bot (fast, deep, master): its active version's, or the one being built. */
async function botTier(db, bot) {
  const { rows: [v] } = await db.query('SELECT tier FROM bot_versions WHERE id=$1 OR (bot_id=$2 AND $1::uuid IS NULL) ORDER BY version DESC LIMIT 1', [bot.active_version_id, bot.id]);
  return v?.tier || 'fast';
}

/**
 * Whether `user` may play `tier` bots of this kind. Pure, so the rules read in one place:
 * Pro/Premium bots need the subscription; a Fast bot plays free for people it is shared with, and for
 * its owner when it is their free pick (any subscription unlocks every Fast bot).
 */
export function playRule({ tier, isOwner, isAdmin, freePick, subscription }) {
  if (isAdmin) return { canPlay: true, lockReason: null };
  const needs = BOT_TIERS[tier]?.needs || null;
  if (needs) return tierAtLeast(subscription, needs) ? { canPlay: true, lockReason: null } : { canPlay: false, lockReason: needs };
  if (subscription || !isOwner || freePick) return { canPlay: true, lockReason: null };
  return { canPlay: false, lockReason: 'extra_bot' };
}

/** What this user may do with this bot right now. */
export async function accessFor(db, user, bot, known = {}) {
  const isOwner = bot.owner_id === user.id;
  const isAdmin = user.role === 'admin';
  let shared = false;
  if (!isOwner && !isAdmin) shared = (await db.query('SELECT 1 FROM bot_access WHERE bot_id=$1 AND user_id=$2', [bot.id, user.id])).rowCount > 0;
  const canView = isOwner || isAdmin || shared;
  const subscription = known.subscription !== undefined ? known.subscription : await activeSubscription(db, user.id);
  const pending = known.pending !== undefined ? known.pending : await pendingSubscription(db, user.id);
  const tier = await botTier(db, bot);
  const rule = playRule({ tier, isOwner, isAdmin, freePick: bot.is_free_pick, subscription });
  return {
    isOwner, isAdmin, canView, tier, freePick: Boolean(bot.is_free_pick),
    subscription, pending,
    canPlay: canView && rule.canPlay,
    locked: canView && !rule.canPlay,
    lockReason: rule.lockReason,
  };
}

/** The sentence a locked bot answers with. */
const lockMessage = reason => (reason === 'premium' ? 'Master bots need a Premium subscription.'
  : reason === 'pro' ? 'In-depth bots need a subscription.'
    : 'Without a subscription you can play one bot: make this your free bot, or subscribe.');

const latestVersion = async (db, botId) => (await db.query('SELECT id,version,source,tier,status,stage,progress,error,game_count AS "gameCount",created_at AS "createdAt",finished_at AS "finishedAt" FROM bot_versions WHERE bot_id=$1 ORDER BY version DESC LIMIT 1', [botId])).rows[0] || null;

async function botView(db, bot, { full = false } = {}) {
  const latest = await latestVersion(db, bot.id);
  let active = null;
  if (bot.active_version_id) {
    const { rows: [v] } = await db.query(`SELECT id,version,source,tier,game_count AS "gameCount",decision_count AS "decisionCount",finished_at AS "finishedAt"${full ? ',profile,validation,model' : ",profile->'summary' AS summary,profile->'repertoire'->'white'->0->>'san' AS \"firstMove\",model->'timeClasses' AS \"timeClasses\""} FROM bot_versions WHERE id=$1`, [bot.active_version_id]);
    active = v || null;
    if (active?.model) active = { ...active, timeClasses: active.model.timeClasses, model: undefined, validation: undefined };
    if (active && full) {
      const { rows: games } = await db.query('SELECT played_at AS "playedAt",time_class AS "timeClass",player_color AS color,player_rating AS rating,opponent_rating AS "opponentRating",result FROM bot_source_games WHERE version_id=$1 ORDER BY played_at', [active.id]);
      active.games = games;
    }
  }
  const { rows: [owner] } = await db.query('SELECT display_name AS name,avatar FROM users WHERE id=$1', [bot.owner_id]);
  // an In-depth or Master version kept aside while the bot runs as Fast: restorable on renewal
  const { rows: [kept] } = await db.query("SELECT id,tier,version,finished_at AS \"finishedAt\" FROM bot_versions WHERE bot_id=$1 AND status='archived' AND tier IN ('deep','master') AND profile IS NOT NULL ORDER BY version DESC LIMIT 1", [bot.id]);
  const { rows: [{ last }] } = await db.query('SELECT MAX(updated_at) AS last FROM bot_games WHERE bot_id=$1', [bot.id]);
  return {
    id: bot.id, name: bot.name, platform: bot.source_platform, username: bot.source_username, ownerName: owner?.name || '', avatar: bot.avatar || (bot.photo ? { photo: bot.photo } : null),
    createdAt: bot.created_at, shareToken: undefined, latest, active, freePick: Boolean(bot.is_free_pick),
    restorable: kept && (!active || active.tier === 'fast') ? kept : null, lastPlayedAt: last || null,
  };
}

async function loadBot(db, id) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return (await db.query('SELECT * FROM bots WHERE id=$1', [id])).rows[0] || null;
}

/**
 * Fetch a version's games in the background (network only, no analysis). The owner's browser then
 * builds the bot. Failures are stored on the version.
 */
function startIngest(db, versionId) {
  ingestGames(db, versionId).catch(error => console.error(`Fetching games for ${versionId} failed:`, error.message));
}

async function queueVersion(db, botId, source, uploadPgn = null, tier = 'fast') {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const { rows: [{ next }] } = await client.query('SELECT COALESCE(MAX(version),0)+1 AS next FROM bot_versions WHERE bot_id=$1', [botId]);
    const { rows: [v] } = await client.query('INSERT INTO bot_versions(bot_id,version,source,upload_pgn,tier) VALUES($1,$2,$3,$4,$5) RETURNING id', [botId, next, source, uploadPgn, tier]);
    await client.query('COMMIT');
    startIngest(db, v.id);
    return v.id;
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}

/**
 * Throws when a Lichess or Chess.com player has fewer standard games than a bot needs. Reads a few
 * dozen recent games, filtered as the full import filters them; the import checks again with all of them.
 */
async function checkEnoughGames(platform, username) {
  const { minGames } = analysisSettings();
  const { games } = await fetchGames(platform, username, { limit: minGames * 2 });
  if (games.length < minGames) throw new Error(`Only ${games.length} standard games were found for this player. At least ${minGames} are needed.`);
}

function validatePgnSource(data) {
  const pgn = String(data.pgn || '');
  if (!pgn.trim()) throw new Error('Choose a PGN file with the games.');
  if (pgn.length > MAX_PGN) throw new Error('The PGN file is too large (5 MB at most).');
  const player = String(data.player || '').trim();
  if (!player || player.length > 60) throw new Error('Choose which player in the file the bot should learn from.');
  const { games } = gamesFromPgn(pgn, player, 2000);
  const { minGames } = analysisSettings();
  if (games.length < minGames) throw new Error(`The file has ${games.length} standard games by ${player}. At least ${minGames} are needed.`);
  return { pgn, player };
}

/** Replay a stored game into its current state. */
export function gameState(row) {
  const chess = new Chess();
  const sans = [];
  for (const uci of row.moves) sans.push(applyUci(chess, uci)?.san);
  return {
    id: row.id, botId: row.bot_id, userColor: row.user_color, timeClass: row.time_class, moves: row.moves, sans, fen: chess.fen(),
    status: row.status, result: row.result, ending: row.ending, reasons: row.reasons, free: row.free, tier: row.tier || null, createdAt: row.created_at,
    clock: row.white_ms == null ? null : { white: row.white_ms, black: row.black_ms, increment: row.increment_ms, turnStartedAt: row.turn_started_at, serverNow: new Date().toISOString() },
  };
}

const sideToMove = row => (row.moves.length % 2 === 0 ? 'w' : 'b');

/**
 * Turns a paid request into an active subscription.
 *  - A renewal of the same tier starts when the current period ends, so paying early never loses days.
 *  - Pro bought during Premium starts when Premium ends.
 *  - Premium bought during Pro starts now; the Pro days left are added to its end and Pro stops.
 */
export async function activate(client, sub, adminId) {
  await lockUser(client, sub.user_id); // two payments at once follow each other instead of overlapping
  let start, carry = 0;
  if (sub.tier === 'premium') {
    ({ rows: [{ start }] } = await client.query("SELECT GREATEST(NOW(), COALESCE((SELECT MAX(ends_at) FROM bot_subscriptions WHERE user_id=$1 AND status='active' AND tier='premium'), NOW())) AS start", [sub.user_id]));
    const { rows: [{ seconds }] } = await client.query("SELECT COALESCE(SUM(EXTRACT(EPOCH FROM ends_at - GREATEST(NOW(), starts_at))),0)::float AS seconds FROM bot_subscriptions WHERE user_id=$1 AND status='active' AND tier='pro' AND ends_at>NOW()", [sub.user_id]);
    carry = Math.max(0, seconds);
    if (carry) await client.query("UPDATE bot_subscriptions SET ends_at=GREATEST(starts_at, NOW()) WHERE user_id=$1 AND status='active' AND tier='pro' AND ends_at>NOW()", [sub.user_id]);
  } else {
    ({ rows: [{ start }] } = await client.query("SELECT GREATEST(NOW(), COALESCE((SELECT MAX(ends_at) FROM bot_subscriptions WHERE user_id=$1 AND status='active'), NOW())) AS start", [sub.user_id]));
  }
  await client.query("UPDATE bot_subscriptions SET status='active',starts_at=$3,ends_at=$3::timestamptz + make_interval(days => days) + make_interval(secs => $4),reviewed_by=$2,reviewed_at=NOW() WHERE id=$1", [sub.id, adminId, start, carry]);
  // a promo code counts as used once the subscription it discounted is active
  if (sub.promo_id) await (Number(sub.discount) > 0 ? spendPromo : redeemPromo)(client, sub.promo_id, sub.user_id, { subscriptionId: sub.id });
}

/**
 * A promo code checked for a subscription: the code row (locked when `client` is in a transaction),
 * or { error, status } when this user cannot use it. `tier` is optional: without it, a code for
 * either tier passes and the client shows which plans it covers.
 */
export async function subscriptionPromo(db, userId, rawCode, tier, lock = false) {
  let code; try { code = normalizePromoCode(rawCode); } catch (error) { return { error: error.message, status: 400 }; }
  const promo = await findPromo(db, code, lock);
  const problem = promoProblem(promo) || subscriptionPromoProblem(promo, tier);
  if (problem) return { error: problem, status: promo ? 409 : 404 };
  if (await promoUsed(db, promo.id, userId)) return { error: 'You have already used this promo code.', status: 409 };
  return { promo };
}

// Username checks hit Lichess and Chess.com: a few per minute per person, answers cached for 10 minutes.
const lookups = new Map();
function lookupAllowed(userId) {
  const now = Date.now();
  const recent = (lookups.get(userId) || []).filter(at => now - at < 60_000);
  if (recent.length >= 20) return false;
  recent.push(now); lookups.set(userId, recent);
  if (lookups.size > 5000) lookups.clear();
  return true;
}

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
export function ending(chess, userColor) {
  if (chess.isCheckmate()) return { result: chess.turn() === userColor ? 'loss' : 'win', ending: 'checkmate' };
  if (chess.isStalemate()) return { result: 'draw', ending: 'stalemate' };
  if (chess.isThreefoldRepetition()) return { result: 'draw', ending: 'repetition' };
  if (chess.isInsufficientMaterial()) return { result: 'draw', ending: 'insufficient' };
  if (chess.isDraw()) return { result: 'draw', ending: 'fifty' };
  return null;
}

/** A move's explanation as sent by the browser, kept small and of known types. */
function cleanReason(r = {}) {
  const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : null);
  const int = v => (Number.isInteger(v) && Math.abs(v) < 1e6 ? v : null);
  return {
    sources: Array.isArray(r.sources) ? r.sources.slice(0, 6).map(v => str(v, 20)).filter(Boolean) : [],
    seen: int(r.seen) ?? 0, similar: int(r.similar) ?? 0, trap: r.trap === true,
    engineRank: int(r.engineRank), motifs: Array.isArray(r.motifs) ? r.motifs.slice(0, 10).map(v => str(v, 30)).filter(Boolean) : [],
    probability: Math.max(0, Math.min(100, int(r.probability) ?? 0)), candidates: int(r.candidates) ?? 0, obvious: r.obvious === true, rating: int(r.rating),
  };
}

/** A stored game for a history list: the game, and who the opponent was (a bot, or a book's computer). */
const HISTORY_SQL = `SELECT g.*,v.tier,b.name AS bot_name,b.avatar AS bot_avatar,b.photo AS bot_photo,bk.title AS book_title,u.display_name AS player_name,u.avatar AS player_avatar
  FROM bot_games g LEFT JOIN bot_versions v ON v.id=g.version_id LEFT JOIN bots b ON b.id=g.bot_id LEFT JOIN books bk ON bk.id=g.book_id JOIN users u ON u.id=g.user_id`;
function historyEntry(row, { withPlayer = false } = {}) {
  const opponent = row.book_id
    ? { kind: 'book', id: row.book_id, bookId: row.book_id, name: row.practice?.botName || row.book_title || 'Opening computer', book: row.book_title || '', line: row.practice?.lessonTitle || '', avatar: null, rating: row.practice?.rating ?? null }
    : { kind: 'bot', id: row.bot_id, name: row.bot_name || 'Bot', avatar: row.bot_avatar || (row.bot_photo ? { photo: row.bot_photo } : null) };
  return {
    ...gameState(row), opponent, practice: row.practice || null,
    ...(withPlayer ? { player: { id: row.user_id, name: row.player_name, avatar: row.player_avatar } } : {}),
  };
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
    // side by side: the database is far enough away that a dozen questions in a row are felt
    const [subscription, pending, s, { rows: ownRows }, { rows: sharedRows }] = await Promise.all([
      activeSubscription(db, user.id), pendingSubscription(db, user.id), botSettings(db),
      db.query('SELECT * FROM bots WHERE owner_id=$1 ORDER BY created_at', [user.id]),
      db.query('SELECT b.* FROM bot_access a JOIN bots b ON b.id=a.bot_id WHERE a.user_id=$1 ORDER BY a.created_at DESC', [user.id]),
    ]);
    const known = { subscription, pending };
    const view = async b => { const [seen, access] = await Promise.all([botView(db, b), accessFor(db, user, b, known)]); return { ...seen, access }; };
    const [bots, shared] = await Promise.all([
      Promise.all(ownRows.map(async b => ({ ...(await view(b)), shareToken: b.share_token }))),
      Promise.all(sharedRows.map(view)),
    ]);
    const limit = botLimit({ admin: user.role === 'admin', subscription, limits: s.limits });
    send(res, 200, { bots, shared, subscription, pending, limit, settings: s, minGames: analysisSettings().minGames, games: { fast: s.limits.fastGames, deep: s.limits.deepGames, master: s.limits.masterGames } });
    return true;
  }

  // Checks a username before a bot is built: avatar, ratings and roughly how many games there are.
  if (method === 'GET' && pathname === '/api/bots/lookup') {
    const user = await requireUser(req, res); if (!user) return true;
    const platform = url.searchParams.get('platform');
    const username = String(url.searchParams.get('username') || '').trim();
    if (!['lichess', 'chesscom'].includes(platform) || !USERNAME_RE.test(username)) { send(res, 400, { error: 'Enter a valid username.' }); return true; }
    if (!lookupAllowed(user.id)) { send(res, 429, { error: 'Too many checks. Wait a moment.' }); return true; }
    try { send(res, 200, await lookupPlayer(platform, username)); }
    catch (error) { send(res, error.status || 502, { error: error.message }); }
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
    const tier = BOT_TIERS[data.tier] ? data.tier : 'fast';
    const isAdmin = user.role === 'admin';
    const subscription = await activeSubscription(db, user.id);
    const countBots = async on => (await on.query('SELECT COUNT(*)::int AS count,COUNT(*) FILTER (WHERE is_free_pick)::int AS picks FROM bots WHERE owner_id=$1', [user.id])).rows[0];
    const { count } = await countBots(db);
    if (!isAdmin && count >= botLimit({ subscription, limits: s.limits })) {
      if (!subscription) { send(res, 402, { error: 'More than one bot needs a subscription.', upgrade: 'pro' }); return true; }
      if (!tierAtLeast(subscription, 'premium') && count < s.limits.maxBots) { send(res, 402, { error: 'More bots need a Premium subscription.', upgrade: 'premium' }); return true; }
      send(res, 409, { error: `You have ${count} bots, the most an account can keep. Delete one to make another.` }); return true;
    }
    const needs = BOT_TIERS[tier].needs;
    if (needs && !isAdmin && !tierAtLeast(subscription, needs)) { send(res, 402, { error: lockMessage(needs), upgrade: needs }); return true; }
    let username = String(data.username || '').trim(), pgn = null;
    if (platform === 'pgn') {
      try { ({ pgn, player: username } = validatePgnSource(data)); } catch (error) { send(res, 400, { error: error.message }); return true; }
    } else if (!USERNAME_RE.test(username)) { send(res, 400, { error: 'Enter a valid username.' }); return true; }
    else {
      // Enough games before the bot exists: a player below the minimum never gets a bot, a slot or the free pick.
      try { await checkEnoughGames(platform, username); } catch (error) { send(res, 400, { error: error.message }); return true; }
    }
    // the account's first bot is the one that keeps playing without a subscription
    // a Chess.com player's bot wears their profile photo (the lookup is usually cached from the form)
    const photo = platform === 'chesscom' ? await lookupPlayer('chesscom', username).then(p => p.avatar).catch(() => null) : null;
    // looking the player up takes seconds: counted again with the account held, so a second click is not a second bot
    const client = await db.connect();
    let bot;
    try {
      await client.query('BEGIN');
      await lockUser(client, user.id);
      const now = await countBots(client);
      if (now.count > count) { await client.query('ROLLBACK'); send(res, 409, { error: 'This bot is already being made.' }); return true; }
      ({ rows: [bot] } = await client.query('INSERT INTO bots(owner_id,name,source_platform,source_username,is_free_pick,photo) VALUES($1,$2,$3,$4,$5,$6) RETURNING *', [user.id, name, platform, username, now.picks === 0, photo]));
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; } finally { client.release(); }
    await queueVersion(db, bot.id, 'import', pgn, tier);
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

  if ((m = pathname.match(/^\/api\/bots\/([0-9a-f-]{36})(?:\/(versions|refresh|upload|share|games|leave|avatar|brain|upgrade|fast|restore|free-pick|leaderboard))?$/i))) {
    const user = await requireUser(req, res); if (!user) return true;
    const bot = await loadBot(db, m[1]);
    if (!bot) { send(res, 404, { error: 'Bot not found.' }); return true; }
    const access = await accessFor(db, user, bot);
    if (!access.canView) { send(res, 404, { error: 'Bot not found.' }); return true; }
    const action = m[2] || '';
    const manage = access.isOwner || access.isAdmin;

    if (method === 'GET' && !action) { send(res, 200, { ...(await botView(db, bot, { full: true })), access, shareToken: manage ? bot.share_token : undefined }); return true; }
    // Everyone who plays this bot (its owner and the people it is shared with): wins, and the quickest win.
    if (method === 'GET' && action === 'leaderboard') {
      const { rows } = await db.query(
        `SELECT g.user_id AS "userId",u.display_name AS name,u.avatar,
           COUNT(*)::int AS games,
           COUNT(*) FILTER (WHERE g.result='win')::int AS wins,
           COUNT(*) FILTER (WHERE g.result='draw')::int AS draws,
           MIN(CEIL(cardinality(g.moves)/2.0)) FILTER (WHERE g.result='win')::int AS fastest
         FROM bot_games g JOIN users u ON u.id=g.user_id
         WHERE g.bot_id=$1 AND g.status='finished' AND cardinality(g.moves) > 1
         GROUP BY g.user_id,u.display_name,u.avatar
         ORDER BY COUNT(*) FILTER (WHERE g.result='win') DESC, MIN(cardinality(g.moves)) FILTER (WHERE g.result='win') ASC NULLS LAST, COUNT(*) DESC
         LIMIT 50`,
        [bot.id],
      );
      send(res, 200, { players: rows.map(({ userId, ...row }) => ({ ...row, me: userId === user.id })) });
      return true;
    }

    // What a player's device needs to choose this bot's moves: the model and the player's history.
    if (method === 'GET' && action === 'brain') {
      if (!bot.active_version_id) { send(res, 409, { error: 'This bot is not ready yet.' }); return true; }
      const { rows: [v] } = await db.query("SELECT id,model,profile->'summary'->'ratings' AS ratings FROM bot_versions WHERE id=$1", [bot.active_version_id]);
      const { rows: history } = await db.query('SELECT game_id AS "gameId",ply,pos_key AS "posKey",struct_key AS "structKey",material_key AS "materialKey",move_uci AS uci,cp_loss AS "cpLoss" FROM bot_decisions WHERE version_id=$1', [v.id]);
      send(res, 200, { versionId: v.id, model: v.model, ratings: v.ratings || null, history }, { 'cache-control': 'private, max-age=86400' }); return true;
    }

    if (method === 'PUT' && action === 'avatar') {
      if (!manage) { send(res, 403, { error: 'Only the bot’s creator can change it.' }); return true; }
      const avatar = normalizeAvatar((await body(req)).avatar);
      if (!avatar) { send(res, 400, { error: 'Choose an avatar first.' }); return true; }
      await db.query('UPDATE bots SET avatar=$2::jsonb,updated_at=NOW() WHERE id=$1', [bot.id, JSON.stringify(avatar)]);
      send(res, 200, { avatar }); return true;
    }

    if (method === 'GET' && action === 'versions') {
      const { rows } = await db.query('SELECT id,version,source,tier,status,stage,progress,error,game_count AS "gameCount",created_at AS "createdAt",finished_at AS "finishedAt",validation->\'agreement\' AS agreement,validation->\'engineAgreement\' AS "engineAgreement" FROM bot_versions WHERE bot_id=$1 ORDER BY version DESC', [bot.id]);
      send(res, 200, rows.map(r => ({ ...r, active: r.id === bot.active_version_id }))); return true;
    }

    if (method === 'DELETE' && !action) {
      if (!manage) { send(res, 403, { error: 'Only the bot’s creator can delete it.' }); return true; }
      await db.query('DELETE FROM bots WHERE id=$1', [bot.id]);
      // the free pick moves to the oldest remaining bot, preferring a Fast one
      if (bot.is_free_pick) await db.query(`UPDATE bots SET is_free_pick=true WHERE id=(SELECT b.id FROM bots b LEFT JOIN bot_versions v ON v.id=b.active_version_id
        WHERE b.owner_id=$1 ORDER BY (COALESCE(v.tier,'fast')='fast') DESC,b.created_at LIMIT 1)`, [bot.owner_id]);
      send(res, 200, { deleted: true }); return true;
    }

    if (method === 'POST' && action === 'leave') {
      await db.query('DELETE FROM bot_access WHERE bot_id=$1 AND user_id=$2', [bot.id, user.id]);
      send(res, 200, { left: true }); return true;
    }

    if (method === 'POST' && ['upgrade', 'fast'].includes(action)) {
      if (!manage) { send(res, 403, { error: 'Only the bot’s creator can change it.' }); return true; }
      const latest = await latestVersion(db, bot.id);
      if (latest && BUILDING.includes(latest.status)) { send(res, 409, { error: 'This bot is already being built.' }); return true; }
      let tier = 'fast';
      if (action === 'upgrade') {
        const data = await body(req);
        tier = data.tier === 'master' ? 'master' : 'deep';
        const needs = BOT_TIERS[tier].needs;
        if (!access.isAdmin && !tierAtLeast(access.subscription, needs)) { send(res, 402, { error: lockMessage(needs), upgrade: needs }); return true; }
        if (access.tier === tier && bot.active_version_id) { send(res, 409, { error: 'The bot is already this kind.' }); return true; }
      } else if (access.tier === 'fast' && bot.active_version_id) { send(res, 409, { error: 'The bot is already a Fast bot.' }); return true; }
      if (bot.source_platform === 'pgn') { send(res, 400, { error: 'This bot was built from a file. Upload the file again to rebuild it.' }); return true; }
      await queueVersion(db, bot.id, 'refresh', null, tier);
      send(res, 202, await botView(db, { ...bot, ...(await loadBot(db, bot.id)) })); return true;
    }

    // Brings back the In-depth or Master version kept aside when the bot switched to Fast: no rebuild.
    if (method === 'POST' && action === 'restore') {
      if (!manage) { send(res, 403, { error: 'Only the bot’s creator can change it.' }); return true; }
      const { rows: [kept] } = await db.query("SELECT id,tier FROM bot_versions WHERE bot_id=$1 AND status='archived' AND tier IN ('deep','master') AND profile IS NOT NULL ORDER BY version DESC LIMIT 1", [bot.id]);
      if (!kept) { send(res, 404, { error: 'There is no earlier version to bring back.' }); return true; }
      const needs = BOT_TIERS[kept.tier].needs;
      if (!access.isAdmin && !tierAtLeast(access.subscription, needs)) { send(res, 402, { error: lockMessage(needs), upgrade: needs }); return true; }
      const client = await db.connect();
      try {
        await client.query('BEGIN');
        await client.query("UPDATE bot_versions SET status='archived' WHERE bot_id=$1 AND status='ready'", [bot.id]);
        await client.query("UPDATE bot_versions SET status='ready' WHERE id=$1", [kept.id]);
        await client.query('UPDATE bots SET active_version_id=$2,updated_at=NOW() WHERE id=$1', [bot.id, kept.id]);
        await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
      send(res, 200, await botView(db, await loadBot(db, bot.id))); return true;
    }

    // Without a subscription one bot keeps playing; its owner chooses which (once a day).
    if (method === 'POST' && action === 'free-pick') {
      if (!access.isOwner) { send(res, 403, { error: 'Only the bot’s creator can change it.' }); return true; }
      if (bot.is_free_pick) { send(res, 200, { freePick: true }); return true; }
      const { rows: [recent] } = await db.query("SELECT 1 FROM bots WHERE owner_id=$1 AND free_pick_at > NOW() - INTERVAL '24 hours'", [bot.owner_id]);
      if (recent && !access.isAdmin) { send(res, 429, { error: 'You can change your free bot once a day. Try again tomorrow.' }); return true; }
      const client = await db.connect();
      try {
        await client.query('BEGIN');
        await client.query('UPDATE bots SET is_free_pick=false WHERE owner_id=$1', [bot.owner_id]);
        await client.query('UPDATE bots SET is_free_pick=true,free_pick_at=NOW() WHERE id=$1', [bot.id]);
        await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
      send(res, 200, { freePick: true }); return true;
    }

    if (method === 'POST' && (action === 'refresh' || action === 'upload')) {
      if (!manage) { send(res, 403, { error: 'Only the bot’s creator can update it.' }); return true; }
      if (!access.isAdmin && access.locked) { send(res, 402, { error: lockMessage(access.lockReason), upgrade: access.lockReason === 'extra_bot' ? 'pro' : access.lockReason }); return true; }
      const latest = await latestVersion(db, bot.id);
      if (latest && BUILDING.includes(latest.status)) { send(res, 409, { error: 'This bot is already being built.' }); return true; }
      if (!access.isAdmin && latest && Date.now() - new Date(latest.createdAt).getTime() < REFRESH_COOLDOWN_HOURS * 3600e3) { send(res, 429, { error: 'A bot can be updated once a day. Try again tomorrow.' }); return true; }
      let pgn = null;
      if (action === 'refresh' && bot.source_platform === 'pgn') { send(res, 400, { error: 'This bot was built from a file. Upload a new PGN file instead.' }); return true; }
      if (action === 'upload') {
        try { const v = validatePgnSource(await body(req)); pgn = v.pgn; if (v.player.toLowerCase() !== bot.source_username.toLowerCase()) await db.query('UPDATE bots SET source_username=$2 WHERE id=$1', [bot.id, v.player]); } catch (error) { send(res, 400, { error: error.message }); return true; }
      }
      await queueVersion(db, bot.id, action === 'refresh' ? 'refresh' : 'upload', pgn, access.tier);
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
      const { rows } = await db.query('SELECT g.*,v.tier FROM bot_games g LEFT JOIN bot_versions v ON v.id=g.version_id WHERE g.bot_id=$1 AND g.user_id=$2 ORDER BY g.created_at DESC LIMIT 30', [bot.id, user.id]);
      send(res, 200, rows.map(gameState)); return true;
    }

    if (method === 'POST' && action === 'games') {
      if (!bot.active_version_id) { send(res, 409, { error: 'This bot is not ready yet.' }); return true; }
      const { rows: [current] } = await db.query("SELECT * FROM bot_games WHERE bot_id=$1 AND user_id=$2 AND status='active'", [bot.id, user.id]);
      if (current) { send(res, 200, gameState(current)); return true; }
      if (!access.canPlay) { send(res, 402, { error: lockMessage(access.lockReason), locked: true, lockReason: access.lockReason }); return true; }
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
        ({ rows: [row] } = await client.query('INSERT INTO bot_games(bot_id,version_id,user_id,user_color,time_class,free,white_ms,black_ms,increment_ms,turn_started_at) VALUES($1,$2,$3,$4,$5,$6,$7,$7,$8,$9) RETURNING *',
          [bot.id, bot.active_version_id, user.id, color, timeClass, free, clock?.initial ?? null, clock?.increment ?? 0, clock ? new Date() : null]));
        await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
      // With Black, the bot (White) moves first: the player's browser chooses that move and sends it.
      send(res, 201, gameState(row)); return true;
    }
  }

  // Building a bot on the owner's device: the browser downloads the stored games, reports progress,
  // and sends the finished build. `fetch` (re)starts fetching games for a version that needs them.
  if ((m = pathname.match(/^\/api\/bot-versions\/([0-9a-f-]{36})\/(source|progress|result|fetch|decisions)$/i))) {
    const user = await requireUser(req, res); if (!user) return true;
    const { rows: [version] } = await db.query('SELECT v.id,v.status,v.bot_id,b.owner_id FROM bot_versions v JOIN bots b ON b.id=v.bot_id WHERE v.id=$1', [m[1]]);
    if (!version || (version.owner_id !== user.id && user.role !== 'admin')) { send(res, 404, { error: 'Bot version not found.' }); return true; }
    const action = m[2];
    const building = ['waiting', 'analysing'].includes(version.status);
    if (method === 'POST' && action === 'fetch') {
      if (version.status !== 'queued') { send(res, 409, { error: 'The games are already fetched.' }); return true; }
      startIngest(db, version.id);
      send(res, 202, { status: 'fetching' }); return true;
    }
    if (method === 'GET' && action === 'source') {
      if (!building) { send(res, 409, { error: 'This version is not waiting to be built.' }); return true; }
      const { rows: [v] } = await db.query('SELECT tier FROM bot_versions WHERE id=$1', [version.id]);
      send(res, 200, { versionId: version.id, tier: v.tier, games: await gamesForBuild(db, version.id) }); return true;
    }
    // The analysed positions arrive in parts (a Master bot has tens of thousands); part 0 starts over.
    if (method === 'POST' && action === 'decisions') {
      if (!building) { send(res, 409, { error: 'This version is not being built.' }); return true; }
      const data = await body(req, { max: 12_000_000 });
      const { rows: games } = await db.query('SELECT id FROM bot_source_games WHERE version_id=$1', [version.id]);
      const problem = decisionsProblem(data.decisions, new Set(games.map(g => g.id)), 10_000);
      if (problem) { send(res, 400, { error: problem }); return true; }
      await storeDecisions(db, version.id, data.decisions, { reset: data.part === 0 });
      send(res, 200, { stored: data.decisions.length }); return true;
    }
    if (method === 'POST' && action === 'progress') {
      if (!building) { send(res, 409, { error: 'This version is not being built.' }); return true; }
      const data = await body(req);
      const stage = ['positions', 'engine', 'classifying', 'behaviour', 'model', 'validating', 'saving'].includes(data.stage) ? data.stage : 'engine';
      const progress = Math.max(5, Math.min(99, Math.round(Number(data.progress) || 0)));
      await db.query("UPDATE bot_versions SET status='analysing',stage=$2,progress=$3 WHERE id=$1", [version.id, stage, progress]);
      send(res, 200, { ok: true }); return true;
    }
    if (method === 'POST' && action === 'result') {
      if (!building) { send(res, 409, { error: 'This version is not being built.' }); return true; }
      const result = await body(req, { max: 24_000_000 });
      const { rows: games } = await db.query('SELECT id FROM bot_source_games WHERE version_id=$1', [version.id]);
      const problem = buildProblem(result, new Set(games.map(g => g.id)));
      if (problem) { send(res, 400, { error: problem }); return true; }
      let passed;
      try { passed = await storeBuild(db, version.id, { ...result, gameCount: games.length }); }
      catch (error) { if (error.status) { send(res, error.status, { error: error.message }); return true; } throw error; }
      if (passed) notifyBotReady(db, version.bot_id);
      send(res, 200, { passed }); return true;
    }
    return false;
  }

  // Everything the player has played: against bots and against books' opening computers.
  if (method === 'GET' && pathname === '/api/bot-games') {
    const user = await requireUser(req, res); if (!user) return true;
    const { rows } = await db.query(`${HISTORY_SQL} WHERE g.user_id=$1 ORDER BY g.created_at DESC LIMIT 300`, [user.id]);
    send(res, 200, rows.map(row => historyEntry(row))); return true;
  }

  // Game review: the player's browser analyses a finished game and stores the result here once.
  // Admins may open (and analyse) any game.
  if ((m = pathname.match(/^\/api\/bot-games\/([0-9a-f-]{36})\/analysis$/i)) && (method === 'GET' || method === 'POST')) {
    const user = await requireUser(req, res); if (!user) return true;
    const { rows: [game] } = await db.query('SELECT id,status,moves FROM bot_games WHERE id=$1 AND (user_id=$2 OR $3::boolean)', [m[1], user.id, user.role === 'admin']);
    if (!game) { send(res, 404, { error: 'Game not found.' }); return true; }
    if (method === 'POST') {
      if (game.status !== 'finished') { send(res, 409, { error: 'Finish the game to review it.' }); return true; }
      const { analysis } = await body(req);
      const problem = analysisProblem(analysis, game.moves.length);
      if (problem) { send(res, 400, { error: problem }); return true; }
      await storeAnalysis(db, game.id, analysis);
    }
    const { rows: [review] } = await db.query('SELECT status,analysis FROM bot_game_reviews WHERE game_id=$1', [game.id]);
    send(res, 200, reviewState(review)); return true;
  }

  // Playing: the server keeps the rules and the clocks; the bot's moves are chosen on the player's
  // device (src/botcore/select.js) and sent with /bot. `move` is the player's own move.
  if ((m = pathname.match(/^\/api\/bot-games\/([0-9a-f-]{36})(?:\/(move|bot|resign|undo))?$/i))) {
    const user = await requireUser(req, res); if (!user) return true;
    const action = m[2] || '';
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const { rows: [locked] } = await client.query('SELECT * FROM bot_games WHERE id=$1 AND user_id=$2 FOR UPDATE', [m[1], user.id]);
      if (!locked) { await client.query('ROLLBACK'); send(res, 404, { error: 'Game not found.' }); return true; }
      const row = await flagIfExpired(client, locked);
      if (method === 'GET' && !action) { await client.query('COMMIT'); send(res, 200, gameState(row)); return true; }
      if (row !== locked) { await client.query('COMMIT'); send(res, 409, { error: row.result === 'win' ? 'The bot ran out of time.' : 'Your time ran out.', game: gameState(row) }); return true; }
      if (method !== 'POST' || !action) { await client.query('ROLLBACK'); return false; }
      if (row.status !== 'active') { await client.query('ROLLBACK'); send(res, 409, { error: 'This game is over.' }); return true; }
      if (action === 'undo') {
        // take back the user's last move (and the bot's reply to it, when there is one)
        const userTurn = (row.moves.length % 2 === 0) === (row.user_color === 'w');
        const drop = userTurn ? 2 : 1;
        const keep = row.moves.length - drop;
        if (keep < (row.user_color === 'b' ? 1 : 0)) { await client.query('ROLLBACK'); send(res, 409, { error: 'There is no move to take back.' }); return true; }
        // In a timed game both clocks keep what they have left, and the learner's starts again from now.
        const { rows: [next] } = await client.query('UPDATE bot_games SET moves=$2,reasons=$3::jsonb,turn_started_at=CASE WHEN white_ms IS NULL THEN NULL ELSE clock_timestamp() END,updated_at=NOW() WHERE id=$1 RETURNING *', [row.id, row.moves.slice(0, keep), JSON.stringify(row.reasons.filter(r => r.ply < keep))]);
        await client.query('COMMIT'); send(res, 200, gameState(next)); return true;
      }
      if (action === 'resign') {
        const { rows: [done] } = await client.query("UPDATE bot_games SET status='finished',result='loss',ending='resigned',updated_at=NOW() WHERE id=$1 RETURNING *", [row.id]);
        await client.query('COMMIT'); send(res, 200, gameState(done)); return true;
      }
      const data = await body(req);
      const chess = new Chess();
      for (const uci of row.moves) applyUci(chess, uci);
      const mover = action === 'bot' ? (row.user_color === 'w' ? 'b' : 'w') : row.user_color;
      if (chess.turn() !== mover) { await client.query('ROLLBACK'); send(res, 409, { error: action === 'bot' ? 'It is not the bot’s turn.' : 'Wait for the bot to move.' }); return true; }
      if (Number.isInteger(data.ply) && data.ply !== row.moves.length) { await client.query('ROLLBACK'); send(res, 409, { error: 'The game moved on. Reload to continue.' }); return true; }
      const played = applyUci(chess, String(data.uci || ''));
      if (!played) { await client.query('ROLLBACK'); send(res, 400, { error: 'That move is not legal.' }); return true; }
      const moves = [...row.moves, played.from + played.to + (played.promotion || '')];
      let over = ending(chess, row.user_color);
      const reasons = action === 'bot' ? [...row.reasons, { ply: moves.length - 1, ...cleanReason(data.reason) }] : row.reasons;
      // Timed game: the mover pays for the time since their turn began (the bot's turn includes its
      // thinking pause on the player's device).
      const times = row.white_ms == null ? null : chargeMove({ white: row.white_ms, black: row.black_ms, increment: row.increment_ms }, mover, Date.now() - new Date(row.turn_started_at).getTime());
      if (times?.flagged) { moves.pop(); reasons.length = row.reasons.length; over = { result: mover === row.user_color ? 'loss' : 'win', ending: 'timeout' }; }
      const { rows: [next] } = await client.query('UPDATE bot_games SET moves=$2,reasons=$3::jsonb,status=$4,result=$5,ending=$6,white_ms=COALESCE($7,white_ms),black_ms=COALESCE($8,black_ms),turn_started_at=CASE WHEN white_ms IS NULL THEN NULL ELSE clock_timestamp() END,updated_at=NOW() WHERE id=$1 RETURNING *',
        [row.id, moves, JSON.stringify(reasons), over ? 'finished' : 'active', over?.result || null, over?.ending || null, times?.white ?? null, times?.black ?? null]);
      await client.query('COMMIT');
      send(res, 200, gameState(next)); return true;
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); if (error.status) { send(res, error.status, { error: error.message }); return true; } throw error; } finally { client.release(); }
  }

  if (method === 'POST' && pathname === '/api/bot-subscription/promo') {
    const user = await requireUser(req, res); if (!user) return true;
    const data = await body(req);
    const found = await subscriptionPromo(db, user.id, data.code, null);
    if (found.error) { send(res, found.status, { error: found.error }); return true; }
    const { promo } = found;
    send(res, 200, { code: promo.code, type: promo.type, value: promo.value, appliesTo: promo.appliesTo, subTier: promo.subTier || null, description: describePromo(promo) });
    return true;
  }

  if (method === 'POST' && pathname === '/api/bot-subscription') {
    const user = await requireUser(req, res); if (!user) return true;
    const s = await botSettings(db);
    const data = await body(req);
    const tier = SUB_TIERS.includes(data.tier) ? data.tier : 'pro';
    const list = tier === 'premium' ? s.premiumPlans : s.plans;
    const plan = data.planId ? list.find(p => p.id === data.planId) : list[0];
    if (!plan) { send(res, 400, { error: 'Choose one of the plans.' }); return true; }
    // paying by CliQ: the request gets a short order reference the customer quotes in the WhatsApp chat
    const viaWhatsapp = data.whatsapp === true && Boolean(s.whatsapp);
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await lockUser(client, user.id);
      let promo = null;
      if (data.promoCode) {
        const found = await subscriptionPromo(client, user.id, data.promoCode, tier, true);
        if (found.error) { await client.query('ROLLBACK'); send(res, found.status, { error: found.error }); return true; }
        promo = found.promo;
      }
      const price = applyPromo(plan.price, promo);
      const free = Boolean(promo) && price.total === 0;
      // a code that covers everything starts the plan here, a CliQ request waits. Cards go through /api/card/checkout
      if (!free && !viaWhatsapp) { await client.query('ROLLBACK'); send(res, 409, { error: 'Subscriptions are paid by card.' }); return true; }
      const { rows: [sub] } = await client.query(
        // a free one starts at once, so a CliQ request still waiting does not stand in its way
        `INSERT INTO bot_subscriptions(user_id,amount,currency,days,reference,plan,tier,promo_id,list_price,discount,status,starts_at,ends_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,${free ? "'active',NOW(),NOW()" : "'pending',NULL,NULL"}) RETURNING *`,
        [user.id, price.total, s.currency.code, plan.days, free ? '' : newReference(), plan.id, tier, promo?.id || null, plan.price, price.discount]);
      if (free) await activate(client, sub, null);
      await client.query('COMMIT');
      if (free) { send(res, 201, { activated: true, subscription: await activeSubscription(db, user.id) }); return true; }
      const language = data.language === 'ar' ? 'ar' : 'en';
      const tr = (text, params) => translate(text, language, params);
      const label = `${tr(tier === 'premium' ? 'Premium' : 'Pro')} · ${planLabel(plan.days, tr)}`;
      const pending = { id: sub.id, tier, reference: sub.reference, amount: price.total, discount: price.discount, days: plan.days, plan: plan.id, createdAt: sub.created_at };
      send(res, 201, { pending, whatsappUrl: whatsappLink(s.whatsapp, { ...pending, plan: label, total: price.total, name: user.name, email: user.email }, s.currency, language) });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      if (error.code === '23505') { send(res, 409, { error: 'Your payment is already waiting for confirmation.' }); return true; }
      throw error;
    } finally { client.release(); }
    return true;
  }

  if (method === 'GET' && pathname === '/api/admin/bot-subscriptions') {
    if (!await requireAdmin(req, res)) return true;
    const { rows } = await db.query(`SELECT s.id,s.status,s.tier,s.amount,s.currency,s.days,s.plan,s.reference,s.starts_at AS "startsAt",s.ends_at AS "endsAt",s.created_at AS "createdAt",s.reviewed_at AS "reviewedAt",
      s.discount::float AS discount,s.list_price::float AS "listPrice",p.code AS "promoCode",
      u.display_name AS "userName",u.email AS "userEmail" FROM bot_subscriptions s JOIN users u ON u.id=s.user_id LEFT JOIN promo_codes p ON p.id=s.promo_id ORDER BY (s.status='pending') DESC,s.created_at DESC LIMIT 200`);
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
        await activate(client, sub, admin.id);
      }
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
    send(res, 200, { ok: true }); return true;
  }

  // Admin: every game played against one bot, with who played it.
  if (method === 'GET' && (m = pathname.match(/^\/api\/admin\/bots\/([0-9a-f-]{36})\/games$/i))) {
    if (!await requireAdmin(req, res)) return true;
    const { rows } = await db.query(`${HISTORY_SQL} WHERE g.bot_id=$1 ORDER BY g.created_at DESC LIMIT 500`, [m[1]]);
    send(res, 200, rows.map(row => historyEntry(row, { withPlayer: true }))); return true;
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
