/**
 * The Google Play Developer API, for checking purchases made in the Android app.
 *
 * Configured by two settings:
 *  - ANDROID_PACKAGE: the app id (com.example.app)
 *  - GOOGLE_PLAY_SERVICE_ACCOUNT: the service account key from Google Cloud, as JSON (or base64 JSON).
 *    The account needs "View financial data" and "Manage orders and subscriptions" in the Play Console.
 * PLAY_API_BASE replaces https://androidpublisher.googleapis.com, for tests only.
 *
 * Signs its own OAuth token with node:crypto, so there is no Google library to install.
 */
import { createSign } from 'node:crypto';

/** Without an answer in this time a call fails; the hourly job tries it again. */
const WAIT = 15_000;
const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';

function readAccount(raw) {
  if (!raw) return null;
  const text = String(raw).trim();
  try {
    const json = JSON.parse(text.startsWith('{') ? text : Buffer.from(text, 'base64').toString('utf8'));
    return json.client_email && json.private_key ? json : null;
  } catch { return null; }
}

const base64url = value => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

export class PlayError extends Error {
  constructor(message, status = 502) { super(message); this.status = status; }
}

/** A client for one app, or a disabled one ({ enabled: false }) when the settings are missing. */
export function createPlayClient({ env = process.env, fetcher = globalThis.fetch, now = () => Date.now() } = {}) {
  const account = readAccount(env.GOOGLE_PLAY_SERVICE_ACCOUNT);
  const pkg = String(env.ANDROID_PACKAGE || '').trim();
  const enabled = Boolean(account && /^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*)+$/.test(pkg));
  const api = `${String(env.PLAY_API_BASE || 'https://androidpublisher.googleapis.com').replace(/\/+$/, '')}/androidpublisher/v3/applications/${encodeURIComponent(pkg)}`;
  let cached = null;

  async function token() {
    if (cached && cached.expires > now() + 60_000) return cached.value;
    const iat = Math.floor(now() / 1000);
    const tokenUri = account.token_uri || 'https://oauth2.googleapis.com/token';
    const unsigned = `${base64url({ alg: 'RS256', typ: 'JWT' })}.${base64url({ iss: account.client_email, scope: SCOPE, aud: tokenUri, iat, exp: iat + 3600 })}`;
    const signature = createSign('RSA-SHA256').update(unsigned).sign(account.private_key).toString('base64url');
    const response = await fetcher(tokenUri, {
      method: 'POST', signal: AbortSignal.timeout(WAIT),
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.access_token) throw new PlayError('Google Play sign-in failed. Check the service account.');
    cached = { value: data.access_token, expires: now() + (Number(data.expires_in) || 3600) * 1000 };
    return cached.value;
  }

  async function call(path, { method = 'GET' } = {}) {
    const response = await fetcher(`${api}${path}`, { method, signal: AbortSignal.timeout(WAIT), headers: { authorization: `Bearer ${await token()}` } });
    const text = await response.text();
    const data = text ? JSON.parse(text) : {};
    if (response.status === 404 || response.status === 410) throw new PlayError('Google Play does not know this purchase.', 404);
    if (!response.ok) throw new PlayError(data?.error?.message || `Google Play answered ${response.status}.`);
    return data;
  }

  const productPath = (productId, purchaseToken) => `/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}`;
  return {
    enabled,
    packageName: pkg,
    /** { purchaseState: 0 bought | 1 cancelled | 2 pending, acknowledgementState, consumptionState, orderId, ... } */
    getProduct: (productId, purchaseToken) => call(productPath(productId, purchaseToken)),
    /** What the app charges in one country: { price, currency }, or null when it is not sold there. */
    async priceOf(productId, region = 'JO') {
      const product = await call(`/oneTimeProducts/${encodeURIComponent(productId)}`);
      const option = (product.purchaseOptions || []).find(item => item.state === 'ACTIVE');
      const price = option?.regionalPricingAndAvailabilityConfigs?.find(item => item.regionCode === region && item.availability === 'AVAILABLE')?.price;
      return price ? { price: Number(price.units || 0) + Number(price.nanos || 0) / 1e9, currency: price.currencyCode } : null;
    },
    acknowledge: (productId, purchaseToken) => call(`${productPath(productId, purchaseToken)}:acknowledge`, { method: 'POST' }),
    consume: (productId, purchaseToken) => call(`${productPath(productId, purchaseToken)}:consume`, { method: 'POST' }),
    /** Refunded or charged-back purchases since a time: [{ purchaseToken, orderId, voidedTimeMillis }]. */
    async voided(sinceMs) {
      const out = [];
      let page = '';
      for (let i = 0; i < 20; i++) {
        const data = await call(`/purchases/voidedpurchases?startTime=${Math.floor(sinceMs)}&maxResults=1000${page ? `&token=${encodeURIComponent(page)}` : ''}`);
        out.push(...(data.voidedPurchases || []));
        page = data.tokenPagination?.nextPageToken;
        if (!page) break;
      }
      return out;
    },
  };
}

let shared = null;
/** The client for this server's settings (created on first use). */
export const playClient = () => (shared ||= createPlayClient());
