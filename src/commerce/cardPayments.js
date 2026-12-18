/**
 * Card payments on the website, on Polar's checkout page: the buyer goes there and comes back.
 * Only when the server says they are on and never in the Android app, where Google Play's rules allow only
 * Google Play.
 *
 * Coming back unlocks nothing by itself: Polar tells the server, and this page waits for that.
 */
import { useSyncExternalStore } from 'react';
import { api } from '../app/api.js';
import { startPlayBilling, usePlay } from './playBilling.js';

let config = { enabled: false };
const listeners = new Set();
const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };

let started = null;
/** Asks the server once whether cards are on. In the Android app it does not even ask. */
export function startCardPayments() {
  return (started ||= (async () => {
    if ((await startPlayBilling()).inApp) return;
    try { config = await api('/api/card/config'); listeners.forEach(fn => fn()); } catch { /* stays off */ }
  })());
}

/** For React: whether to offer card payments here. */
export function useCards() {
  const { inApp } = usePlay();
  const { enabled } = useSyncExternalStore(subscribe, () => config, () => config);
  return enabled && !inApp;
}

/**
 * Sends the buyer to the card checkout for `purchase`: { kind: 'course', promoCode, language } for the
 * cart, or { kind: 'pass', tier, planId, promoCode, language }. The page is left, so this only returns if
 * the buyer comes back with the browser's Back button.
 */
export async function payByCard(purchase, { ask = api, page = window } = {}) {
  const { url } = await ask('/api/card/checkout', { method: 'POST', body: purchase });
  const back = new Promise(resolve => page.addEventListener('pageshow', resolve, { once: true }));
  page.location.assign(url);
  await back;
}

/**
 * What the address says after the checkout page sent the buyer back: { id, failed }, or null. Polar adds
 * `status` (and the buyer's email, which the caller clears from the address).
 */
export function readCardReturn(search) {
  const id = /[?&]card=([0-9a-f-]{36})(?![0-9a-f-])/i.exec(search)?.[1];
  if (!id) return null;
  return { id, failed: /[?&]status=(failed|cancelled|expired)(&|$)/.test(search) };
}

/** Waits up to a minute for the server to hear from Polar. Resolves with { granted, kind }. */
export async function waitForUnlock(id, { tries = 30, pause = 2000, ask = api } = {}) {
  let kind = null;
  for (let i = 0; i < tries; i++) {
    const payment = await ask(`/api/card/payments/${id}`).catch(() => null);
    kind = payment?.kind || kind;
    if (payment?.state === 'granted') return { granted: true, kind };
    if (payment && payment.state !== 'open') break;
    await new Promise(resolve => setTimeout(resolve, pause));
  }
  return { granted: false, kind };
}
