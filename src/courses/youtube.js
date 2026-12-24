/*
 * YouTube videos inside a lesson. Authors paste any normal YouTube link; the reader plays it
 * through youtube-nocookie.com, so no YouTube cookies are set until the student presses play.
 */
const ID = /^[A-Za-z0-9_-]{11}$/;

/** The 11-character video id of a YouTube link, or '' when the link is not a YouTube video. */
export function youtubeId(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { return ''; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  const parts = url.pathname.split('/').filter(Boolean);
  let id = '';
  if (host === 'youtu.be') id = parts[0] || '';
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (parts[0] === 'watch') id = url.searchParams.get('v') || '';
    else if (['embed', 'shorts', 'live', 'v'].includes(parts[0])) id = parts[1] || '';
  }
  return ID.test(id) ? id : '';
}

/** The privacy-friendly player address for a video id. */
export function youtubeEmbedUrl(id) {
  return ID.test(id) ? `https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1` : '';
}
