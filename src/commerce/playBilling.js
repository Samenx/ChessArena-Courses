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

const APP_FLAG = 'chessarena-play-app';
/**
 * Whether the page was opened by our Android app from Google Play: it starts at /?source=app, and
 * Chrome gives it an android-app://games.chessarenas.app referrer (the package in
 * android/twa-manifest.json). A link opened from any other app
 * (WhatsApp, Gmail…) is a normal Chrome visit. Remembered for the visit, as the address changes
 * while people browse. The app counts as the app even when Google Play billing fails to start, so
 * it never shows the website's checkout.
 */
export function openedFromApp(win = globalThis.window) {
  if (!win) return false;
  let store = null;
  try { store = win.sessionStorage || null; } catch { store = null; }
  try { if (store?.getItem(APP_FLAG) === '1') return true; } catch { /* storage blocked */ }
  const search = String(win.location?.search || '');
  const referrer = String(win.document?.referrer || '');
  const fromApp = /[?&]source=app(&|$)/.test(search) || /^android-app:\/\/games\.chessarenas\.app(\/|$)/.test(referrer);
  if (fromApp) try { store?.setItem(APP_FLAG, '1'); } catch { /* storage blocked */ }
  return fromApp;
}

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
    // only our Play app pays with Google Play; normal Chrome keeps the card checkout, even where
    // Chrome itself offers the Play billing service
    service = fromApp ? await getService(win) : null;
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
export function resetPlayBilling() { started = null; service = null; serviceProblem = ''; set({ checked: false, inApp: false, enabled: false, problem: '', courses: new Map(), passes: [], prices: new Map() }); }
