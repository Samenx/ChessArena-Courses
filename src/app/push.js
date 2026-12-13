/**
 * Notifications on this device (Web Push). In the Android app, Chrome hands them to the app, so they
 * appear as Chess Arena's own and Android asks for the permission itself.
 */
import { api } from './api.js';
import { t } from '../i18n.js';

export const pushSupported = (win = globalThis.window) =>
  Boolean(win && 'Notification' in win && 'PushManager' in win && win.navigator && 'serviceWorker' in win.navigator);

/** 'granted' | 'denied' | 'default' | 'unsupported' */
export const notificationPermission = () => (pushSupported() ? Notification.permission : 'unsupported');

const bytes = base64 => {
  const text = atob(base64.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64.length / 4) * 4, '='));
  return Uint8Array.from(text, c => c.charCodeAt(0));
};
const sameKey = (a, b) => {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
};
const language = () => (document.documentElement.lang === 'ar' ? 'ar' : 'en');

async function registration() {
  const existing = await navigator.serviceWorker.getRegistration();
  return existing || navigator.serviceWorker.register('/sw.js');
}

/** This device's subscription, made (or renewed when the server's key changed) as needed. */
async function subscription(reg) {
  const { publicKey } = await api('/api/push/key');
  const key = bytes(publicKey);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options?.applicationServerKey, key)) { await sub.unsubscribe().catch(() => {}); sub = null; }
  return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

/**
 * Asks for permission (Android shows its own dialog in the app) and registers this device.
 * `daily`: also turn the daily reminder on or off. Returns the permission, and the settings when granted.
 */
export async function turnOnNotifications({ daily } = {}) {
  if (!pushSupported()) throw new Error(t('This device cannot show notifications.'));
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') return { permission };
  const reg = await registration();
  await navigator.serviceWorker.ready;
  const sub = await subscription(reg);
  const settings = await api('/api/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON(), language: language(), ...(typeof daily === 'boolean' ? { daily } : {}) } });
  return { permission, settings };
}

/** At start, when notifications are already allowed: keeps this device (and its language and time zone) on file. */
export async function refreshNotifications() {
  if (notificationPermission() !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return;
    const sub = await subscription(reg);
    await api('/api/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON(), language: language() } });
  } catch { /* tried again next time */ }
}

/** On sign-out: stop sending this account's notifications to this device. */
export async function forgetThisDevice() {
  try {
    if (!pushSupported()) return;
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (sub) await api('/api/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } });
  } catch { /* nothing to forget */ }
}

/** A notification from the page itself (Android only allows them through the service worker). */
export async function showNotice(title, { body = '', tag, url = '/' } = {}) {
  try {
    const reg = pushSupported() ? await navigator.serviceWorker.getRegistration() : null;
    if (reg) { await reg.showNotification(title, { body, tag, icon: '/icons/icon-192.png', dir: 'auto', data: { url } }); return; }
  } catch { /* fall back below */ }
  try { new Notification(title, { body, tag }); } catch { /* not allowed here */ }
}
