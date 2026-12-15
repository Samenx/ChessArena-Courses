/*
 * A learner's road on this device: { results, runs, pending }. It opens at once and works offline;
 * for a signed-in learner it is also saved to the account. `pending` holds what the account has not heard yet.
 */
import { api, enc } from '../app/api.js';
import { MODES, mergeRecord } from './core.js';

const keyFor = (userId, bookId) => `chessarena-road:${userId || 'guest'}:${bookId}`;
const empty = () => ({ results: {}, runs: {}, pending: {} });

export function readRoad(userId, bookId) {
  try {
    const value = JSON.parse(localStorage.getItem(keyFor(userId, bookId)) || 'null');
    return value && typeof value === 'object' ? { ...empty(), ...value } : empty();
  } catch { return empty(); }
}

export function writeRoad(userId, bookId, road) {
  try { localStorage.setItem(keyFor(userId, bookId), JSON.stringify(road)); } catch { /* private mode: kept on the page only */ }
}

/** What someone solved before signing in joins their account's road, once. */
export function adoptGuestRoad(userId, bookId) {
  const mine = readRoad(userId, bookId);
  const guest = readRoad(null, bookId);
  const keys = Object.keys(guest.results);
  if (!userId || (!keys.length && !Object.keys(guest.runs).length)) return mine;
  const road = { results: { ...mine.results }, runs: { ...mine.runs }, pending: { ...mine.pending }, sendRuns: guest.runs };
  for (const key of keys) { road.results[key] = mergeRecord(mine.results[key], guest.results[key]); road.pending[key] = 1; }
  for (const mode of MODES) if ((guest.runs[mode]?.best ?? -1) > (road.runs[mode]?.best ?? -1)) road.runs[mode] = guest.runs[mode];
  writeRoad(userId, bookId, road);
  try { localStorage.removeItem(keyFor(null, bookId)); } catch { /* private mode */ }
  return road;
}

/** Sends what is waiting and returns the account's road. `run`: { mode, score, timeline }. */
export function sendRoad(bookId, road, run = null) {
  const results = Object.fromEntries(Object.keys(road.pending).filter(key => road.results[key]).map(key => [key, road.results[key]]));
  if (!Object.keys(results).length && !run) return api(`/api/books/${enc(bookId)}/road`);
  return api(`/api/books/${enc(bookId)}/road`, { method: 'POST', body: { results, ...(run ? { run } : {}) } });
}
