/*
 * Retrieve a player's latest standard games from Lichess or Chess.com and normalize them.
 * Requests are sequential (both platforms ask for that) and time out instead of hanging a job.
 */
import { normalizeGame, splitPgn } from '../../src/botcore/pgn.js';

export const USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{1,29}$/;

function userAgent() {
  const contact = process.env.CHESSCOM_CONTACT ? ` (${process.env.CHESSCOM_CONTACT})` : '';
  return `ChessArena-Bots/1.0${contact}`;
}

async function getJson(url, headers = {}) {
  const response = await fetch(url, { headers: { 'user-agent': userAgent(), ...headers }, signal: AbortSignal.timeout(45000) });
  if (response.status === 404) throw new Error('That account was not found.');
  if (response.status === 429) throw new Error('The chess site is limiting requests right now. Try again in a few minutes.');
  if (!response.ok) throw new Error(`The chess site answered with an error (${response.status}).`);
  return response;
}

function collect(raw, username, limit) {
  const games = [], skipped = {};
  for (const item of raw) {
    const game = normalizeGame(item.pgn, username, item);
    if (game.skip) { skipped[game.skip] = (skipped[game.skip] || 0) + 1; continue; }
    if (games.some(g => g.externalId === game.externalId)) { skipped.duplicate = (skipped.duplicate || 0) + 1; continue; }
    games.push(game);
    if (games.length >= limit) break;
  }
  return { games, skipped };
}

export async function fetchLichess(username, limit = 200) {
  if (!USERNAME_RE.test(username)) throw new Error('Enter a valid username.');
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(username)}?max=${limit}&clocks=true&opening=true&pgnInJson=true&perfType=bullet,blitz,rapid,classical,correspondence`;
  const response = await getJson(url, { accept: 'application/x-ndjson' });
  const text = await response.text();
  const raw = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const g = JSON.parse(line);
      if (g.variant && g.variant !== 'standard') continue;
      if (g.pgn) raw.push({ pgn: g.pgn, platform: 'lichess', externalId: `lichess:${g.id}`, timeClassHint: g.speed });
    } catch { /* ignore a broken line */ }
  }
  return collect(raw, username, limit);
}

export async function fetchChessCom(username, limit = 200) {
  if (!USERNAME_RE.test(username)) throw new Error('Enter a valid username.');
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(username.toLowerCase())}`;
  const { archives = [] } = await (await getJson(`${base}/games/archives`)).json();
  const raw = [];
  // newest month first; stop as soon as enough standard games are collected
  for (const archive of [...archives].reverse()) {
    if (!/^https:\/\/api\.chess\.com\/pub\/player\/[^/]+\/games\/\d{4}\/\d{2}$/.test(archive)) continue;
    const { games = [] } = await (await getJson(archive)).json();
    for (const g of [...games].reverse()) {
      if (g.rules !== 'chess' || !g.pgn) continue;
      raw.push({ pgn: g.pgn, platform: 'chesscom', externalId: `chesscom:${g.uuid || g.url}`, timeClassHint: g.time_class });
    }
    if (raw.length >= limit * 1.2) break;
  }
  return collect(raw, username, limit);
}

/** Games from an uploaded PGN file, newest first. */
export function gamesFromPgn(text, username, limit = 200) {
  const raw = splitPgn(text).map(pgn => ({ pgn, platform: 'pgn' }));
  const { games, skipped } = collect(raw, username, Number.MAX_SAFE_INTEGER);
  games.sort((a, b) => String(b.playedAt || '').localeCompare(String(a.playedAt || '')));
  return { games: games.slice(0, limit), skipped };
}

export async function fetchGames(platform, username, { limit = 200, pgn } = {}) {
  if (platform === 'lichess') return fetchLichess(username, limit);
  if (platform === 'chesscom') return fetchChessCom(username, limit);
  if (platform === 'pgn') return gamesFromPgn(pgn, username, limit);
  throw new Error('Unknown game source.');
}
