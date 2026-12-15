/**
 * Paddle, for card payments on the website.
 *
 * Settings (all four are needed, and they must belong to the same Paddle account):
 *  - PADDLE_ENV: `live` (real money) or `sandbox` (test cards)
 *  - PADDLE_API_KEY: pdl_live_apikey_... or pdl_sdbx_apikey_..., with permission to write transactions. Never sent to the browser.
 *  - PADDLE_CLIENT_TOKEN: live_... or test_... (public, used by Paddle.js)
 *  - PADDLE_WEBHOOK_SECRET: pdl_ntfset_... of the notification destination
 * The sandbox stays off in production whatever the settings say: test card numbers are public, so
 * anyone could "buy" a course on the live site with one.
 * PADDLE_API_BASE replaces Paddle's API address, for tests only (ignored in production).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createPaddleIps } from './paddleIps.js';

const ENVIRONMENTS = {
  live: { api: 'https://api.paddle.com', key: 'pdl_live_', token: 'live_' },
  sandbox: { api: 'https://sandbox-api.paddle.com', key: 'pdl_sdbx_', token: 'test_' },
};

export class PaddleError extends Error {}

export function createPaddleClient({ env = process.env, fetcher = globalThis.fetch } = {}) {
  const key = String(env.PADDLE_API_KEY || '').trim();
  const clientToken = String(env.PADDLE_CLIENT_TOKEN || '').trim();
  const secret = String(env.PADDLE_WEBHOOK_SECRET || '').trim();
  const production = env.NODE_ENV === 'production';
  const environment = Object.hasOwn(ENVIRONMENTS, env.PADDLE_ENV || '') ? env.PADDLE_ENV : null;
  const expected = ENVIRONMENTS[environment];
  const enabled = Boolean(expected && key.startsWith(expected.key) && clientToken.startsWith(expected.token) && secret)
    && !(production && environment === 'sandbox');
  const api = String((!production && env.PADDLE_API_BASE) || expected?.api || '').replace(/\/+$/, '');
  // the sandbox is reached through a tunnel, which hides Paddle's address
  const fromPaddle = environment === 'live' ? createPaddleIps({ url: `${api}/ips`, fetcher }) : async () => true;

  return {
    enabled, environment, clientToken, secret, fromPaddle,
    /**
     * A one-time payment in US dollars. `lines`: [{ id, title, cents }]. The prices are written into the
     * transaction (no Paddle catalog), have no billing cycle, so nothing can renew, and include tax, so
     * the buyer pays exactly the price shown. Returns the transaction id.
     */
    async createTransaction({ lines, paymentId, label }) {
      const response = await fetcher(`${api}/transactions`, {
        method: 'POST',
        signal: AbortSignal.timeout(15_000),
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'paddle-version': '1' },
        body: JSON.stringify({
          collection_mode: 'automatic',
          currency_code: 'USD',
          custom_data: { payment_id: paymentId },
          items: lines.map(line => ({
            quantity: 1,
            price: {
              name: label, description: `${label}, one-time payment`, billing_cycle: null, tax_mode: 'internal',
              unit_price: { amount: String(line.cents), currency_code: 'USD' },
              quantity: { minimum: 1, maximum: 1 },
              custom_data: { item_id: line.id },
              product: { name: String(line.title).slice(0, 200), tax_category: 'standard' },
            },
          })),
        }),
      }).catch(error => { throw new PaddleError(`Paddle did not answer: ${error.message}`); });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.data?.id) throw new PaddleError(`Paddle answered ${response.status}: ${data?.error?.code || ''} ${data?.error?.detail || ''}`.trim());
      return data.data.id;
    },
  };
}

let shared = null;
/** The client for this server's settings (created on first use). */
export const paddleClient = () => (shared ||= createPaddleClient());

/**
 * Whether a webhook really comes from Paddle: "ts=1671552777;h1=<hex>", where h1 is the HMAC-SHA256 of
 * "ts:body" with the destination's secret. There may be several h1 while a secret is being replaced.
 * An old timestamp is refused, so a captured request cannot be sent again later.
 */
export function verifySignature(rawBody, header, secret, { now = Date.now(), toleranceMs = 60_000 } = {}) {
  if (!secret) return false;
  const parts = String(header || '').split(';').map(part => { const i = part.indexOf('='); return [part.slice(0, i).trim(), part.slice(i + 1).trim()]; });
  const ts = parts.find(([name]) => name === 'ts')?.[1] || '';
  if (!/^\d{1,12}$/.test(ts) || Math.abs(now - Number(ts) * 1000) > toleranceMs) return false;
  const expected = createHmac('sha256', secret).update(`${ts}:`).update(rawBody).digest();
  return parts.some(([name, value]) => name === 'h1' && /^[0-9a-f]{64}$/i.test(value) && timingSafeEqual(Buffer.from(value, 'hex'), expected));
}
