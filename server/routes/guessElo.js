/**
 * Guess the Elo: the daily game (free for everyone, visitors included), guessing, and more games for Pro.
 * Ratings never leave the server before the player has guessed. Returns NOT_HANDLED for other routes.
 */
import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { currentUser, requireUser } from '../lib/auth.js';
import { timeZoneOf } from '../lib/activity.js';
import { activeSubscription } from '../bots/routes.js';
import { tierAtLeast } from '../../src/bots/plans.js';
import { streakStats } from '../../src/progress/streak.js';
import { BAND_IDS, addDays, cleanGuess, dailyNumber, scoreGuess } from '../../src/guessElo/core.js';
import { ensureDaily, eloUpkeep } from '../lib/guessElo.js';

/** Extra games one Pro player may take a day (it also keeps the load on Chess.com polite). */
export const EXTRA_PER_DAY = 60;

const localDate = zone => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const cleanClient = value => (typeof value === 'string' && value.length >= 8 && value.length <= 100 ? value : '');
const GAME_COLUMNS = "g.id,to_char(g.daily_date,'YYYY-MM-DD') AS daily_date,g.band,g.time_class,g.time_control,g.moves,g.result,g.termination,g.white_rating,g.black_rating";

// Fill in games in the background; a request never waits for Chess.com.
const kickUpkeep = () => { eloUpkeep(pool).catch(error => console.error('Guess the Elo upkeep failed:', error.message)); };

/** What the player sees before guessing: no ratings. */
const publicGame = g => ({
  id: g.id,
  daily: Boolean(g.daily_date),
  date: g.daily_date || null,
  number: g.daily_date ? dailyNumber(g.daily_date) : null,
  timeClass: g.time_class,
  timeControl: g.time_control,
  moves: g.moves,
  result: g.result,
  termination: g.termination,
});

async function crowdOf(gameId) {
  const { rows: [c] } = await pool.query(
    'SELECT COUNT(*)::int AS players, ROUND(AVG(white_guess))::int AS white, ROUND(AVG(black_guess))::int AS black FROM elo_guesses WHERE game_id=$1 AND white_guess IS NOT NULL',
    [gameId],
  );
  return c;
}

/** The answer once a guess is in. */
async function revealOf(g, row) {
  const truth = { white: g.white_rating, black: g.black_rating };
  const guess = { white: row.white_guess, black: row.black_guess };
  return { guess, truth, band: g.band, ...scoreGuess(guess, truth), crowd: await crowdOf(g.id) };
}

async function accessOf(user) {
  if (!user) return { signedIn: false, pro: false, extraLeft: 0 };
  const pro = user.role === 'admin' || tierAtLeast(await activeSubscription(pool, user.id), 'pro');
  const { rows: [r] } = await pool.query('SELECT COUNT(*)::int AS n FROM elo_guesses WHERE user_id=$1 AND NOT daily AND created_at > NOW() - INTERVAL \'24 hours\'', [user.id]);
  return { signedIn: true, pro, extraLeft: pro ? Math.max(0, EXTRA_PER_DAY - r.n) : 0 };
}

async function statsOf(user, today) {
  if (!user) return null;
  const { rows: [s] } = await pool.query(
    'SELECT COUNT(*)::int AS played, COALESCE(ROUND(AVG(score)),0)::int AS average, COALESCE(MAX(score),0)::int AS best FROM elo_guesses WHERE user_id=$1 AND score IS NOT NULL',
    [user.id],
  );
  const { rows: days } = await pool.query(
    "SELECT to_char(g.daily_date,'YYYY-MM-DD') AS day FROM elo_guesses x JOIN elo_games g ON g.id=x.game_id WHERE x.user_id=$1 AND x.daily AND x.score IS NOT NULL AND g.daily_date > $2::date - 400",
    [user.id, today],
  );
  return { ...s, streak: streakStats(days.map(d => d.day), today).current };
}

/** A visitor who played today and then signed in: the guess becomes theirs. */
async function adoptVisitorGuesses(user, clientId) {
  if (!user || !clientId) return;
  await pool.query(
    `UPDATE elo_guesses v SET user_id=$1 WHERE v.user_id IS NULL AND v.client_id=$2
       AND NOT EXISTS (SELECT 1 FROM elo_guesses u WHERE u.user_id=$1 AND u.game_id=v.game_id)`,
    [user.id, clientId],
  );
}

async function guessRow(gameId, user, clientId) {
  if (user) return (await pool.query('SELECT * FROM elo_guesses WHERE game_id=$1 AND user_id=$2', [gameId, user.id])).rows[0] || null;
  if (!clientId) return null;
  return (await pool.query('SELECT * FROM elo_guesses WHERE game_id=$1 AND user_id IS NULL AND client_id=$2', [gameId, clientId])).rows[0] || null;
}

async function dailyGame(date) {
  let { rows: [g] } = await pool.query(`SELECT ${GAME_COLUMNS} FROM elo_games g WHERE g.daily_date=$1`, [date]);
  if (!g) {
    // the job has not run yet (a new server, or Chess.com was down): take any unplayed pool game now
    const id = await ensureDaily(pool, date, { fetch: false, anyBand: true }).catch(() => null);
    if (id) ({ rows: [g] } = await pool.query(`SELECT ${GAME_COLUMNS} FROM elo_games g WHERE g.id=$1`, [id]));
  }
  return g || null;
}

export async function handleGuessEloRoute(req, res, url) {
  const { pathname } = url;
  if (!pathname.startsWith('/api/guess-elo/')) return NOT_HANDLED;
  const today = localDate(timeZoneOf(req));

  if (req.method === 'GET' && pathname === '/api/guess-elo/daily') {
    const user = await currentUser(req);
    const clientId = cleanClient(url.searchParams.get('clientId'));
    await adoptVisitorGuesses(user, clientId);
    const g = await dailyGame(today);
    const access = await accessOf(user);
    const stats = await statsOf(user, today);
    if (!g) {
      kickUpkeep();
      return send(res, 200, { date: today, number: dailyNumber(today), game: null, preparing: true, access, stats });
    }
    const row = await guessRow(g.id, user, clientId);
    const played = row?.white_guess != null ? await revealOf(g, row) : null;
    return send(res, 200, { date: today, number: dailyNumber(today), game: publicGame(g), played, access, stats });
  }

  // More games: Pro (and admins). An unanswered game is handed back until it is guessed.
  if (req.method === 'POST' && pathname === '/api/guess-elo/next') {
    const user = await requireUser(req, res); if (!user) return;
    const access = await accessOf(user);
    if (!access.pro) return send(res, 402, { error: 'More games come with Pro.', upgrade: 'pro', access });
    const pending = (await pool.query(
      `SELECT ${GAME_COLUMNS}
       FROM elo_guesses x JOIN elo_games g ON g.id=x.game_id WHERE x.user_id=$1 AND NOT x.daily AND x.white_guess IS NULL ORDER BY x.created_at DESC LIMIT 1`,
      [user.id],
    )).rows[0];
    if (pending) return send(res, 200, { game: publicGame({ ...pending, daily_date: null }), access });
    if (access.extraLeft <= 0) return send(res, 429, { error: `That is ${EXTRA_PER_DAY} games in a day. More open in a few hours.`, access });
    // a random level each time, so the next game could be anyone from a beginner to a grandmaster
    const bands = [...BAND_IDS].sort(() => Math.random() - 0.5);
    let game = null;
    for (const band of bands) {
      const { rows: [g] } = await pool.query(
        `SELECT ${GAME_COLUMNS} FROM elo_games g WHERE g.band=$2 AND (g.daily_date IS NULL OR g.daily_date < $3::date - 1)
           AND NOT EXISTS (SELECT 1 FROM elo_guesses x WHERE x.game_id=g.id AND x.user_id=$1)
         ORDER BY random() LIMIT 1`,
        [user.id, band, today],
      );
      if (!g) continue;
      const claimed = await pool.query('INSERT INTO elo_guesses(game_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [g.id, user.id]);
      if (claimed.rowCount) { game = g; break; }
    }
    kickUpkeep();
    if (!game) return send(res, 503, { error: 'New games are on their way. Try again in a few minutes.', access });
    return send(res, 200, { game: publicGame({ ...game, daily_date: null }), access: { ...access, extraLeft: access.extraLeft - 1 } });
  }

  const guessMatch = /^\/api\/guess-elo\/([0-9a-f-]{36})\/guess$/i.exec(pathname);
  if (req.method === 'POST' && guessMatch) {
    const data = await body(req, { max: 2_000 });
    const white = cleanGuess(data.white), black = cleanGuess(data.black);
    if (white == null || black == null) return send(res, 400, { error: 'Choose a rating between 100 and 3400 for each player.' });
    const { rows: [g] } = await pool.query(`SELECT ${GAME_COLUMNS} FROM elo_games g WHERE g.id=$1`, [guessMatch[1]]);
    if (!g) return send(res, 404, { error: 'That game was not found.' });
    const user = await currentUser(req);
    const clientId = cleanClient(data.clientId);
    // today's game, or yesterday's when the clock passed midnight while watching
    const isDaily = g.daily_date === today || g.daily_date === addDays(today, -1);
    let row = await guessRow(g.id, user, clientId);
    if (row?.white_guess != null) return send(res, 200, { ...(await revealOf(g, row)), already: true, access: await accessOf(user), stats: await statsOf(user, today) });
    if (!isDaily) {
      if (!user) return send(res, 401, { error: 'Sign in required.' });
      if (!row) return send(res, 402, { error: 'More games come with Pro.', upgrade: 'pro' });
      if (!(await accessOf(user)).pro) return send(res, 402, { error: 'More games come with Pro.', upgrade: 'pro' });
    }
    if (!user && !clientId) return send(res, 400, { error: 'This browser could not be recognised. Reload the page and try again.' });
    const { score } = scoreGuess({ white, black }, { white: g.white_rating, black: g.black_rating });
    if (user) {
      await pool.query(
        `INSERT INTO elo_guesses(game_id,user_id,client_id,daily,white_guess,black_guess,score,guessed_at) VALUES($1,$2,$3,$4,$5,$6,$7,NOW())
         ON CONFLICT (game_id,user_id) WHERE user_id IS NOT NULL DO UPDATE SET white_guess=EXCLUDED.white_guess,black_guess=EXCLUDED.black_guess,score=EXCLUDED.score,guessed_at=NOW()
         WHERE elo_guesses.white_guess IS NULL`,
        [g.id, user.id, clientId || null, isDaily, white, black, score],
      );
    } else {
      await pool.query(
        `INSERT INTO elo_guesses(game_id,client_id,daily,white_guess,black_guess,score,guessed_at) VALUES($1,$2,TRUE,$3,$4,$5,NOW())
         ON CONFLICT (game_id,client_id) WHERE user_id IS NULL DO NOTHING`,
        [g.id, clientId, white, black, score],
      );
    }
    row = await guessRow(g.id, user, clientId);
    return send(res, 200, { ...(await revealOf(g, row)), access: await accessOf(user), stats: await statsOf(user, today) });
  }

  return NOT_HANDLED;
}
