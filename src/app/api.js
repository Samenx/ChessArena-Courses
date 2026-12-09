import { t } from '../i18n.js';

/** JSON request helper: throws an Error carrying the server's message on failure. */
const timeZone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })();

/** Fired on window when a subscription starts now: course access and the cart change with it. */
export const PLAN_CHANGED = 'chessarena:plan-changed';

export async function api(url, { method = 'GET', body, signal } = {}) {
  const headers = { ...(timeZone ? { 'x-time-zone': timeZone } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) };
  const response = await fetch(url, {
    method,
    signal,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await response.json(); } catch { data = null; }
  if (!response.ok) {
    const error = new Error(t(data?.error || 'The request failed. Please try again.'));
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

export const enc = encodeURIComponent;

export async function uploadFile(file) {
  if (!file) return null;
  if (file.size > 25 * 1024 * 1024) throw new Error(t('Choose a file smaller than 25 MB.'));
  const form = new FormData();
  form.append('media', file);
  const response = await fetch('/api/media', { method: 'POST', body: form });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(t(data.error || 'Upload failed.'));
  return data;
}
