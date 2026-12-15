/**
 * Card payments on the website, through Paddle's checkout window. Only when the server says they are on
 * and never in the Android app, where Google Play's rules allow only Google Play.
 *
 * Paying here unlocks nothing by itself: Paddle tells the server, and this page waits for that.
 */
import { useSyncExternalStore } from 'react';
import { api } from '../app/api.js';
import { t } from '../i18n.js';
import { startPlayBilling, usePlay } from './playBilling.js';

const PADDLE_JS = 'https://cdn.paddle.com/paddle/v2/paddle.js';

let config = { enabled: false };
const listeners = new Set();
const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };

let started = null;
/** Asks the server once whether cards are on. In the Android app it does not even ask. */
export function startCardPayments() {
  return (started ||= (async () => {
    if ((await startPlayBilling()).inApp) return;
    try { config = await api('/api/paddle/config'); listeners.forEach(fn => fn()); } catch { /* stays off */ }
  })());
}

/** For React: whether to offer card payments here. */
export function useCards() {
  const { inApp } = usePlay();
  const { enabled } = useSyncExternalStore(subscribe, () => config, () => config);
  return enabled && !inApp;
}

let onEvent = null;
let loading = null;
/** Paddle.js from Paddle's own address (they do not allow hosting a copy), loaded on the first purchase. */
function loadScript() {
  return (loading ||= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = PADDLE_JS;
    script.onload = () => (window.Paddle ? resolve(window.Paddle) : reject(new Error('blocked')));
    script.onerror = () => reject(new Error('blocked'));
    document.head.append(script);
  }).catch(() => { loading = null; throw new Error(t('The card checkout could not be opened. Please try again.')); }));
}

let ready = false;
/** Starts Paddle.js, which allows it once per page. `customerId` (ctm_...) is for Paddle Retain; a first-time buyer has none. */
function startPaddle(Paddle, customerId) {
  const pwCustomer = customerId ? { id: customerId } : {};
  if (ready) return Paddle.Update({ pwCustomer });
  // Paddle.js is live unless told otherwise; only a test server ever says sandbox
  if (config.environment === 'sandbox') Paddle.Environment.set('sandbox');
  Paddle.Initialize({ token: config.clientToken, pwCustomer, eventCallback: event => onEvent?.(event) });
  ready = true;
}

/** Waits up to a minute for the server to hear from Paddle. Returns true once the purchase is unlocked. */
export async function waitForUnlock(transactionId, { tries = 30, pause = 2000, ask = api } = {}) {
  for (let i = 0; i < tries; i++) {
    const state = await ask(`/api/paddle/payments/${transactionId}`).then(data => data.state, () => 'open');
    if (state === 'granted') return true;
    if (state !== 'open') return false;
    await new Promise(resolve => setTimeout(resolve, pause));
  }
  return false;
}

/**
 * Opens the card checkout for `purchase`: { kind: 'course', promoCode } for the cart, or
 * { kind: 'pass', tier, planId, promoCode }. Resolves with { granted } after paying (false: paid, but
 * not unlocked yet), or null when the person closes the window without paying.
 */
export async function payByCard(purchase, { email, language = 'en' } = {}) {
  const [Paddle, { transactionId, customerId }] = await Promise.all([loadScript(), api('/api/paddle/checkout', { method: 'POST', body: purchase })]);
  startPaddle(Paddle, customerId);
  const paid = await new Promise(resolve => {
    onEvent = event => {
      if (event.name === 'checkout.completed') resolve(true);
      else if (event.name === 'checkout.closed') resolve(false);
    };
    Paddle.Checkout.open({
      transactionId,
      ...(email ? { customer: { email } } : {}),
      settings: { displayMode: 'overlay', locale: language, showAddDiscounts: false },
    });
  });
  onEvent = null;
  if (!paid) return null;
  const granted = await waitForUnlock(transactionId);
  if (granted) Paddle.Checkout.close();
  return { granted };
}
