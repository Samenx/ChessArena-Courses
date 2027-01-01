import http from 'node:http';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import multer from 'multer';
import { pool } from '../db/pool.js';
import { uploadTypeMatches } from '../src/security/media.js';
import { runMigrations } from '../db/migrate.js';
import { ensureInitialAdmin, ADMIN_MESSAGES } from '../db/admin.js';
import { handleFeatureRoute } from './features.js';
import { handleBotRoute } from './bots/routes.js';
import { InputError, rangeOf, mime, send, sendText, encodingFor, readPacked, body, NOT_HANDLED, listenAddress } from './lib/http.js';
import { assetLinks, serviceWorker, webManifest } from './lib/webApp.js';
import { canonicalRedirect, guardRequest, productionProblems, securityHeaders } from './lib/security.js';
import { injectMeta, metaFor, robotsTxt, sitemapXml } from './lib/seo.js';
import { publicInstructor } from './lib/instructorPage.js';
import { cachedBrandName } from './lib/brandCache.js';
import { normalizeFooter } from '../src/branding/site.js';

let socialCache = { at: 0, links: [] };
const seoLookup = {
  async book(id) {
    const { rows } = await pool.query("SELECT id,title,author,description,cover_image,cover_media_type FROM books WHERE id=$1 AND status='published'", [id]);
    return rows[0] || null;
  },
  async bot(token) {
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
    const { rows } = await pool.query('SELECT name,username FROM bots WHERE share_token=$1', [token]);
    return rows[0] || null;
  },
  // Only what the public may see: approved events of organizers who are not suspended.
  async event(key) {
    const { rows } = await pool.query(
      `SELECT e.slug,e.title,e.summary,e.description,e.cover_image,e.starts_at,e.ends_at,e.time_zone,e.mode,e.city,e.country,e.venue,e.address,e.online_url,e.price,e.currency,e.organizer_name FROM chess_events e JOIN event_organizers o ON o.id=e.organizer_id
       WHERE e.slug=$1 AND e.review_status='approved' AND NOT o.suspended`, [key]);
    return rows[0] || null;
  },
  async organizer(handle) {
    const { rows } = await pool.query('SELECT handle,name,bio,logo FROM event_organizers WHERE handle=$1 AND NOT suspended', [handle]);
    return rows[0] || null;
  },
  instructor: handle => publicInstructor(pool, handle),
  // The footer's social links, for search engines to connect the profiles with the site (kept 10 minutes).
  async socials() {
    if (Date.now() - socialCache.at < 600_000) return socialCache.links;
    let links = [];
    try {
      const { rows } = await pool.query("SELECT value FROM app_settings WHERE key='footer'");
      links = Object.values(normalizeFooter(rows[0]?.value).socials || {}).filter(Boolean);
    } catch { links = []; }
    socialCache = { at: Date.now(), links };
    return links;
  },
  puzzleCatalog: () => readCatalog(),
  partnersVisible: () => partnersVisible(),
  brandName: () => cachedBrandName(async () => {
    const { rows } = await pool.query("SELECT value FROM app_settings WHERE key='brand'");
    return rows[0]?.value?.name || '';
  }),
};
const siteOrigin = req => (process.env.APP_URL || `http://${req.headers.host || 'localhost'}`).replace(/\/+$/, '');

// The built page does not change while the server runs in production; during development it is read each time.
let builtPage = null;
async function readPage() {
  const html = builtPage || await fs.readFile(path.join(root, 'dist/index.html'), 'utf8');
  if (process.env.NODE_ENV === 'production') builtPage = html;
  return html;
}

/** index.html with this address's title, description and preview tags. */
async function sendPage(req, res, url) {
  const html = await readPage();
  let page = html, status = 200;
  try {
    const meta = await metaFor(url.pathname, url.search, seoLookup, siteOrigin(req));
    if (meta.missing) status = 404;
    page = injectMeta(html, meta);
  } catch (error) {
    console.error('Page metadata failed:', error.message);
  }
  return sendText(res, status, page, { 'content-type': mime['.html'], 'cache-control': 'no-cache' });
}
import { scrypt, currentUser, requireUser, requireAdmin, requireCourseManager, issueSession } from './lib/auth.js';
import { userCartKey } from './lib/cart.js';
import { handleSettingsRoute } from './routes/settings.js';
import { handlePartnerRoute, partnersVisible } from './routes/partners.js';
import { handleLineRoute } from './routes/lines.js';
import { handleExtLinksRoute } from './routes/extLinks.js';
import { handleAuthRoute } from './routes/auth.js';
import { handleLearningRoute } from './routes/learning.js';
import { handleOpeningBotRoute, recheckPractice } from './routes/openingBot.js';
import { handleAccountRoute } from './routes/account.js';
import { handlePlayBillingRoute, playMaintenance } from './routes/playBilling.js';
import { createUpkeep } from './lib/upkeep.js';
import { forgetLessons } from './lib/catalog.js';
import { handleCardPaymentRoute } from './routes/cardPayments.js';
import { handleCommerceRoute } from './routes/commerce.js';
import { handleAuthoringRoute } from './routes/authoring.js';
import { handleReviewRoute } from './routes/reviews.js';
import { handleStatsRoute } from './routes/stats.js';
import { handleAdminUserRoute } from './routes/adminUsers.js';
import { handleRewardRoute } from './routes/rewards.js';
import { MAX_MEDIA_BYTES } from '../src/commerce/teaching.js';
import { handleInstructorRoute } from './routes/instructors.js';
import { handleInstructorSalesRoute } from './routes/instructorSales.js';
import { handleBookCopyRoute } from './routes/bookCopies.js';
import { handleClassRoute } from './routes/classes.js';
import { handlePgnImportRoute } from './routes/pgnImport.js';
import { handlePuzzleRoute, publicBooks } from './routes/puzzle.js';
import { handlePuzzleRoadRoute } from './routes/puzzleRoad.js';
import { handlePuzzlesRoute } from './routes/puzzles.js';
import { readCatalog, refreshNotes, seedPacks } from './lib/puzzles.js';
import { handlePushRoute } from './routes/push.js';
import { handleGuessEloRoute } from './routes/guessElo.js';
import { eloUpkeep } from './lib/guessElo.js';
import { handleEvaluateRoute } from './routes/evaluate.js';
import { evalUpkeep } from './lib/evalPositions.js';
import { sendDailyReminders } from './lib/dailyReminder.js';
import { handlePaymentRoute } from './routes/payments.js';
import { handleChessEventRoute, sendEventReminders } from './routes/chessEvents.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { port, host } = listenAddress();
const mediaDir = path.resolve(root, process.env.MEDIA_DIR || 'uploads');
const stockfishDir = path.join(root, 'node_modules', 'stockfish', 'bin');
const ENGINE_FILES = {
  'stockfish-19-lite-single.js': { name: 'stockfish-19-lite-single.js', type: 'text/javascript; charset=utf-8' },
  'stockfish-19-lite-single.wasm': { name: 'stockfish-19-lite-single.wasm', type: 'application/wasm' },
  // the full engine (large neural network, about 99 MB), offered for reviewing one game
  'stockfish-19-single.js': { name: 'stockfish-19-single.js', type: 'text/javascript; charset=utf-8' },
  'stockfish-19-single.wasm': { name: 'stockfish-19-single.wasm', type: 'application/wasm' },
  // Stockfish is GPL-3.0: its licence travels with it.
  'COPYING.txt': { name: '../Copying.txt', type: 'text/plain; charset=utf-8' },
};
const mediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter(_req, file, done) {
    if (/^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)) return done(null, true);
    done(new Error(file.mimetype.startsWith('video/') ? 'Videos are not uploaded here. Put the video on YouTube and paste its link.' : 'Upload a JPG, PNG, WebP or GIF picture.'));
  },
});

/** Uploads by people who aren't admins (an instructor's course media, event posters and photos): 30 an hour each. */
const userUploads = new Map();
function userUploadAllowed(userId, now = Date.now()) {
  const recent = (userUploads.get(userId) || []).filter(time => now - time < 3_600_000);
  if (recent.length >= 30) return false;
  recent.push(now);
  userUploads.set(userId, recent);
  if (userUploads.size > 5000) for (const [id, times] of userUploads) if (!times.some(time => now - time < 3_600_000)) userUploads.delete(id);
  return true;
}

/** Courses are being edited: the kept copy of the lessons goes before the answer does, so the next read is fresh. */
function forgetLessonsOnSave(res) {
  const writeHead = res.writeHead;
  res.writeHead = function (status, ...rest) {
    if (status < 400) { forgetLessons(); recheckPractice(); }
    return writeHead.call(this, status, ...rest);
  };
}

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
    if ((await handlePartnerRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleLineRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleExtLinksRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleAuthRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleLearningRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleOpeningBotRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleCommerceRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handlePaymentRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleChessEventRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleAccountRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handlePlayBillingRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleCardPaymentRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleReviewRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleStatsRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleAdminUserRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleRewardRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleInstructorSalesRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleInstructorRoute(req, res, url)) !== NOT_HANDLED) return;
    if (req.method !== 'GET' && url.pathname.startsWith('/api/books')) forgetLessonsOnSave(res);
    if ((await handleBookCopyRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleClassRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handlePgnImportRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handlePuzzleRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handlePuzzleRoadRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handlePuzzlesRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handlePushRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleGuessEloRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleEvaluateRoute(req, res, url)) !== NOT_HANDLED) return;
    if ((await handleAuthoringRoute(req, res, url)) !== NOT_HANDLED) return;
    send(res, 404, { error: 'API route not found.' });
  } catch (error) {
    if (res.headersSent) { console.error('API error:', error); return res.destroy(); }
    if (error instanceof URIError) return send(res, 400, { error: 'Something in the request is not valid.' }); // a broken %-code in the address
    if (error instanceof InputError) return send(res, error.status, { error: error.message });
    // PostgreSQL refusing the value itself: an id that is not an id, a number too large, a zero byte in a text.
    if (['22P02', '22003', '22021', '22007', '22008', '22P05'].includes(error.code)) return send(res, 400, { error: 'Something in the request is not valid.' });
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

async function handleRequest(req, res) {
  for (const [name, value] of Object.entries(securityHeaders())) res.setHeader(name, value);
  const canonical = canonicalRedirect(req);
  if (canonical) {
    res.writeHead(301, { location: canonical, 'cache-control': 'public, max-age=3600' });
    return res.end();
  }
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  // Liveness for the hosting platform's health probe: answers without touching the database
  // (/api/health also checks the database).
  if (req.method === 'GET' && url.pathname === '/api/live') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    return res.end('{"ok":true}');
  }
  if (url.pathname.startsWith('/api/')) { clearExpiredSessionsSoon(); res.once('finish', upkeep.touch); }
  if (req.method === 'POST' && url.pathname === '/api/media') {
    if (guardRequest(req, res, url, send)) return;
    // Admins and instructors upload course media; anyone signed in may upload an event's poster and photos, within limits.
    const user = await requireUser(req, res);
    if (!user) return;
    const staff = ['admin', 'instructor'].includes(user.role);
    if (user.role !== 'admin' && !userUploadAllowed(user.id)) return send(res, 429, { error: 'Too many uploads. Try again in an hour.' });
    return mediaUpload.single('media')(req, res, async error => {
      if (error) return send(res, 400, { error: error.message });
      if (!req.file) return send(res, 400, { error: 'Choose a picture first.' });
      if (!staff && req.file.size > 8 * 1024 * 1024)
        return send(res, 400, { error: 'Images can be up to 8 MB.' });
      if (!uploadTypeMatches(req.file.buffer, req.file.mimetype))
        return send(res, 400, { error: 'The file content does not match its media type.' });
      try {
        if (user.role !== 'admin') {
          const { rows: [used] } = await pool.query('SELECT COALESCE(SUM(bytes),0)::float8 AS bytes FROM media_files WHERE user_id=$1', [user.id]);
          if (used.bytes + req.file.size > MAX_MEDIA_BYTES) return send(res, 413, { error: 'Your pictures use all of your 500 MB. Write to us from the Help page if you need more.' });
        }
        await fs.mkdir(mediaDir, { recursive: true });
        const extensions = {
          'image/jpeg': 'jpg',
          'image/png': 'png',
          'image/webp': 'webp',
          'image/gif': 'gif',
        };
        const name = `${randomUUID()}.${extensions[req.file.mimetype]}`;
        await fs.writeFile(path.join(mediaDir, name), req.file.buffer, { flag: 'wx' });
        await pool.query('INSERT INTO media_files(name,user_id,bytes) VALUES($1,$2,$3)', [name, user.id, req.file.size]);
        return send(res, 201, { url: `/media/${name}`, mediaType: req.file.mimetype });
      } catch (e) {
        console.error('Media upload failed:', e);
        return send(res, 500, { error: 'Could not save the media file.' });
      }
    });
  }
  // The chess engine the browser runs (bots, hints, reviews). Only these two files, cached for a year:
  // the path carries the Stockfish version, so a new version gets a new address.
  if (req.method === 'GET' && url.pathname.startsWith('/engine/sf19/')) {
    const file = ENGINE_FILES[url.pathname.slice('/engine/sf19/'.length)];
    if (!file) { res.writeHead(404); return res.end('Not found'); }
    try {
      // streamed: the full engine is about 99 MB, too much to hold in memory per request
      const full = path.join(stockfishDir, file.name);
      const { size } = await fs.stat(full);
      res.writeHead(200, { 'content-type': file.type, 'content-length': size, 'cache-control': 'public, max-age=31536000, immutable', 'cross-origin-resource-policy': 'same-origin' });
      return createReadStream(full).pipe(res);
    } catch {
      res.writeHead(404);
      return res.end('Engine not installed');
    }
  }
  if (url.pathname.startsWith('/api/')) return api(req, res, url);
  if (url.pathname.startsWith('/media/')) {
    const name = path.basename(url.pathname);
    if (name !== url.pathname.slice('/media/'.length)) {
      res.writeHead(400);
      return res.end('Invalid media path');
    }
    try {
      const full = path.join(mediaDir, name);
      const { size } = await fs.stat(full);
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
      const headers = { 'content-type': type, 'cache-control': 'public, max-age=31536000, immutable', 'accept-ranges': 'bytes' };
      const part = rangeOf(req.headers.range, size);
      if (part?.outside) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); }
      res.writeHead(part ? 206 : 200, { ...headers, 'content-length': part ? part.end - part.start + 1 : size, ...(part ? { 'content-range': `bytes ${part.start}-${part.end}/${size}` } : {}) });
      if (req.method === 'HEAD') return res.end();
      return createReadStream(full, part || {}).on('error', () => res.destroy()).pipe(res);
    } catch {
      res.writeHead(404);
      return res.end('Media not found');
    }
  }
  // the installable app: manifest (named after the site), service worker (versioned per build), Android link file
  if (req.method === 'GET' && url.pathname === '/manifest.webmanifest') {
    res.writeHead(200, { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'public, max-age=3600' });
    return res.end(JSON.stringify(webManifest(await seoLookup.brandName().catch(() => ''))));
  }
  if (req.method === 'GET' && url.pathname === '/sw.js') {
    try {
      const [source, html] = await Promise.all([fs.readFile(path.join(root, 'dist/sw.js'), 'utf8'), fs.readFile(path.join(root, 'dist/index.html'), 'utf8')]);
      res.writeHead(200, { 'content-type': mime['.js'], 'cache-control': 'no-cache', 'service-worker-allowed': '/' });
      return res.end(serviceWorker(source, html));
    } catch {
      res.writeHead(404);
      return res.end('Not found');
    }
  }
  if (req.method === 'GET' && url.pathname === '/.well-known/assetlinks.json') {
    const links = assetLinks();
    if (!links) { res.writeHead(404, { 'content-type': 'application/json' }); return res.end('[]'); }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' });
    return res.end(JSON.stringify(links));
  }
  // Elodle's first address: send old links and search results to the new one, keeping any query.
  if (req.method === 'GET' && (url.pathname === '/guess-the-elo' || url.pathname === '/guess-the-elo/')) {
    res.writeHead(301, { location: `/elodle${url.search}`, 'cache-control': 'public, max-age=86400' });
    return res.end();
  }
  if (req.method === 'GET' && url.pathname === '/robots.txt') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    return res.end(robotsTxt(siteOrigin(req)));
  }
  if (req.method === 'GET' && url.pathname === '/sitemap.xml') {
    const { rows } = await pool.query("SELECT id,updated_at FROM books WHERE status='published' ORDER BY updated_at DESC");
    const { rows: events } = await pool.query(
      `SELECT e.slug,e.updated_at FROM chess_events e JOIN event_organizers o ON o.id=e.organizer_id
       WHERE e.review_status='approved' AND NOT o.suspended AND e.ends_at >= NOW() ORDER BY e.starts_at LIMIT 500`);
    res.writeHead(200, { 'content-type': 'application/xml; charset=utf-8' });
    return res.end(sitemapXml(rows, siteOrigin(req), events, await readCatalog(), [...((await partnersVisible()) ? ['/partners'] : []), ...(await pool.query("SELECT instructor_handle AS handle FROM users u WHERE role='instructor' AND instructor_handle IS NOT NULL AND EXISTS(SELECT 1 FROM books b WHERE b.created_by=u.id AND b.status='published' AND b.draft_of IS NULL) ORDER BY 1 LIMIT 1000")).rows.map(row => `/instructors/${row.handle}`)]));
  }
  if (url.pathname === '/' || url.pathname === '/index.html') {
    try {
      return await sendPage(req, res, url);
    } catch {
      res.writeHead(503);
      return res.end('Build the frontend first with npm run build.');
    }
  }
  let requested;
  try {
    requested = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  } catch {
    res.writeHead(400);
    return res.end('Bad request');
  }
  let file = path.resolve(root, 'dist', `.${requested}`);
  if (!file.startsWith(path.resolve(root, 'dist') + path.sep)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  try {
    const { data, encoding } = await readPacked(file, encodingFor(req));
    // Built assets have content hashes in their names, so browsers may keep them for good.
    const cache = requested.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
    res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream', 'cache-control': cache, vary: 'Accept-Encoding', ...(encoding ? { 'content-encoding': encoding } : {}) });
    res.end(data);
  } catch {
    // A script from before the last deploy: say so, instead of sending the home page as if it were the script.
    if (requested.startsWith('/assets/')) { res.writeHead(404, { 'cache-control': 'no-store' }); return res.end('Not found'); }
    try {
      await sendPage(req, res, url);
    } catch {
      res.writeHead(503);
      res.end('Build the frontend first with npm run build.');
    }
  }
}
// One failing request must never take the server down.
const server = http.createServer(async (req, res) => {
  try {
    await handleRequest(req, res);
  } catch (error) {
    console.error('Request failed:', req.method, req.url, error);
    if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Something went wrong.');
  }
});
// Expired sessions are useless; clear them at most once an hour, and only while the site is in use,
// so an idle site lets a serverless database sleep.
let lastSessionCleanup = 0;
const upkeep = createUpkeep({
  jobs: {
    'Event reminders': sendEventReminders, // emails for events starting within a day
    'Google Play upkeep': () => playMaintenance(), // finish deliveries and take back refunds
    'Daily reminders': () => sendDailyReminders(pool, { books: publicBooks }), // sent once, in the learner's evening
    'Guess the Elo upkeep': () => eloUpkeep(pool), // the next daily games, and new games for Pro
    'Evaluate upkeep': () => evalUpkeep(pool), // the next daily positions, and new positions while the pool is small
  },
});
function clearExpiredSessionsSoon() {
  if (Date.now() - lastSessionCleanup < 60 * 60 * 1000) return;
  lastSessionCleanup = Date.now();
  pool.query('DELETE FROM user_sessions WHERE expires_at < NOW()').catch(error => console.error('Could not clear expired sessions:', error.message));
}
const problems = productionProblems();
if (problems.length) {
  console.error('Chess Arena will not start in production until these settings are fixed:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
try {
  await runMigrations();
  const admin = await ensureInitialAdmin(pool);
  if (ADMIN_MESSAGES[admin]) console.log(ADMIN_MESSAGES[admin]);
} catch (error) {
  console.error(error.message);
  console.error('The database schema is out of date and could not be migrated. Fix the problem above, then restart.');
  process.exit(1);
}
// The hosting platform keeps its connections open for up to 4 minutes; closing them first (Node's 5 seconds)
// would drop a request that is just arriving.
server.keepAliveTimeout = 250_000;
server.headersTimeout = 255_000;
server.listen(port, host, () => console.log(`Chess Arena API listening on http://${host}:${port}`));
// The Puzzles page opens with the starter pack and the sets, each added once.
seedPacks().then(refreshNotes).catch(error => console.error('Puzzle packs not added:', error.message));
setTimeout(upkeep.run, 60_000).unref();
setInterval(upkeep.tick, 5 * 60_000).unref();
for (const sig of ['SIGINT', 'SIGTERM'])
  process.on(sig, () => {
    // answer what is already being worked on (a payment, a saved lesson) before the database connection closes
    const done = async () => { await pool.end().catch(() => {}); process.exit(0); };
    server.close(done);
    server.closeIdleConnections();
    setTimeout(done, 8_000).unref();
  });
