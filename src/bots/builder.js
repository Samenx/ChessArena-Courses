/**
 * Building a bot on this device. The server fetched the player's games; this downloads them, runs the
 * whole analysis (src/botcore/build.js) on the browser's Stockfish pool, reports progress so the bot
 * page shows it everywhere, and uploads the finished bot. Nothing heavy runs on the server.
 *
 * One controller per page, outside React, so moving between tabs of the site does not stop a build.
 * A lock in localStorage keeps two tabs from building the same version twice. One build runs at a time
 * on a device (they all share its cores): starting another one queues it behind.
 * Engine results are saved in the browser as they come, so an interrupted build resumes (buildStore.js).
 */
import { api, enc } from '../app/api.js';
import { engineCount } from '../engine/pool.js';
import { loadOpeningBook } from './openingBook.js';
import { clearBuildStore } from './buildStore.js';
import { t } from '../i18n.js';

const LOCK_FRESH_MS = 15_000;
const lockKey = id => `chessarena-bot-build:${id}`;
const tabId = Math.random().toString(36).slice(2);

let current = null; // { versionId, stage, progress, error, done, startedAt, resumed }
let queue = []; // version ids waiting for the build running now
const PART = 4000; // analysed positions sent per request
const listeners = new Set();
const emit = () => { for (const fn of listeners) fn(current); };
/** Version ids waiting their turn to build on this device. */
export const queuedBuilds = () => [...queue];

/** Subscribe to the build running on this page. Returns an unsubscribe function. */
export function onBuild(fn) {
  listeners.add(fn);
  fn(current);
  return () => listeners.delete(fn);
}
export const buildState = () => current;

function lockHolder(versionId) {
  try {
    const lock = JSON.parse(localStorage.getItem(lockKey(versionId)) || 'null');
    return lock && Date.now() - lock.at < LOCK_FRESH_MS ? lock.tab : null;
  } catch { return null; }
}
const writeLock = versionId => { try { localStorage.setItem(lockKey(versionId), JSON.stringify({ tab: tabId, at: Date.now() })); } catch { /* private mode */ } };
const dropLock = versionId => { try { if (lockHolder(versionId) === tabId) localStorage.removeItem(lockKey(versionId)); } catch { /* private mode */ } };

/** True when another tab of this browser is building this version right now. */
export const buildingElsewhere = versionId => { const holder = lockHolder(versionId); return Boolean(holder && holder !== tabId); };

/** Keeps the screen on while building (phones would otherwise sleep and pause the work). */
async function keepAwake() {
  try { return await navigator.wakeLock?.request('screen'); } catch { return null; }
}

const warnOnLeave = event => { event.preventDefault(); event.returnValue = ''; };

/*
 * A build that is running writes an "attempt" note; it is removed whenever the build ends normally
 * (finished, failed, stopped). A note still there on the next visit, with no tab building, means the
 * tab was closed mid-build or crashed: the page then asks before starting again instead of starting
 * on its own (which could crash it again), and the next attempt uses half the engines.
 */
const attemptKey = id => `chessarena-bot-build-attempt:${id}`;
const readAttempt = id => { try { return JSON.parse(localStorage.getItem(attemptKey(id)) || 'null'); } catch { return null; } };
const writeAttempt = (id, value) => { try { localStorage.setItem(attemptKey(id), JSON.stringify(value)); } catch { /* private mode */ } };
const clearAttempt = id => { try { localStorage.removeItem(attemptKey(id)); } catch { /* private mode */ } };

/** True when the last build of this version on this device stopped without finishing (and none runs now). */
export const interruptedBuild = versionId => Boolean(readAttempt(versionId)) && !lockHolder(versionId) && current?.versionId !== versionId;

/** Runs the analysis in a dedicated worker (src/bots/buildWorker.js); resolves with the build result. */
function runInWorker({ versionId, games, tier, book, engines, signal, onProgress, onResumed }) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./buildWorker.js', import.meta.url), { type: 'module' });
    const finish = () => { signal?.removeEventListener('abort', stop); worker.terminate(); };
    const stop = () => worker.postMessage({ type: 'stop' });
    signal?.addEventListener('abort', stop);
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') onProgress(data.stage, data.progress);
      else if (data.type === 'resumed') onResumed(data.count);
      else if (data.type === 'done') { finish(); resolve(data.result); }
      else if (data.type === 'error') { finish(); reject(new Error(data.message)); }
    };
    worker.onerror = event => { finish(); reject(new Error(event.message || t('The build stopped: this device may be short of memory. Try again, or build on a computer.'))); };
    worker.postMessage({ type: 'start', versionId, games, tier, book: [...book], engines });
  });
}

/**
 * Builds `versionId` on this device. Resolves with { passed } when stored, or rejects with the error.
 * Calling it again for the version already running returns the same promise.
 */
export function buildOnThisDevice(versionId, { gentle = false } = {}) {
  if (current?.versionId === versionId && current.promise && !current.done && !current.error) return current.promise;
  if (buildingElsewhere(versionId)) return Promise.reject(new Error(t('This bot is being built in another tab of this browser.')));
  // another bot is building here: wait for it, then start
  if (current?.promise && !current.done && !current.error) {
    if (!queue.includes(versionId)) queue.push(versionId);
    emit();
    return current.promise.catch(() => {}).then(() => { queue = queue.filter(id => id !== versionId); return buildOnThisDevice(versionId); });
  }
  const controller = new AbortController();
  current = { versionId, stage: 'positions', progress: 5, error: null, done: false, startedAt: Date.now(), controller, samples: [] };
  emit();
  const promise = (async () => {
    writeLock(versionId);
    const lockTimer = setInterval(() => writeLock(versionId), 5000);
    const wake = await keepAwake();
    window.addEventListener('beforeunload', warnOnLeave);
    let lastReport = 0;
    // after an interrupted attempt, go easier on the device: half the engines
    const previous = readAttempt(versionId);
    const engines = gentle || previous ? Math.max(1, Math.floor(engineCount() / 2)) : engineCount();
    writeAttempt(versionId, { at: Date.now(), tries: (previous?.tries || 0) + 1 });
    let ended = false;
    try {
      const [{ games, tier }, book] = await Promise.all([api(`/api/bot-versions/${enc(versionId)}/source`), loadOpeningBook()]);
      current = { ...current, engines };
      emit();
      const result = await runInWorker({
        versionId,
        games,
        tier,
        book,
        engines,
        signal: controller.signal,
        onResumed: count => { current = { ...current, resumed: count }; emit(); },
        onProgress: (stage, progress) => {
          const pct = Math.round(progress);
          const samples = current.samples.at(-1)?.progress === pct ? current.samples : [...current.samples.slice(-30), { at: Date.now(), progress: pct }];
          current = { ...current, stage, progress: pct, samples };
          emit();
          // Tell the server now and then, so the bot page shows the progress on other devices too.
          if (Date.now() - lastReport > 4000 || stage !== 'engine') {
            lastReport = Date.now();
            api(`/api/bot-versions/${enc(versionId)}/progress`, { method: 'POST', body: { stage, progress } }).catch(() => {});
          }
        },
      });
      current = { ...current, stage: 'saving', progress: 98 };
      emit();
      // the positions go first, in parts (a Master bot has tens of thousands), then the model
      const { decisions, ...rest } = result;
      for (let i = 0, part = 0; i < decisions.length; i += PART, part++) {
        await api(`/api/bot-versions/${enc(versionId)}/decisions`, { method: 'POST', body: { part, decisions: decisions.slice(i, i + PART) } });
      }
      const stored = await api(`/api/bot-versions/${enc(versionId)}/result`, { method: 'POST', body: { ...rest, decisionCount: decisions.length } });
      await clearBuildStore(versionId);
      ended = true;
      current = { ...current, stage: 'saving', progress: 100, done: true };
      emit();
      return stored;
    } catch (error) {
      ended = true; // a failure the page saw is not a crash
      current = { ...current, error: error.message || String(error) };
      emit();
      throw error;
    } finally {
      if (ended) clearAttempt(versionId);
      clearInterval(lockTimer);
      dropLock(versionId);
      window.removeEventListener('beforeunload', warnOnLeave);
      try { await wake?.release(); } catch { /* already released */ }
    }
  })();
  current.promise = promise;
  return promise;
}

/** Stops the build running on this page (the version stays waiting; it can be resumed later). */
export function stopBuild() {
  current?.controller?.abort();
}
