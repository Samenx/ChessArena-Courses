/** JSON request helper: throws an Error carrying the server's message on failure. */
export async function api(url, { method = 'GET', body, signal } = {}) {
  const response = await fetch(url, {
    method,
    signal,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await response.json(); } catch { data = null; }
  if (!response.ok) throw new Error(data?.error || `Request failed (${response.status}).`);
  return data;
}

export const enc = encodeURIComponent;

export async function uploadFile(file) {
  if (!file) return null;
  if (file.size > 25 * 1024 * 1024) throw new Error('Choose a file smaller than 25 MB.');
  const form = new FormData();
  form.append('media', file);
  const response = await fetch('/api/media', { method: 'POST', body: form });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Upload failed.');
  return data;
}
