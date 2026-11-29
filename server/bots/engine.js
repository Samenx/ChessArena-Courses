/*
 * Stockfish over UCI. One shared engine implementation; a bot is a profile, not an engine.
 * STOCKFISH_PATH points at a native binary (recommended on the server). Without it, the
 * WebAssembly build from the `stockfish` npm package runs under Node (slower, same protocol).
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);

export function engineCommand() {
  if (process.env.STOCKFISH_PATH) return { cmd: process.env.STOCKFISH_PATH, args: [] };
  const dir = path.dirname(require.resolve('stockfish/package.json'));
  return { cmd: process.execPath, args: [path.join(dir, 'bin', process.env.STOCKFISH_NPM_BUILD || 'stockfish-19-single.js')] };
}

const MATE = 100000;
/** A UCI score as centipawns for the side to move. Mates become ±(100000 − distance). */
export function scoreToCp(kind, value) {
  if (kind === 'mate') return value > 0 ? MATE - value : -MATE - value;
  return value;
}
export const isMateScore = cp => Math.abs(cp) > MATE - 1000;

/** Parse one `info` line into { multipv, depth, cp, pv } or null. */
export function parseInfo(line) {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  const depth = Number(/ depth (\d+)/.exec(line)?.[1]);
  const score = / score (cp|mate) (-?\d+)/.exec(line);
  if (!score || / (lowerbound|upperbound)/.test(line)) return null;
  const multipv = Number(/ multipv (\d+)/.exec(line)?.[1] || 1);
  const pv = line.slice(line.indexOf(' pv ') + 4).trim().split(/\s+/);
  return { multipv, depth, cp: scoreToCp(score[1], Number(score[2])), pv };
}

class Engine {
  constructor(name) { this.name = name; this.proc = null; this.buffer = ''; this.listeners = new Set(); this.multipv = 1; }

  async start() {
    const { cmd, args } = engineCommand();
    this.proc = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'ignore'] });
    this.dead = false;
    this.proc.on('exit', () => { this.dead = true; for (const fn of this.listeners) fn(null); });
    this.proc.on('error', () => { this.dead = true; for (const fn of this.listeners) fn(null); });
    this.proc.stdout.on('data', chunk => {
      this.buffer += chunk;
      let i;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, i).trim();
        this.buffer = this.buffer.slice(i + 1);
        for (const fn of this.listeners) fn(line);
      }
    });
    await this.waitFor('uci', l => l === 'uciok', 30000);
    this.send(`setoption name Hash value ${Number(process.env.BOT_ENGINE_HASH || 32)}`);
    this.send('setoption name Threads value 1');
    this.multipv = 1;
    await this.waitFor('isready', l => l === 'readyok', 30000);
  }

  send(command) { if (!this.dead) this.proc.stdin.write(command + '\n'); }

  waitFor(command, done, timeout, onLine) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { cleanup(); this.send('stop'); reject(new Error('The chess engine did not answer in time.')); }, timeout);
      const listener = line => {
        if (line === null) { cleanup(); reject(new Error('The chess engine stopped unexpectedly.')); return; }
        onLine?.(line);
        if (done(line)) { cleanup(); resolve(line); }
      };
      const cleanup = () => { clearTimeout(timer); this.listeners.delete(listener); };
      this.listeners.add(listener);
      if (command) this.send(command);
    });
  }

  /**
   * Search a position. Returns lines sorted best first: [{ move, cp, pv }], scores for the side to move.
   * `searchmoves` restricts the root to those moves, which is how a move Stockfish would not
   * suggest still gets a real evaluation.
   */
  async analyse(fen, { multipv = 1, depth = 12, movetime, searchmoves, elo } = {}) {
    if (searchmoves && !searchmoves.length) return [];
    const want = Math.max(1, Math.min(multipv, searchmoves?.length || multipv));
    if (want !== this.multipv) { this.send(`setoption name MultiPV value ${want}`); this.multipv = want; }
    if (elo !== this.elo) {
      this.send(`setoption name UCI_LimitStrength value ${elo ? 'true' : 'false'}`);
      if (elo) this.send(`setoption name UCI_Elo value ${elo}`);
      this.elo = elo;
    }
    this.send(`position fen ${fen}`);
    const lines = new Map();
    const go = `go ${movetime ? `movetime ${movetime}` : `depth ${depth}`}${searchmoves ? ` searchmoves ${searchmoves.join(' ')}` : ''}`;
    let best = '';
    await this.waitFor(go, l => { if (l.startsWith('bestmove')) { best = l.split(' ')[1]; return true; } return false; }, Number(process.env.BOT_ENGINE_TIMEOUT_MS || 60000), line => {
      const info = parseInfo(line);
      if (info) lines.set(info.multipv, info);
    });
    const result = [...lines.values()].sort((a, b) => a.multipv - b.multipv).map(l => ({ move: l.pv[0], cp: l.cp, pv: l.pv.slice(0, 8) }));
    if (!result.length && best && best !== '(none)') result.push({ move: best, cp: 0, pv: [best] });
    return result;
  }

  stop() { try { this.send('quit'); this.proc?.kill(); } catch { /* already gone */ } }
}

/** A fixed set of engine processes. Tasks wait for a free engine; a crashed engine is replaced. */
export class EnginePool {
  constructor(size = 1, name = 'engine') { this.size = Math.max(1, size); this.name = name; this.idle = []; this.all = []; this.waiting = []; this.starting = null; }

  async init() {
    if (this.all.length) return;
    if (!this.starting) this.starting = (async () => {
      for (let i = 0; i < this.size; i++) { const e = new Engine(`${this.name}-${i}`); await e.start(); this.all.push(e); this.idle.push(e); }
    })();
    await this.starting;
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
    const fresh = new Engine(engine.name);
    await fresh.start();
    this.all[this.all.indexOf(engine)] = fresh;
    return fresh;
  }

  /** Run one search, retrying once on a fresh engine if the process died. */
  async analyse(fen, options) {
    let engine = await this.acquire();
    try {
      try { return await engine.analyse(fen, options); }
      catch (error) {
        engine = await this.replace(engine);
        return await engine.analyse(fen, options);
      }
    } finally { this.release(engine); }
  }

  close() { for (const e of this.all) e.stop(); this.all = []; this.idle = []; this.starting = null; }
}
