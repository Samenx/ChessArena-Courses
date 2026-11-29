/**
 * Request guards that sit in front of every API route: per-client rate limits, request size caps
 * and security headers. The limiter keeps counts in memory, which is right for one server process.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Routes that need a stricter budget than the default. `max` is the largest accepted body in bytes. */
export const RULES = [
  { method: 'POST', path: '/api/auth/signin', limit: 20, windowMs: 15 * MINUTE, max: 10_000 },
  { method: 'POST', path: '/api/auth/signup', limit: 8, windowMs: HOUR, max: 10_000 },
  { method: 'POST', path: '/api/auth/recover', limit: 6, windowMs: HOUR, max: 10_000 },
  { method: 'POST', path: '/api/auth/reset', limit: 10, windowMs: HOUR, max: 10_000 },
  { method: 'POST', path: '/api/auth/password', limit: 10, windowMs: HOUR, max: 10_000 },
  { method: 'POST', path: '/api/support', limit: 6, windowMs: HOUR, max: 50_000 },
  { method: 'POST', path: '/api/promo/check', limit: 30, windowMs: 10 * MINUTE, max: 10_000 },
  { method: 'POST', path: '/api/events', limit: 240, windowMs: MINUTE, max: 10_000 },
];
/** Every other API request: a generous ceiling that only stops floods. */
export const DEFAULT_RULE = { limit: 600, windowMs: MINUTE, max: 6_000_000 };

export function ruleFor(method, pathname) {
  return RULES.find(rule => rule.method === method && rule.path === pathname) || null;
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

/** The client address. Forwarded headers are trusted only when TRUST_PROXY=true (behind a known proxy). */
export function clientIp(req, trustProxy = process.env.TRUST_PROXY === 'true') {
  if (trustProxy) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (forwarded) return forwarded;
  }
  return req.socket?.remoteAddress || 'unknown';
}

/** Headers sent with every response. The page itself embeds YouTube and Lichess frames, so only framing *of* the site is restricted. */
export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Content-Security-Policy': "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self' https://accounts.google.com",
};

const limiter = createLimiter();
setInterval(() => limiter.sweep(), 5 * MINUTE).unref();

/**
 * Applies size and rate limits to an API request. Returns true when the request was rejected
 * (and the response already sent).
 */
export function guardRequest(req, res, url, send) {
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
