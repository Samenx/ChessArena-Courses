/**
 * Google Play billing inside the Android app (a Trusted Web Activity). Chrome there offers the
 * Digital Goods API, which reads prices and owned purchases from Google Play, and the Payment
 * Request API, which opens the Play purchase sheet. Neither exists in a normal browser, so the
 * website keeps its own checkout.
 *
 * Google Play's rule: inside the app, digital things are bought only through Google Play. So when
 * `inApp` is true the WhatsApp checkout, the cart and promo codes are hidden.
 */
import { useSyncExternalStore } from 'react';
import { api } from '../app/api.js';

export const PLAY_BILLING = 'https://play.google.com/billing';

let state = { checked: false, inApp: false, enabled: false, problem: '', courses: new Map(), passes: [], prices: new Map() };
const listeners = new Set();
const set = next => { state = { ...state, ...next }; listeners.forEach(fn => fn()); };
const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };

/** The Play billing service, or null outside the app (or when Google Play does not answer). */
let service = null;
let serviceProblem = '';
async function getService(win = globalThis.window) {
  if (!win || typeof win.getDigitalGoodsService !== 'function') { serviceProblem = 'no-digital-goods'; return null; }
  try { return await win.getDigitalGoodsService(PLAY_BILLING); }
  catch (error) { serviceProblem = `play: ${error?.message || error?.name || 'unavailable'}`.slice(0, 120); return null; }
}

// renamed: a mark left by the older, looser check (any ?source=app visit) is not trusted
const APP_FLAG = 'chessarena-play-app-2';
const APP_REFERRER = /^android-app:\/\/games\.chessarenas\.app(\/|$)/; // the package in android/twa-manifest.json

// sessionStorage belongs to one tab, so the mark never reaches Chrome (localStorage and cookies are
// shared between the app and Chrome on the same phone, so they are never used for this)
const sessionStore = win => { try { return win.sessionStorage || null; } catch { return null; } };
const remember = win => { try { sessionStore(win)?.setItem(APP_FLAG, '1'); } catch { /* storage blocked */ } };

/**
 * The app and the website are told apart by two proofs only, which Chrome cannot fake:
 *  1. Chrome opened the page for our Android app: the first page has the referrer
 *     android-app://games.chessarenas.app (checked here), or
 *  2. Google Play billing works on the page, which happens only inside our app installed from
 *     Google Play (checked in startPlayBilling).
 * Either one is remembered for the rest of the visit in this tab. Nothing else counts: not the
 * address (?source=app), not a home-screen shortcut of the website, not a link opened from another
 * app (WhatsApp, Gmail… have their own android-app referrer).
 */
export function openedFromApp(win = globalThis.window) {
  if (!win) return false;
  try { if (sessionStore(win)?.getItem(APP_FLAG) === '1') return true; } catch { /* storage blocked */ }
  const fromApp = APP_REFERRER.test(String(win.document?.referrer || ''));
  if (fromApp) remember(win);
  return fromApp;
}

// known from the very first screen when Chrome says our app opened the page, so the website's
// checkout never flashes in the app while Google Play is being asked
if (openedFromApp()) state = { ...state, inApp: true };

/** A Google price ({ currency, value }) written the reader's way. */
export function playPriceLabel(price, language = 'en') {
  if (!price) return '';
  try { return new Intl.NumberFormat(language === 'ar' ? 'ar' : 'en', { style: 'currency', currency: price.currency }).format(Number(price.value)); }
  catch { return `${price.value} ${price.currency}`; }
}

/**
 * Checks once whether this is the Play app; if so loads which courses and passes are sold, and
 * their prices from Google. Safe to call more than once.
 */
let started = null;
export function startPlayBilling(win = globalThis.window) {
  return (started ||= (async () => {
    const fromApp = openedFromApp(win);
    // proof 2: Google Play billing answers only inside our app from Google Play
    service = await getService(win);
    if (service && !fromApp) remember(win);
    // the app without Google Play billing: still the app (no website checkout), but nothing for sale
    if (!service) { set({ checked: true, inApp: fromApp, enabled: false, problem: fromApp ? serviceProblem : '' }); return state; }
    set({ inApp: true });
    try {
      const config = await api('/api/play/config');
      if (!config.enabled) { set({ checked: true, enabled: false }); return state; }
      const courses = new Map((config.courses || []).map(c => [c.bookId, c.productId]));
      const ids = [...new Set([...courses.values(), ...(config.passes || []).map(p => p.productId)])];
      const details = ids.length ? await service.getDetails(ids).catch(() => []) : [];
      // only what Google actually sells (a product missing in the Play Console has no details)
      set({ checked: true, enabled: true, courses, passes: config.passes || [], prices: new Map(details.map(d => [d.itemId, d.price])) });
    } catch { set({ checked: true, enabled: false }); }
    return state;
  })());
}

/** For React: { checked, inApp, enabled, courses, passes, prices }. */
export const usePlay = () => useSyncExternalStore(subscribe, () => state, () => state);
export const playState = () => state;

/** The product id and Google price for a course, or null when it is not sold in the app. */
export function coursePlayOffer(bookId, s = state) {
  const productId = s.courses.get(bookId);
  const price = productId && s.prices.get(productId);
  return price ? { productId, price } : null;
}

/** The pass for a tier and plan, or null. */
export function passPlayOffer(tier, planId, s = state) {
  const pass = s.passes.find(p => p.tier === tier && p.planId === planId);
  const price = pass && s.prices.get(pass.productId);
  return price ? { productId: pass.productId, price } : null;
}

/** The lowest Google price among a tier's passes (for "from {price}"), or null. */
export function cheapestPass(tier, s = state) {
  const prices = s.passes.filter(p => p.tier === tier).map(p => s.prices.get(p.productId)).filter(Boolean);
  return prices.sort((a, b) => Number(a.value) - Number(b.value))[0] || null;
}

/**
 * Opens the Google Play purchase sheet, then has the server check and grant the purchase.
 * Resolves with the server's answer; rejects with { cancelled: true } when the person closes the sheet.
 */
export async function buyWithPlay({ productId, price }, Request = globalThis.PaymentRequest) {
  if (!service || !Request) throw new Error('Google Play is not available here.');
  const request = new Request([{ supportedMethods: PLAY_BILLING, data: { sku: productId } }], { total: { label: 'Total', amount: { currency: price?.currency || 'USD', value: '0' } } });
  let response;
  try { response = await request.show(); }
  catch (error) { throw Object.assign(new Error('The purchase was cancelled.'), { cancelled: error?.name === 'AbortError' }); }
  try {
    const result = await api('/api/play/verify', { method: 'POST', body: { productId, purchaseToken: response.details?.purchaseToken, price } });
    await response.complete('success').catch(() => {});
    return result;
  } catch (error) {
    await response.complete('fail').catch(() => {});
    throw error;
  }
}

/**
 * When the app opens: anything Google says this person owns that the server has not recorded yet
 * (for example the app closed right after paying) is sent again. Returns how many were granted.
 */
export async function restorePlayPurchases() {
  if (!service) return 0;
  let granted = 0;
  for (const purchase of await service.listPurchases().catch(() => [])) {
    try {
      const result = await api('/api/play/verify', { method: 'POST', body: { productId: purchase.itemId, purchaseToken: purchase.purchaseToken } });
      if (result?.granted && !result.already) granted++;
    } catch { /* another account's purchase, or not ours: nothing to do */ }
  }
  return granted;
}

/** For tests: start over. */
export function resetPlayBilling() { started = null; service = null; /* tests: inApp starts false */ serviceProblem = ''; set({ checked: false, inApp: false, enabled: false, problem: '', courses: new Map(), passes: [], prices: new Map() }); }
