/**
 * Engine results of a build in progress, kept in the browser (IndexedDB) so a long build (a Master bot
 * can take a while on a phone) resumes where it stopped after a reload, a closed tab or a sleeping
 * phone. Shaped as the `store` src/botcore/candidates.js expects: get(key) / set(key, value).
 * Everything is loaded into memory at the start and written back in small batches.
 */
const DB_NAME = 'chessarena-builds';
const STORE = 'analysis';

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('no IndexedDB')); return; }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const range = versionId => IDBKeyRange.bound(`${versionId}|`, `${versionId}|￿`);

/** The saved results of `versionId`. Never fails: without IndexedDB it simply keeps nothing. */
export async function openBuildStore(versionId) {
  const memory = new Map();
  let db = null;
  try {
    db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).openCursor(range(versionId));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) { resolve(); return; }
        memory.set(String(cursor.key).slice(versionId.length + 1), cursor.value);
        cursor.continue();
      };
      request.onerror = () => reject(request.error);
    });
  } catch { db = null; }

  const resumed = memory.size;
  let pending = new Map();
  let timer = null;
  const flush = () => {
    clearTimeout(timer); timer = null;
    if (!db || !pending.size) return Promise.resolve();
    const batch = pending; pending = new Map();
    return new Promise(resolve => {
      try {
        const tx = db.transaction(STORE, 'readwrite');
        const os = tx.objectStore(STORE);
        for (const [key, value] of batch) os.put(value, `${versionId}|${key}`);
        tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
      } catch { resolve(); }
    });
  };
  return {
    resumed,
    get: key => memory.get(key),
    set: (key, value) => {
      memory.set(key, value);
      pending.set(key, value);
      if (pending.size >= 200) flush(); else timer ||= setTimeout(flush, 3000);
    },
    flush,
    /** Forgets this build's saved results (once it is stored on the server). */
    async clear() {
      await flush();
      if (!db) return;
      await new Promise(resolve => {
        try { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete(range(versionId)); tx.oncomplete = tx.onerror = () => resolve(); } catch { resolve(); }
      });
    },
  };
}

/** Forgets a build's saved results without loading them (once the bot is stored on the server). */
export async function clearBuildStore(versionId) {
  try {
    const db = await openDb();
    await new Promise(resolve => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(range(versionId));
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    });
  } catch { /* nothing saved */ }
}
