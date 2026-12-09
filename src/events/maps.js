/**
 * Event locations on Google Maps without an API key. The organizer pastes a Google Maps link (or
 * just types the address); we keep a plain search query ("31.95,35.91" or "Amman Chess Club") and
 * build the embed and directions links from it.
 */

const GOOGLE_HOST = /(^|\.)google\.[a-z.]{2,8}$/i;
const SHORT_HOST = /^(maps\.app\.goo\.gl|goo\.gl)$/i;

/** True for a maps.app.goo.gl style link, which only the server can expand (it redirects). */
export function isShortMapLink(input) {
  try {
    const url = new URL(String(input).trim());
    return url.protocol === 'https:' && SHORT_HOST.test(url.hostname);
  } catch { return false; }
}

function isUrl(text) { return /^[a-z]+:\/\//i.test(text); }

/**
 * The search query a map should show for what the organizer typed. Returns '' when the input is
 * empty, null when it is a link we can't use (another site, or a short link not yet expanded).
 */
export function mapQuery(input) {
  const text = String(input ?? '').trim();
  if (!text) return '';
  if (!isUrl(text)) return text.length <= 300 ? text.replace(/\s+/g, ' ') : null;
  let url;
  try { url = new URL(text); } catch { return null; }
  if (url.protocol !== 'https:' || !GOOGLE_HOST.test(url.hostname)) return null;
  const path = decodeURIComponent(url.pathname.replace(/\+/g, ' '));
  const coords = /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/.exec(path);
  const place = /\/maps\/place\/([^/]+)/.exec(path);
  const param = url.searchParams.get('q') || url.searchParams.get('query') || url.searchParams.get('destination') || url.searchParams.get('ll');
  // A /place/ link names the place; with coordinates as well, the coordinates pin it exactly.
  const pin = /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(text);
  if (pin) return `${pin[1]},${pin[2]}`;
  if (place && place[1].trim()) return place[1].trim().slice(0, 300);
  if (param && param.trim()) return param.trim().slice(0, 300);
  if (coords) return `${coords[1]},${coords[2]}`;
  return null;
}

export function mapEmbedUrl(query) {
  return query ? `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=15&output=embed` : '';
}

export function directionsUrl(query) {
  return query ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}` : '';
}
