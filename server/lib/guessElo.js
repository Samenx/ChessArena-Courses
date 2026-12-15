/**
 * Guess the Elo games: finding real public Chess.com games at each rating level, keeping today's and
 * tomorrow's daily games ready, and topping up the pool Pro players draw from.
 *
 * A game is found with a short walk: start from a random player (a titled player for the top levels,
 * a player from a random country otherwise), read their newest monthly archive, keep the first game that
 * qualifies, or hop to the opponent whose rating is nearest the level and look again. Requests are
 * sequential and paced. Only the moves, clock, result and ratings are stored, never names or links.
 */
import { createHash } from 'node:crypto';
import { Chess } from 'chess.js';
import { getJson } from '../bots/importers.js';
import { BAND_IDS, MAX_PLIES, MIN_PLIES, addDays, bandForDate, nextHop, outcomeOf, rejectReason } from '../../src/guessElo/core.js';

const API = 'https://api.chess.com/pub';
const COUNTRIES = ['JO', 'EG', 'SA', 'AE', 'TR', 'GB', 'DE', 'FR', 'ES', 'IT', 'NL', 'PL', 'SE', 'CA', 'AU', 'BR', 'AR', 'MX', 'PH', 'ID', 'MA', 'DZ', 'IQ', 'PK', 'NG', 'KE', 'ZA', 'UA', 'GR', 'PT'];
// Strong levels start from titled players (they play often) and walk down a little; the rest start anywhere.
const TITLES = { master: ['GM', 'IM'], expert: ['FM', 'IM', 'CM', 'NM'], advanced: ['CM', 'NM', 'WCM', 'WFM'] };
const MAX_HOPS = 12;
const WALKS = 3; // a walk can end empty: try again before giving up
const PAUSE_MS = 250;

// Injected in tests so no request leaves the machine.
let fetchJson = async url => (await getJson(url, {}, 20000)).json();
let pause = ms => new Promise(resolve => setTimeout(resolve, ms));
export function setEloTransport(fn, wait) {
  fetchJson = fn;
  if (wait) pause = wait;
}

// Player lists change slowly: keep each for a week.
const lists = new Map();
async function playerList(path) {
  const hit = lists.get(path);
  if (hit && Date.now() - hit.at < 7 * 86_400_000) return hit.players;
  const { players = [] } = await fetchJson(`${API}/${path}`);
  lists.set(path, { at: Date.now(), players });
  await pause(PAUSE_MS);
  return players;
}

const pick = (items, rand) => items[Math.floor(rand() * items.length)];
export const hashOf = uuid => createHash('sha256').update(`chesscom:${uuid}`).digest('hex');

/** The SAN moves of a PGN, or null when it cannot be read or its length is outside the limits. */
export function movesOf(pgn) {
  try {
    const chess = new Chess();
    chess.loadPgn(String(pgn), { strict: false });
    const moves = chess.history();
    return moves.length >= MIN_PLIES && moves.length <= MAX_PLIES ? moves : null;
  } catch {
    return null;
  }
}

/** The stored shape of a qualifying archive game, or null. */
export function shapeGame(game, band) {
  if (rejectReason(game, band)) return null;
  const moves = movesOf(game.pgn);
  if (!moves) return null;
  const { result, termination } = outcomeOf(game.white.result, game.black.result);
  const month = game.end_time ? new Date(game.end_time * 1000).toISOString().slice(0, 7) : null;
  return {
    band,
    timeClass: game.time_class,
    timeControl: String(game.time_control || ''),
    moves,
    result,
    termination,
    whiteRating: game.white.rating,
    blackRating: game.black.rating,
    sourceHash: hashOf(game.uuid),
    playedMonth: month,
  };
}

/** The games of a player's newest month that has any (this month, else the one before). */
async function recentGames(username, now) {
  const name = encodeURIComponent(username.toLowerCase());
  for (const back of [0, 1]) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    let games = [];
    try {
      ({ games = [] } = await fetchJson(`${API}/player/${name}/games/${d.getUTCFullYear()}/${month}`));
    } catch (error) {
      if (!/not found/i.test(error.message)) throw error;
    }
    await pause(PAUSE_MS);
    if (games.length) return games;
  }
  return [];
}

/**
 * Walk Chess.com for one game at `band` that is not in `known` (a Set of hashes, or a function).
 * Returns the stored shape, or null when the walk ran out of hops. Throws when Chess.com refuses.
 */
export async function findGame(band, { known = () => false, rand = Math.random, now = new Date() } = {}) {
  const isKnown = typeof known === 'function' ? known : hash => known.has(hash);
  const titles = TITLES[band];
  const list = titles ? `titled/${pick(titles, rand)}` : `country/${pick(COUNTRIES, rand)}/players`;
  const players = await playerList(list);
  if (!players.length) return null;
  const visited = new Set();
  let player = pick(players, rand);
  let starts = 0;
  for (let hop = 0; hop < MAX_HOPS && player; hop++) {
    visited.add(player.toLowerCase());
    const games = await recentGames(player, now);
    // a quiet starting player: try another from the list (a few times)
    if (!games.length) {
      if (hop === 0 && starts++ < 4) { hop = -1; player = pick(players, rand); continue; }
      return null;
    }
    // newest games first, so the pool feels current
    for (const game of [...games].reverse()) {
      const shaped = shapeGame(game, band);
      if (shaped && !(await isKnown(shaped.sourceHash))) return shaped;
    }
    player = nextHop(games, band, visited, rand);
  }
  return null;
}

/** Store a found game; null when another job stored it first. */
export async function saveGame(db, g, dailyDate = null) {
  const { rows } = await db.query(
    `INSERT INTO elo_games(daily_date,band,time_class,time_control,moves,result,termination,white_rating,black_rating,source_hash,played_month)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING RETURNING id`,
    [dailyDate, g.band, g.timeClass, g.timeControl, g.moves, g.result, g.termination, g.whiteRating, g.blackRating, g.sourceHash, g.playedMonth],
  );
  return rows[0]?.id || null;
}

const knownIn = db => async hash => (await db.query('SELECT 1 FROM elo_games WHERE source_hash=$1', [hash])).rowCount > 0;

/**
 * Give `date` its daily game when it has none: a pool game of the date's level that nobody has played,
 * else (with `fetch`) a fresh one from Chess.com. Returns the game id, or null.
 */
export async function ensureDaily(db, date, { fetch = true, anyBand = false, rand } = {}) {
  const have = await db.query('SELECT id FROM elo_games WHERE daily_date=$1', [date]);
  if (have.rows[0]) return have.rows[0].id;
  const band = bandForDate(date);
  const claim = async onlyBand => (await db.query(
    `UPDATE elo_games SET daily_date=$1 WHERE id=(
       SELECT g.id FROM elo_games g WHERE g.daily_date IS NULL AND ($2::text IS NULL OR g.band=$2)
         AND NOT EXISTS (SELECT 1 FROM elo_guesses x WHERE x.game_id=g.id)
       ORDER BY g.created_at DESC LIMIT 1 FOR UPDATE SKIP LOCKED)
     AND NOT EXISTS (SELECT 1 FROM elo_games WHERE daily_date=$1)
     RETURNING id`,
    [date, onlyBand],
  )).rows[0]?.id || null;
  try {
    const claimed = await claim(band);
    if (claimed) return claimed;
    for (let walk = 0; fetch && walk < WALKS; walk++) {
      const found = await findGame(band, { known: knownIn(db), rand });
      if (found) {
        const id = await saveGame(db, found, date);
        if (id) return id;
      }
    }
    // Chess.com could not help: any level beats an empty day
    if (anyBand) return await claim(null);
  } catch (error) {
    // another request gave the date its game at the same moment
    if (error.code === '23505') return (await db.query('SELECT id FROM elo_games WHERE daily_date=$1', [date])).rows[0]?.id || null;
    throw error;
  }
  return null;
}

/**
 * How many unplayed pool games each level should keep: 15, or more when one Pro player has gone
 * through most of a level (so they never run out), at most 300.
 */
export async function poolTargets(db) {
  const { rows } = await db.query(
    `SELECT g.band,
       COUNT(*)::int AS total,
       COALESCE((SELECT MAX(c) FROM (SELECT COUNT(*) AS c FROM elo_guesses x JOIN elo_games y ON y.id=x.game_id
          WHERE y.band=g.band AND x.user_id IS NOT NULL AND NOT x.daily GROUP BY x.user_id) per), 0)::int AS heaviest
     FROM elo_games g WHERE g.daily_date IS NULL OR g.daily_date < CURRENT_DATE - 1 GROUP BY g.band`,
  );
  const byBand = Object.fromEntries(rows.map(r => [r.band, r]));
  return BAND_IDS.map(band => {
    const row = byBand[band] || { total: 0, heaviest: 0 };
    return { band, total: row.total, want: Math.min(300, Math.max(15, row.heaviest + 15)) };
  });
}

let running = null;
/**
 * The background job (server/lib/upkeep.js, every hour or two): daily games for yesterday through two days ahead (time zones
 * reach a day either way), then at most `fetches` new pool games for the emptiest levels.
 */
export function eloUpkeep(db, { fetches = 8, today = new Date().toISOString().slice(0, 10) } = {}) {
  if (running) return running;
  // GUESS_ELO_FETCH=off: use only stored games (tests, or a server that must not call Chess.com)
  const online = process.env.GUESS_ELO_FETCH !== 'off';
  running = (async () => {
    const made = { daily: 0, pool: 0, failed: 0 };
    for (const n of [0, 1, -1, 2]) {
      try {
        if (await ensureDaily(db, addDays(today, n), { fetch: online })) made.daily++;
      } catch (error) {
        made.failed++;
        console.error('Guess the Elo daily game:', error.message);
      }
    }
    const targets = !online ? [] : (await poolTargets(db)).filter(t => t.total < t.want).sort((a, b) => a.total / a.want - b.total / b.want);
    for (let i = 0; i < fetches && targets.length; i++) {
      const t = targets[i % targets.length];
      try {
        let found = null;
        for (let walk = 0; !found && walk < WALKS; walk++) found = await findGame(t.band, { known: knownIn(db) });
        if (found && (await saveGame(db, found))) { made.pool++; t.total++; }
      } catch (error) {
        made.failed++;
        console.error('Guess the Elo pool:', error.message);
        if (/limiting/i.test(error.message)) break; // Chess.com asked us to slow down
      }
    }
    return made;
  })().finally(() => { running = null; });
  return running;
}
