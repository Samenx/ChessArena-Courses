/**
 * Polar, for card payments on the website. Polar is the seller of record: it takes the card, handles the
 * taxes and pays the site.
 *
 * Settings (all four are needed, and they must belong to the same environment of the Polar account):
 *  - POLAR_ENVIRONMENT: `production` (real money) or `sandbox` (test cards)
 *  - POLAR_ACCESS_TOKEN: polar_oat_..., an organization token that may write checkouts. Never sent to the browser.
 *  - POLAR_WEBHOOK_SECRET: whsec_..., the signing secret of the webhook endpoint
 *  - POLAR_PRODUCT_COURSES, POLAR_PRODUCT_PASSES: the ids of the two "pay what you want" products everything is
 *    sold as, which lets this server set the price of each checkout.
 * `node scripts/polar-setup.mjs` creates the products and the webhook.
 * The sandbox stays off in production whatever the settings say: its test card is public, so anyone could
 * "buy" a course on the live site with it.
 * POLAR_API_BASE replaces Polar's API address, for tests only (ignored in production).
 */
import { Webhook } from 'standardwebhooks';

const ENVIRONMENTS = { production: 'https://api.polar.sh', sandbox: 'https://sandbox-api.polar.sh' };

export class PolarError extends Error {}

export function createPolarClient({ env = process.env, fetcher = globalThis.fetch } = {}) {
  const setting = name => String(env[name] || '').trim();
  const token = setting('POLAR_ACCESS_TOKEN');
  const secret = setting('POLAR_WEBHOOK_SECRET');
  const products = { course: setting('POLAR_PRODUCT_COURSES'), pass: setting('POLAR_PRODUCT_PASSES') };
  const sellsProduction = env.NODE_ENV === 'production';
  const environment = Object.hasOwn(ENVIRONMENTS, setting('POLAR_ENVIRONMENT')) ? setting('POLAR_ENVIRONMENT') : null;
  const enabled = Boolean(environment && token && secret && products.course && products.pass) && !(sellsProduction && environment === 'sandbox');
  const api = String((!sellsProduction && env.POLAR_API_BASE) || ENVIRONMENTS[environment] || '').replace(/\/+$/, '');

  async function request(path, options = {}) {
    const response = await fetcher(`${api}${path}`, {
      ...options,
      signal: AbortSignal.timeout(15_000),
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    }).catch(error => { throw new PolarError(`Polar did not answer: ${error.message}`); });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new PolarError(`Polar answered ${response.status}: ${typeof data?.detail === 'string' ? data.detail : data?.error || ''}`.trim()), { status: response.status });
    return data;
  }

  // Secrets made after 8 September 2026 use Standard Webhooks as they are; older ones use the whole text as the key.
  const verifiers = secret ? [secret, Buffer.from(secret).toString('base64')].map(key => { try { return new Webhook(key); } catch { return null; } }).filter(Boolean) : [];

  return {
    enabled, environment,
    /**
     * A one-time payment of `cents` US dollars for a 'course' order or a 'pass'. Resolves with Polar's
     * { id, url }, where `url` is the page to send the buyer to.
     */
    async createCheckout({ kind, cents, reference, email, name, language, successUrl, returnUrl }) {
      const data = await request('/v1/checkouts/', {
        method: 'POST',
        body: JSON.stringify({
          products: [products[kind]], amount: cents, currency: 'usd',
          customer_email: email, customer_name: name, locale: language === 'ar' ? 'ar' : 'en',
          allow_discount_codes: false, metadata: { reference },
          success_url: successUrl, return_url: returnUrl,
        }),
      });
      if (!data.id || !data.url) throw new PolarError('Polar answered without a checkout page.');
      return { id: data.id, url: data.url };
    },
    /** The checkout an order was paid in, or null when Polar does not know the order. */
    async checkoutOfOrder(orderId) {
      try { return (await request(`/v1/orders/${encodeURIComponent(orderId)}`)).checkout_id || null; }
      catch (error) { if (error.status === 404 || error.status === 422) return null; throw error; }
    },
    /** The event in a webhook (its raw bytes), or null unless Polar signed it within the last five minutes. */
    readWebhook(raw, headers) {
      for (const verifier of verifiers) { try { return verifier.verify(raw, headers); } catch { /* try the other key */ } }
      return null;
    },
  };
}

let shared = null;
/** The client for this server's settings (created on first use). */
export const polarClient = () => (shared ||= createPolarClient());
