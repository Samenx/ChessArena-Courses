/*
 * Images and videos inside an explanation step, placed like in a word processor.
 * A picture sits at an exact point in the text, marked by a token such as [[img:pic1]].
 * Its wrapping decides how the text flows around it:
 *   inline      — in line with text: sits inside the sentence like a large character
 *   wrap-start  — square wrapping, picture on the left (right in Arabic), text flows beside it
 *   wrap-end    — square wrapping, picture on the other side
 *   break       — top and bottom: the picture gets its own line, text continues below
 * Pictures whose token is not in the text (older content) fall back to 'above' / 'below'.
 *   { id, kind: 'image'|'video', url, alt, caption, layout, width: 5–100 (% of the text column),
 *     align: 'start'|'center'|'end' (for 'break'), radius: 0–40, border, shadow,
 *     autoplay, loop, muted, controls (videos) }
 */
export const MEDIA_LAYOUTS = {
  inline: 'In line with text',
  'wrap-start': 'Square — picture left, text right',
  'wrap-end': 'Square — picture right, text left',
  break: 'Top and bottom',
};
const LEGACY_LAYOUTS = { above: 'Above the text', below: 'Below the text' };
export const MAX_STEP_MEDIA = 12;
export const MEDIA_TOKEN = /\[\[img:([A-Za-z0-9_-]{1,60})\]\]/g;

export const mediaToken = id => `[[img:${id}]]`;

/** Ids of the pictures placed in a text, in reading order. */
export function placedMediaIds(text) {
  return [...String(text || '').matchAll(MEDIA_TOKEN)].map(match => match[1]);
}

/** A short id that is not used yet in this step ("pic1", "pic2", …). */
export function nextMediaId(media = []) {
  const used = new Set(media.map(item => item.id));
  let n = media.length + 1;
  while (used.has(`pic${n}`)) n += 1;
  return `pic${n}`;
}

/** Insert text at a cursor position, on its own line when the picture breaks the text. */
export function insertAt(text, position, insert) {
  const source = String(text || '');
  const at = Math.max(0, Math.min(source.length, Number.isInteger(position) ? position : source.length));
  return { text: source.slice(0, at) + insert + source.slice(at), cursor: at + insert.length };
}

export function removeToken(text, id) {
  return String(text || '').split(mediaToken(id)).join('').replace(/[ \t]{2,}/g, ' ');
}

export function createStepMedia(id, kind, url) {
  return {
    id, kind: kind === 'video' ? 'video' : 'image', url, alt: '', caption: '',
    layout: 'wrap-start', width: 40, align: 'center', radius: 6, border: false, shadow: false,
    autoplay: false, loop: false, muted: false, controls: true,
  };
}

function bounded(value, min, max, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}

/** Validate and fill the media list of one step. Throws on unsafe input. */
export function normalizeStepMedia(list) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) throw new Error('Step media must be a list.');
  if (list.length > MAX_STEP_MEDIA) throw new Error(`A step can hold at most ${MAX_STEP_MEDIA} pictures.`);
  return list.map((item, index) => {
    if (!item || typeof item !== 'object') throw new Error(`Picture ${index + 1} is invalid.`);
    const url = typeof item.url === 'string' ? item.url.trim() : '';
    if (url.length > 2000 || (url && !url.startsWith('/media/') && !/^https:\/\//i.test(url))) throw new Error(`Picture ${index + 1} must be an uploaded file or an HTTPS link.`);
    if (item.kind === 'video' && !url.startsWith('/media/')) throw new Error('Videos go on YouTube: add the video as a YouTube link.');
    const text = (value, max) => String(value ?? '').slice(0, max);
    const id = String(item.id || `pic${index + 1}`).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60) || `pic${index + 1}`;
    return {
      id,
      kind: item.kind === 'video' ? 'video' : 'image',
      url,
      alt: text(item.alt, 300),
      caption: text(item.caption, 500),
      layout: Object.hasOwn(MEDIA_LAYOUTS, item.layout) || Object.hasOwn(LEGACY_LAYOUTS, item.layout) ? item.layout : 'wrap-start',
      width: bounded(item.width, 5, 100, 40),
      align: ['start', 'center', 'end'].includes(item.align) ? item.align : 'center',
      radius: bounded(item.radius, 0, 40, 6),
      border: item.border === true,
      shadow: item.shadow === true,
      autoplay: item.autoplay === true,
      loop: item.loop === true,
      muted: item.muted === true || item.autoplay === true,
      controls: item.controls !== false,
    };
  });
}

/** Inline style for one placed picture (shared by the reader and the editor preview). */
export function stepMediaStyle(item) {
  const style = { width: `${item.width}%` };
  if (item.layout === 'wrap-start' || item.layout === 'wrap-end') {
    style.float = item.layout === 'wrap-start' ? 'inline-start' : 'inline-end';
    style.marginInlineEnd = item.layout === 'wrap-start' ? '1em' : 0;
    style.marginInlineStart = item.layout === 'wrap-end' ? '1em' : 0;
  } else if (item.layout === 'inline') {
    style.display = 'inline-block';
    style.verticalAlign = 'middle';
    style.marginInline = '0.25em';
  } else {
    style.display = 'block';
    style.marginInlineStart = item.align === 'start' ? 0 : 'auto';
    style.marginInlineEnd = item.align === 'end' ? 0 : 'auto';
  }
  return style;
}
