/**
 * Stockfish on the player's own device: one single-threaded WebAssembly engine per Web Worker, and a
 * pool of them so independent positions are analysed in parallel on every free core. Same interface as
 * the Node pool (server/bots/engine.js): `analyse(fen, { multipv, depth, searchmoves, movetime })`
 * returns lines best first, [{ move, cp, pv }], scores for the side to move.
 *
 * The engine files are served by our own server (/engine/sf19/…) and cached by the browser for a year.
 */
import { goCommand, linesFrom, parseInfo } from '../botcore/uci.js';

export const ENGINE_URL = '/engine/sf19/stockfish-19-lite-single.js';
const START_TIMEOUT = 30_000;
const SEARCH_TIMEOUT = 120_000;

class BrowserEngine {
  constructor(url = ENGINE_URL, hash = hashSize()) {
    this.hash = hash;
    this.worker = new Worker(url);
    this.listener = null;
    this.multipv = 1;
    this.worker.onmessage = event => this.listener?.(String(event.data));
    this.worker.onerror = event => this.listener?.(`error ${event.message || 'engine failed'}`);
  }

  send(command) { this.worker.postMessage(command); }

  /** Send `command` and collect output until `done(line)` says the reply is complete. */
  until(command, done, timeout, onLine = () => {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.listener = null; reject(new Error('The chess engine did not answer.')); }, timeout);
      this.listener = line => {
        if (line.startsWith('error ')) { clearTimeout(timer); this.listener = null; reject(new Error(line.slice(6))); return; }
        onLine(line);
        if (done(line)) { clearTimeout(timer); this.listener = null; resolve(line); }
      };
      if (command) this.send(command);
    });
  }

  async start() {
    await this.until('uci', line => line === 'uciok', START_TIMEOUT);
    this.send(`setoption name Hash value ${this.hash}`);
    await this.until('isready', line => line === 'readyok', START_TIMEOUT);
    return this;
  }

  async analyse(fen, { multipv = 1, depth = 12, movetime, searchmoves } = {}) {
    if (searchmoves && !searchmoves.length) return [];
    const want = Math.max(1, Math.min(multipv, searchmoves?.length || multipv));
    if (want !== this.multipv) { this.send(`setoption name MultiPV value ${want}`); this.multipv = want; }
    this.send(`position fen ${fen}`);
    const lines = new Map();
    let best = '';
    await this.until(goCommand({ depth, movetime, searchmoves }), line => {
      if (line.startsWith('bestmove')) { best = line.split(' ')[1]; return true; }
      return false;
    }, SEARCH_TIMEOUT, line => { const info = parseInfo(line); if (info) lines.set(info.multipv, info); });
    return linesFrom(lines, best);
  }

  stop() { try { this.send('quit'); } catch { /* gone */ } this.worker.terminate(); }
}

/** True on phones and tablets: a touch-first screen, or the browser says so. */
export function isMobileDevice(nav = globalThis.navigator, win = globalThis.window) {
  if (typeof nav?.userAgentData?.mobile === 'boolean') return nav.userAgentData.mobile;
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(nav?.userAgent || '')) return true;
  try { return Boolean(win?.matchMedia?.('(pointer: coarse)').matches && Math.min(win.screen.width, win.screen.height) < 900); } catch { return false; }
}

/**
 * How many engines this device should run. Computers: every core but one for the page (browsers such as
 * Firefox and Safari do not tell the memory, so it is not held against them). Phones: at most 4, since
 * their many cores are small and they heat up; fewer when the browser says memory is short.
 */
export function engineCount(nav = globalThis.navigator, win = globalThis.window) {
  const cores = Number(nav?.hardwareConcurrency) || 2;
  const memory = Number(nav?.deviceMemory) || null; // GB, only where the browser tells
  const mobile = isMobileDevice(nav, win);
  let limit = mobile ? 4 : 8;
  if (memory !== null && memory <= 2) limit = 1;
  else if (memory !== null && memory <= 4) limit = Math.min(limit, 3);
  return Math.max(1, Math.min(cores - 1, limit));
}

/** Engine hash in MB: more on computers, where memory is plentiful. */
export const hashSize = (nav = globalThis.navigator, win = globalThis.window) => (isMobileDevice(nav, win) ? 16 : 32);

export class BrowserEnginePool {
  constructor(size = engineCount(), url = ENGINE_URL) {
    this.size = Math.max(1, size);
    this.url = url;
    this.idle = [];
    this.all = [];
    this.waiting = [];
    this.starting = null;
  }

  init() {
    this.starting ||= Promise.all(Array.from({ length: this.size }, () => new BrowserEngine(this.url).start()))
      .then(engines => { this.all = engines; this.idle = [...engines]; })
      .catch(error => { this.close(); this.starting = null; throw error; });
    return this.starting;
  }

  async acquire() {
    await this.init();
    const engine = this.idle.pop();
    if (engine) return engine;
    return new Promise(resolve => this.waiting.push(resolve));
  }

  release(engine) {
    const next = this.waiting.shift();
    if (next) next(engine); else this.idle.push(engine);
  }

  async replace(engine) {
    engine.stop();
    const fresh = await new BrowserEngine(this.url).start();
    this.all[this.all.indexOf(engine)] = fresh;
    return fresh;
  }

  /** One search, retried once on a fresh engine if the worker died. */
  async analyse(fen, options) {
    let engine = await this.acquire();
    try {
      try { return await engine.analyse(fen, options); }
      catch { engine = await this.replace(engine); return await engine.analyse(fen, options); }
    } finally { this.release(engine); }
  }

  /**
   * One engine for a run of searches (a whole game while building): it keeps what it worked out in its
   * hash between positions. `fn` gets { size: 1, analyse }.
   */
  async session(fn) {
    let engine = await this.acquire();
    const handle = {
      size: 1,
      analyse: async (fen, options) => {
        try { return await engine.analyse(fen, options); }
        catch { engine = await this.replace(engine); return engine.analyse(fen, options); }
      },
    };
    try { return await fn(handle); } finally { this.release(engine); }
  }

  close() { for (const e of this.all) e.stop(); this.all = []; this.idle = []; this.starting = null; }
}

let shared = null;
/** The page's engine pool, started on first use and reused by building, playing, hints and reviews. */
export function enginePool() {
  shared ||= new BrowserEnginePool();
  return shared;
}

/** A small pool for live play and hints: two engines are enough and leave the device responsive. */
let play = null;
export function playEngines() {
  play ||= new BrowserEnginePool(Math.min(2, engineCount()));
  return play;
}

/**
 * Engines a game review can use. Reviewing one game is about 80 positions, so the full engine (large
 * neural network, downloaded once and then cached for a year) still finishes quickly.
 */
export const FULL_ENGINE_URL = '/engine/sf19/stockfish-19-single.js';
export const REVIEW_ENGINES = Object.freeze({
  'sf19-lite': { label: 'Stockfish 19 Lite', note: 'Quick', depth: 16, url: ENGINE_URL, megabytes: 2 },
  sf19: { label: 'Stockfish 19', note: 'Strongest', depth: 20, url: FULL_ENGINE_URL, wasm: '/engine/sf19/stockfish-19-single.wasm', megabytes: 99 },
});

const reviewPools = new Map();
/** The pool for reviewing with `engine`. The full engine uses about 150 MB per worker: 2 on phones, 4 on computers. */
export function reviewPool(engine) {
  if (engine !== 'sf19') return enginePool();
  if (!reviewPools.has(engine)) reviewPools.set(engine, new BrowserEnginePool(Math.min(isMobileDevice() ? 2 : 4, engineCount()), FULL_ENGINE_URL));
  return reviewPools.get(engine);
}

const DOWNLOADED_KEY = 'chessarena-sf19-downloaded';
/** True once the full engine was downloaded on this device (the browser keeps it in its cache). */
export const engineDownloaded = engine => engine !== 'sf19' || (() => { try { return localStorage.getItem(DOWNLOADED_KEY) === '1'; } catch { return false; } })();

/**
 * Downloads the full engine's network file once, reporting bytes, so the review can show
 * "Getting Stockfish 19 · 34 of 99 MB". The browser caches it; the engine workers then load it from there.
 */
export async function downloadEngine(engine, { onProgress = () => {}, signal } = {}) {
  const spec = REVIEW_ENGINES[engine];
  if (!spec?.wasm || engineDownloaded(engine)) return;
  const response = await fetch(spec.wasm, { signal });
  if (!response.ok || !response.body) throw new Error('The engine could not be downloaded.');
  const total = Number(response.headers.get('content-length')) || spec.megabytes * 1048576;
  const reader = response.body.getReader();
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    loaded += value.length;
    onProgress({ loaded, total });
  }
  try { localStorage.setItem(DOWNLOADED_KEY, '1'); } catch { /* private mode: it downloads again next time */ }
}
