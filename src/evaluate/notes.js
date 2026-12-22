/**
 * The player's notes on positions. They live only in this browser (IndexedDB) and never go to the
 * server: no function here makes a request. To move them to another device, export a file and
 * import it there.
 */
const DB_NAME = 'chessarena-notes';
const STORE = 'evaluate';
export const NOTE_FIELDS = Object.freeze(['strengths', 'weaknesses', 'plan', 'text']);
const MAX_FIELD = 4000;
const MAX_NOTES = 5000;
export const NOTES_KIND = 'chess-arena-notes';

export const emptyNote = (id, fen = '') => ({ id, fen, strengths: '', weaknesses: '', plan: '', text: '', updatedAt: 0 });
export const hasText = note => Boolean(note) && NOTE_FIELDS.some(k => String(note[k] || '').trim());

/** One note, cleaned: only known fields, strings of a sane length. Null when it is not a note. */
export function cleanNote(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id || raw.id.length > 100) return null;
  const note = emptyNote(raw.id, typeof raw.fen === 'string' ? raw.fen.slice(0, 120) : '');
  for (const k of NOTE_FIELDS) note[k] = typeof raw[k] === 'string' ? raw[k].slice(0, MAX_FIELD) : '';
  note.updatedAt = Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : 0;
  return hasText(note) ? note : null;
}

/** The file a player downloads. */
export function exportNotes(notes) {
  return JSON.stringify({ kind: NOTES_KIND, version: 1, exportedAt: new Date().toISOString(), notes: notes.map(cleanNote).filter(Boolean) }, null, 1);
}

/** The notes in an exported file; throws a plain message when the file is not one. */
export function parseNotes(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('This file is not a notes file.'); }
  if (!data || data.kind !== NOTES_KIND || !Array.isArray(data.notes)) throw new Error('This file is not a notes file.');
  return data.notes.slice(0, MAX_NOTES).map(cleanNote).filter(Boolean);
}

/** Merges imported notes into the ones there: per position, the newer note wins. Returns the notes to write. */
export function mergeNotes(existing, incoming) {
  const have = new Map(existing.map(n => [n.id, n]));
  return incoming.filter(n => !have.has(n.id) || (have.get(n.id).updatedAt || 0) < (n.updatedAt || 0));
}

// ---------------------------------------------------------------- the browser store

let opening = null;
function db() {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('This browser cannot keep notes.'));
  opening ||= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE, { keyPath: 'id' }); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { opening = null; reject(request.error || new Error('This browser cannot keep notes.')); };
  });
  return opening;
}

async function run(mode, fn) {
  const base = await db();
  return new Promise((resolve, reject) => {
    const tx = base.transaction(STORE, mode);
    const result = fn(tx.objectStore(STORE));
    // a request's answer (undefined when nothing was found), never the request itself
    tx.oncomplete = () => resolve(typeof IDBRequest !== 'undefined' && result instanceof IDBRequest ? result.result : result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('The note could not be saved.'));
  });
}

export async function getNote(id) {
  const found = await run('readonly', store => store.get(id));
  return found || null;
}

/** Saves a note; an empty one is deleted instead. */
export async function saveNote(note) {
  if (!note?.id) throw new Error('The note could not be saved.');
  const clean = cleanNote({ ...note, updatedAt: Date.now() });
  if (!clean) { await run('readwrite', store => store.delete(note.id)); return null; }
  await run('readwrite', store => store.put(clean));
  return clean;
}

export const deleteNote = id => run('readwrite', store => store.delete(id));

/** Every note, newest first. */
export async function listNotes() {
  const all = await run('readonly', store => store.getAll());
  return (all || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

/** Adds the notes of an exported file; returns how many were added or updated. */
export async function importNotes(text) {
  const incoming = parseNotes(text);
  const changed = mergeNotes(await listNotes(), incoming);
  if (changed.length) await run('readwrite', store => { for (const n of changed) store.put(n); });
  return changed.length;
}

/** Asks the browser to keep this site's storage, so notes are not cleared when space runs low. */
export function keepNotes() {
  try { navigator.storage?.persist?.().catch(() => {}); } catch { /* optional */ }
}
