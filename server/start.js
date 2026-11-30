/*
 * Production entry point for a single host (Azure App Service): the web server and the bot worker as
 * two child processes. The worker runs at a lower CPU priority (Stockfish inherits it), so long bot
 * builds never slow down page loads or live games. If either process stops, this one exits too, and
 * the platform restarts the app.
 *
 *   npm run start:prod        (RUN_WORKER=false starts only the web server)
 */
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import fs from 'node:fs';

const here = path.dirname(fileURLToPath(import.meta.url));

// The native Stockfish shipped with the deployment. Zip deployments can drop the executable bit, so
// restore it; if the binary is missing, fall back to the slower WebAssembly build from npm.
if (process.env.STOCKFISH_PATH) {
  try {
    fs.accessSync(process.env.STOCKFISH_PATH, fs.constants.F_OK);
    try { fs.chmodSync(process.env.STOCKFISH_PATH, 0o755); } catch { /* read-only: leave as is */ }
  } catch {
    console.warn(`Stockfish not found at ${process.env.STOCKFISH_PATH}; using the WebAssembly build instead.`);
    delete process.env.STOCKFISH_PATH;
  }
}
const wakePort = process.env.WORKER_WAKE_PORT || '3091';
const env = { ...process.env, WORKER_WAKE_PORT: wakePort };
const children = [];
let stopping = false;

function run(name, script, { priority = 0 } = {}) {
  const child = spawn(process.execPath, [path.join(here, script)], { env, stdio: 'inherit' });
  if (priority) {
    try { os.setPriority(child.pid, priority); } catch (error) { console.warn(`Could not lower the ${name} priority: ${error.message}`); }
  }
  child.on('exit', (code, signal) => {
    if (stopping) return;
    console.error(`The ${name} stopped (${signal || `exit ${code}`}); restarting the app.`);
    stop(1);
  });
  children.push(child);
  return child;
}

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
  // Give them a moment to finish their current request or job.
  setTimeout(() => process.exit(code), 8000).unref();
  Promise.all(children.map(child => new Promise(resolve => (child.exitCode !== null ? resolve() : child.once('exit', resolve))))).then(() => process.exit(code));
}

run('web server', 'index.js');
if (process.env.RUN_WORKER !== 'false') run('bot worker', 'bots/worker.js', { priority: 10 });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop(0));
