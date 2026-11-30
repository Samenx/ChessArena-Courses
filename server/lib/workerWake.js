/**
 * Waking the bot worker. When the web server and the worker run side by side (server/start.js),
 * the worker listens on 127.0.0.1:WORKER_WAKE_PORT and the web server pokes it the moment it queues
 * a job, so the worker does not have to ask the database for work every few seconds (which would keep
 * a serverless database awake). Without WORKER_WAKE_PORT nothing is sent and the worker just polls.
 */
import http from 'node:http';
import { EventEmitter } from 'node:events';

const wakePort = () => Number(process.env.WORKER_WAKE_PORT) || 0;

/** Web server side: best effort, never throws, never waits long. */
export function wakeWorker() {
  const port = wakePort();
  if (!port) return;
  const req = http.request({ host: '127.0.0.1', port, path: '/wake', method: 'POST', timeout: 1000 });
  req.on('error', () => {});
  req.on('timeout', () => req.destroy());
  req.end();
}

/** Worker side: listens for pokes. `wait(ms)` resolves after ms, or as soon as the worker is poked. */
export function createWakeListener() {
  const events = new EventEmitter();
  events.setMaxListeners(20);
  const port = wakePort();
  let server = null;
  if (port) {
    server = http.createServer((req, res) => {
      if (req.method === 'POST' && req.url === '/wake') events.emit('wake');
      res.writeHead(204).end();
    });
    server.on('error', error => console.error('Worker wake listener:', error.message));
    server.listen(port, '127.0.0.1');
  }
  return {
    wait(ms) {
      return new Promise(resolve => {
        const done = () => { clearTimeout(timer); events.off('wake', done); resolve(); };
        const timer = setTimeout(done, ms);
        events.once('wake', done);
      });
    },
    close() { server?.close(); },
  };
}
