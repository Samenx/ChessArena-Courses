import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import multer from 'multer';
import { pool } from '../db/pool.js';
import { uploadTypeMatches } from '../src/security/media.js';
import { runMigrations } from '../db/migrate.js';
import { handleFeatureRoute } from './features.js';
import { handleBotRoute } from './bots/routes.js';
import { mime, send, body, NOT_HANDLED } from './lib/http.js';
import { guardRequest, SECURITY_HEADERS } from './lib/security.js';
import { scrypt, currentUser, requireUser, requireAdmin, requireCourseManager, issueSession } from './lib/auth.js';
import { userCartKey } from './lib/cart.js';
import { handleSettingsRoute } from './routes/settings.js';
import { handleLineRoute } from './routes/lines.js';
import { handleAuthRoute } from './routes/auth.js';
import { handleLearningRoute } from './routes/learning.js';
import { handleCommerceRoute } from './routes/commerce.js';
import { handleAuthoringRoute } from './routes/authoring.js';
import { handleReviewRoute } from './routes/reviews.js';
import { handleStatsRoute } from './routes/stats.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.API_PORT || 3001);
const host = process.env.API_HOST || '127.0.0.1';
const mediaDir = path.resolve(root, process.env.MEDIA_DIR || 'uploads');
const mediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter(_req, file, done) {
    if (/^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm))$/.test(file.mimetype)) return done(null, true);
    done(new Error('Upload a JPG, PNG, WebP, GIF, MP4, or WebM file.'));
  },
});

async function api(req, res, url) {
  try {
    if (guardRequest(req, res, url, send)) return;
    if (
      await handleFeatureRoute(req, res, url, {
        pool,
        send,
        body,
        currentUser,
        requireUser,
        requireAdmin,
        issueSession,
        scrypt,
        userCartKey,
      })
    )
      return;
    if (await handleBotRoute(req, res, url, { pool, send, body, requireUser, requireAdmin })) return;
    if ((await handleSettingsRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleLineRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleAuthRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleLearningRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleCommerceRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleReviewRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleStatsRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleAuthoringRoute(req, res, url)) !== NOT_HANDLED) return;
    send(res, 404, { error: 'API route not found.' });
  } catch (error) {
    console.error('API error:', error);
    if (error.code === '23505') return send(res, 409, { error: 'A record with that identifier already exists.' });
    send(res, 500, {
      error:
        error.message.includes('ECONN') || error.code?.startsWith('08')
          ? 'Database connection failed. Check PostgreSQL and DATABASE_URL.'
          : 'The request could not be completed.',
    });
  }
}

const server = http.createServer(async (req, res) => {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'POST' && url.pathname === '/api/media') {
    const user = await requireCourseManager(req, res);
    if (!user) return;
    return mediaUpload.single('media')(req, res, async error => {
      if (error) return send(res, 400, { error: error.message });
      if (!req.file) return send(res, 400, { error: 'Choose an image or video first.' });
      if (!uploadTypeMatches(req.file.buffer, req.file.mimetype))
        return send(res, 400, { error: 'The file content does not match its media type.' });
      try {
        await fs.mkdir(mediaDir, { recursive: true });
        const extensions = {
          'image/jpeg': 'jpg',
          'image/png': 'png',
          'image/webp': 'webp',
          'image/gif': 'gif',
          'video/mp4': 'mp4',
          'video/webm': 'webm',
        };
        const name = `${randomUUID()}.${extensions[req.file.mimetype]}`;
        await fs.writeFile(path.join(mediaDir, name), req.file.buffer, { flag: 'wx' });
        return send(res, 201, { url: `/media/${name}`, mediaType: req.file.mimetype });
      } catch (e) {
        console.error('Media upload failed:', e);
        return send(res, 500, { error: 'Could not save the media file.' });
      }
    });
  }
  if (url.pathname.startsWith('/api/')) return api(req, res, url);
  if (url.pathname.startsWith('/media/')) {
    const name = path.basename(url.pathname);
    if (name !== url.pathname.slice('/media/'.length)) {
      res.writeHead(400);
      return res.end('Invalid media path');
    }
    try {
      const data = await fs.readFile(path.join(mediaDir, name));
      const ext = path.extname(name).slice(1);
      const type =
        {
          jpg: 'image/jpeg',
          png: 'image/png',
          webp: 'image/webp',
          gif: 'image/gif',
          mp4: 'video/mp4',
          webm: 'video/webm',
        }[ext] || 'application/octet-stream';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'public, max-age=31536000, immutable' });
      return res.end(data);
    } catch {
      res.writeHead(404);
      return res.end('Media not found');
    }
  }
  let requested = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  let file = path.resolve(root, 'dist', `.${requested}`);
  if (!file.startsWith(path.resolve(root, 'dist') + path.sep)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  try {
    const data = await fs.readFile(file);
    res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    try {
      const html = await fs.readFile(path.join(root, 'dist/index.html'));
      res.writeHead(200, { 'content-type': mime['.html'] });
      res.end(html);
    } catch {
      res.writeHead(503);
      res.end('Build the frontend first with npm run build.');
    }
  }
});
// Expired sessions are useless; clear them once an hour.
async function clearExpiredSessions() {
  try {
    await pool.query('DELETE FROM user_sessions WHERE expires_at < NOW()');
  } catch (error) {
    console.error('Could not clear expired sessions:', error.message);
  }
}
setInterval(clearExpiredSessions, 60 * 60 * 1000).unref();
try {
  await runMigrations();
} catch (error) {
  console.error(error.message);
  console.error('The database schema is out of date and could not be migrated. Fix the problem above, then restart.');
  process.exit(1);
}
server.listen(port, host, () => console.log(`Chess Arena API listening on http://${host}:${port}`));
for (const sig of ['SIGINT', 'SIGTERM'])
  process.on(sig, async () => {
    server.close();
    await pool.end();
    process.exit(0);
  });
