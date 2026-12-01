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
  constructor() {
    this.worker = new Worker(ENGINE_URL);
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
    this.send('setoption name Hash value 16');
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

/** How many engines this device should run: all cores but one for the page, fewer on small phones. */
export function engineCount(nav = globalThis.navigator) {
  const cores = Number(nav?.hardwareConcurrency) || 2;
  const memory = Number(nav?.deviceMemory) || 4; // GB, where the browser tells
  const byMemory = memory <= 2 ? 1 : memory <= 4 ? 3 : 8;
  return Math.max(1, Math.min(cores - 1, byMemory, 8));
}

export class BrowserEnginePool {
  constructor(size = engineCount()) {
    this.size = Math.max(1, size);
    this.idle = [];
    this.all = [];
    this.waiting = [];
    this.starting = null;
  }

  init() {
    this.starting ||= Promise.all(Array.from({ length: this.size }, () => new BrowserEngine().start()))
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

  /** One search, retried once on a fresh engine if the worker died. */
  async analyse(fen, options) {
    let engine = await this.acquire();
    try {
      try { return await engine.analyse(fen, options); }
      catch {
        engine.stop();
        const fresh = await new BrowserEngine().start();
        this.all[this.all.indexOf(engine)] = fresh;
        engine = fresh;
        return await engine.analyse(fen, options);
      }
    } finally { this.release(engine); }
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
