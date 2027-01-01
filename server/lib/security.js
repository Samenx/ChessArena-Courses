/**
 * Request guards that sit in front of every API route: per-client rate limits, request size caps
 * and security headers. The limiter keeps counts in memory, which is right for one server process.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Routes that need a stricter budget than the default. `max` is the largest accepted body in bytes. */
export const RULES = [
  // A class in one room, and many phones of one mobile network, share one address: these leave room for them.
  // Guessing one person's password is stopped much earlier, for each email (signInAllowed).
  { method: 'POST', path: '/api/auth/signin', limit: 150, windowMs: 15 * MINUTE, max: 10_000 },
  { method: 'POST', path: '/api/auth/signup', limit: 60, windowMs: HOUR, max: 10_000 },
  { method: 'POST', path: '/api/auth/recover', limit: 6, windowMs: HOUR, max: 10_000 },
  { method: 'POST', path: '/api/auth/reset', limit: 10, windowMs: HOUR, max: 10_000 },
  { method: 'POST', path: '/api/auth/password', limit: 10, windowMs: HOUR, max: 10_000 },
  { method: 'DELETE', path: '/api/account', limit: 10, windowMs: HOUR, max: 10_000 },
  { method: 'POST', path: /^\/api\/books\/[^/]+\/reviews\/[0-9a-f-]{36}\/report$/i, limit: 30, windowMs: HOUR, max: 2_000 },
  { method: 'POST', path: /^\/api\/guess-elo\/[0-9a-f-]{36}\/guess$/i, limit: 120, windowMs: HOUR, max: 2_000 },
  { method: 'POST', path: '/api/guess-elo/next', limit: 120, windowMs: HOUR, max: 2_000 },
  { method: 'POST', path: '/api/puzzles/next', limit: 400, windowMs: MINUTE, max: 100_000 },
  { method: 'POST', path: /^\/api\/puzzles\/[0-9a-f-]{36}\/result$/i, limit: 400, windowMs: MINUTE, max: 2_000 },
  { method: 'POST', path: '/api/push/subscribe', limit: 30, windowMs: 10 * MINUTE, max: 4_000 },
  { method: 'POST', path: '/api/play/verify', limit: 60, windowMs: 10 * MINUTE, max: 10_000 },
  { method: 'POST', path: '/api/card/checkout', limit: 30, windowMs: 10 * MINUTE, max: 10_000 },
  { method: 'POST', path: '/api/card/webhook', limit: 600, windowMs: MINUTE, max: 1_000_000 },
  { method: 'POST', path: /^\/api\/instructor\/sales\/[^/]+\/give$/, limit: 120, windowMs: 10 * MINUTE, max: 2_000 },
  { method: 'POST', path: '/api/instructor/start', limit: 20, windowMs: HOUR, max: 2_000 },
  // Imports read long files (and fetch studies from Lichess), and instructors may use them.
  { method: 'POST', path: '/api/books/import-pgn', limit: 40, windowMs: 10 * MINUTE, max: 6_000_000 },
  { method: 'POST', path: '/api/books/import', limit: 20, windowMs: 10 * MINUTE, max: 12_000_000 },
  // Class codes cannot be guessed by trying; opening a class reads every member's progress.
  { method: 'GET', path: /^\/api\/join\/[^/]+$/, limit: 200, windowMs: 10 * MINUTE },
  { method: 'POST', path: /^\/api\/join\/[^/]+$/, limit: 100, windowMs: 10 * MINUTE, max: 2_000 },
  { method: 'POST', path: /^\/api\/classes(\/|$)/, limit: 200, windowMs: 10 * MINUTE, max: 10_000 },
  // Copying a published book to edit it, and updating it: both read and write every lesson.
  { method: 'POST', path: /^\/api\/books\/[^/]+\/(copy|update)$/, limit: 40, windowMs: 10 * MINUTE, max: 10_000 },
  // An instructor's book: trying a code on it, and opening the seller's chat (which takes a code too).
  { method: 'POST', path: /^\/api\/books\/[^/]+\/(code|redeem)$/, limit: 90, windowMs: 10 * MINUTE, max: 10_000 },
  { method: 'POST', path: /^\/api\/books\/[^/]+\/whatsapp$/, limit: 60, windowMs: 10 * MINUTE, max: 10_000 },
  // Reading a whole PGN file (up to 5 MB) keeps the small server busy for a moment.
  { method: 'POST', path: '/api/bots/players', limit: 20, windowMs: 10 * MINUTE, max: 6_000_000 },
  { method: 'POST', path: '/api/bots', limit: 20, windowMs: 10 * MINUTE, max: 6_000_000 },
  { method: 'POST', path: /^\/api\/bots\/[0-9a-f-]{36}\/(upload|refresh|upgrade)$/i, limit: 20, windowMs: 10 * MINUTE, max: 6_000_000 },
  { method: 'POST', path: '/api/categories', limit: 20, windowMs: HOUR, max: 2_000 },
  { method: 'POST', path: '/api/support', limit: 6, windowMs: HOUR, max: 50_000 },
  { method: 'POST', path: '/api/promo/check', limit: 30, windowMs: 10 * MINUTE, max: 10_000 },
  // Subscribing with a code checks it too, so both routes are limited like the cart's check: no guessing codes.
  { method: 'POST', path: '/api/bot-subscription/promo', limit: 30, windowMs: 10 * MINUTE, max: 10_000 },
  { method: 'POST', path: '/api/bot-subscription', limit: 20, windowMs: 10 * MINUTE, max: 10_000 },
  { method: 'POST', path: '/api/events', limit: 240, windowMs: MINUTE, max: 10_000 },
  // New events: plenty for a real organizer, too few to flood the review queue.
  { method: 'POST', path: '/api/chess-events', limit: 10, windowMs: 24 * HOUR, max: 200_000 },
  { method: 'POST', path: /^\/api\/chess-events\/[^/]+\/register$/, limit: 120, windowMs: HOUR, max: 20_000 },
  // Uploads may be up to 25 MB; multipart framing adds a little. (Non-admins also have a per-account limit.)
  { method: 'POST', path: '/api/media', limit: 60, windowMs: 10 * MINUTE, max: 26 * 1024 * 1024 },
  // A finished bot build, analysed on the owner's device (decisions for every game).
  { method: 'POST', path: /^\/api\/bot-versions\/[0-9a-f-]{36}\/result$/i, limit: 20, windowMs: HOUR, max: 24_000_000 },
  // Build progress reports while a device analyses.
  { method: 'POST', path: /^\/api\/bot-versions\/[0-9a-f-]{36}\/progress$/i, limit: 400, windowMs: HOUR, max: 2_000 },
];
/** Every other API request: a generous ceiling that only stops floods. */
export const DEFAULT_RULE = { limit: 600, windowMs: MINUTE, max: 6_000_000 };

export function ruleFor(method, pathname) {
  return RULES.find(rule => rule.method === method && (rule.path instanceof RegExp ? rule.path.test(pathname) : rule.path === pathname)) || null;
}

/** Fixed-window counter keyed by an arbitrary string. `now` is injectable for tests. */
export function createLimiter({ now = () => Date.now() } = {}) {
  const hits = new Map();
  return {
    /** Records one hit. Returns { ok, retryAfter } where retryAfter is in seconds. */
    hit(key, { limit, windowMs }) {
      const time = now();
      let entry = hits.get(key);
      if (!entry || time >= entry.reset) {
        entry = { count: 0, reset: time + windowMs };
        hits.set(key, entry);
      }
      entry.count += 1;
      if (entry.count > limit) return { ok: false, retryAfter: Math.max(1, Math.ceil((entry.reset - time) / 1000)) };
      return { ok: true, retryAfter: 0 };
    },
    /** Drops finished windows so memory stays bounded. */
    sweep() {
      const time = now();
      for (const [key, entry] of hits) if (time >= entry.reset) hits.delete(key);
    },
    size: () => hits.size,
  };
}

const PRIVATE_IP = /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd][0-9a-f]{2}:|fe80:)/i;
/**
 * The client address. Forwarded headers are trusted only when TRUST_PROXY=true (behind a known proxy).
 * A proxy adds the address it saw at the end of the list; anything before that was written by the
 * visitor, who could otherwise pick a new "address" for every password guess.
 */
export function clientIp(req, trustProxy = process.env.TRUST_PROXY === 'true') {
  if (trustProxy) {
    const hops = String(req.headers['x-forwarded-for'] || '').split(',').map(hop => withoutPort(hop.trim())).filter(Boolean);
    const seen = hops.findLast(hop => !PRIVATE_IP.test(hop)) || hops[0];
    if (seen) return seen;
  }
  return req.socket?.remoteAddress || 'unknown';
}

/**
 * Azure App Service writes the client as "address:port" (and "[v6]:port"). The port changes with
 * every connection, so it must go, or each request would get its own rate-limit budget.
 */
export function withoutPort(address) {
  const v6 = /^\[([^\]]+)\](?::\d+)?$/.exec(address);
  if (v6) return v6[1];
  const v4 = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(address);
  return v4 ? v4[1] : address;
}

/** Headers sent with every response. The page itself embeds YouTube and Lichess frames, so only framing *of* the site is restricted.
 * payment=(self): the Android app pays through Google Play with the Payment Request API, which payment=() would block. */
export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(self)',
  'Content-Security-Policy': "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self' https://accounts.google.com",
};

/** Sent only when the public address is HTTPS: tells browsers to never use plain HTTP for this site again. */
export const HSTS = 'max-age=31536000; includeSubDomains';
export function securityHeaders(env = process.env) {
  return String(env.APP_URL || '').startsWith('https://') ? { ...SECURITY_HEADERS, 'Strict-Transport-Security': HSTS } : SECURITY_HEADERS;
}

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
/**
 * Blocks requests that change data when the browser says they come from another site (CSRF, on top of
 * SameSite cookies). Enforced only when APP_URL names the public address; requests without an Origin
 * header (curl, server-to-server) are not browser cross-site requests and pass.
 */
export function crossSiteBlocked(req, env = process.env) {
  if (!UNSAFE_METHODS.has(req.method) || !env.APP_URL) return false;
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    return origin !== new URL(env.APP_URL).origin;
  } catch {
    return false;
  }
}

/**
 * The site's one address. In production, a page requested on another of the app's names (www., the
 * hosting platform's default name) is sent to the same path on APP_URL; otherwise its forms would be
 * refused by the cross-site check. Only GET/HEAD are redirected; the health probes are left alone.
 * Returns the address to redirect to, or null.
 */
export function canonicalRedirect(req, env = process.env) {
  if (env.NODE_ENV !== 'production' || !env.APP_URL || (req.method !== 'GET' && req.method !== 'HEAD')) return null;
  let site;
  try { site = new URL(env.APP_URL); } catch { return null; }
  const host = String(req.headers.host || '').toLowerCase();
  if (!host || host === site.host.toLowerCase()) return null;
  const path = req.url || '/';
  if (path === '/api/live' || path === '/api/health') return null;
  return `${site.origin}${path}`;
}

/**
 * Settings that must be right before real people use the site. Returns the problems as sentences;
 * the server refuses to start in production while any remain.
 */
export function productionProblems(env = process.env) {
  if (env.NODE_ENV !== 'production') return [];
  const problems = [];
  if (!String(env.APP_URL || '').startsWith('https://')) problems.push('APP_URL must be the public https:// address of the site.');
  if (env.COOKIE_SECURE !== 'true') problems.push('COOKIE_SECURE must be true, so sign-in cookies are sent over HTTPS only.');
  if (env.PAYMENTS_MODE === 'beta') problems.push('PAYMENTS_MODE=beta is for local testing only. Remove it.');
  if (/change-me/.test(String(env.DATABASE_URL || '')) || env.POSTGRES_PASSWORD === 'change-me')
    problems.push('The database password is still "change-me". Set POSTGRES_PASSWORD to a long random value.');
  if (env.ADMIN_PASSWORD && /use-a-private-password/.test(env.ADMIN_PASSWORD)) problems.push('ADMIN_PASSWORD is still the example value.');
  // On Azure App Service only /home survives restarts and redeploys.
  if (env.WEBSITE_SITE_NAME && !String(env.MEDIA_DIR || '').startsWith('/home/'))
    problems.push('MEDIA_DIR must be under /home (for example /home/data/uploads) on Azure App Service, or uploads are lost on restart.');
  return problems;
}

const limiter = createLimiter();
setInterval(() => limiter.sweep(), 5 * MINUTE).unref();

/**
 * Applies the cross-site check and size and rate limits to an API request. Returns true when the request was rejected
 * (and the response already sent).
 */
/** At most 10 tries for one email from one address in 15 minutes, right or wrong. */
export const signInAllowed = (req, email) => limiter.hit(`signin ${clientIp(req)} ${String(email).slice(0, 254)}`, { limit: 10, windowMs: 15 * MINUTE }).ok;

export function guardRequest(req, res, url, send) {
  if (crossSiteBlocked(req)) {
    send(res, 403, { error: 'This request came from another site and was blocked.' });
    return true;
  }
  const rule = ruleFor(req.method, url.pathname);
  const budget = rule || DEFAULT_RULE;
  const length = Number(req.headers['content-length'] || 0);
  if (length > budget.max) {
    send(res, 413, { error: 'The request is too large.' });
    return true;
  }
  const ip = clientIp(req);
  const key = rule ? `${rule.method} ${rule.path} ${ip}` : `* ${ip}`;
  const result = limiter.hit(key, budget);
  if (!result.ok) {
    send(res, 429, { error: 'Too many attempts. Please wait a moment and try again.' }, { 'retry-after': String(result.retryAfter) });
    return true;
  }
  return false;
}
