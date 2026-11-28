import { t } from '../i18n.js';
/*
 * Editable book covers. A design is a background plus absolutely positioned layers.
 * Positions and sizes are percentages of the cover width/height, so one design renders
 * identically at thumbnail and full size. Text may use {title}, {author}, {category}, {level}.
 */
export const COVER_TONES = {
  Openings: '#2f4a3a',
  Middlegame: '#5b2c28',
  Tactics: '#24384f',
  Strategy: '#3c4150',
  Endgames: '#57442f',
};
export const COVER_GLYPHS = { Openings: '♞', Middlegame: '♛', Tactics: '♝', Strategy: '♜', Endgames: '♚' };
const CREAM = '#efe6d2';
const HEX = /^#[0-9a-f]{6}$/i;
const MAX_LAYERS = 30;

export function defaultCoverDesign(book = {}) {
  return {
    version: 1,
    background: COVER_TONES[book.category] || '#3d3a35',
    backgroundImage: '',
    frame: true,
    layers: [
      { id: 'kicker', type: 'text', text: '{category}', x: 12, y: 9, w: 76, size: 4.3, font: 'sans', weight: 600, color: CREAM, align: 'start', upper: true, italic: false, opacity: 0.75 },
      { id: 'title', type: 'text', text: '{title}', x: 12, y: 15.5, w: 76, size: 8.4, font: 'serif', weight: 600, color: CREAM, align: 'start', upper: false, italic: false, opacity: 1 },
      { id: 'glyph', type: 'text', text: COVER_GLYPHS[book.category] || '♞', x: 12, y: 70, w: 30, size: 18, font: 'serif', weight: 400, color: CREAM, align: 'start', upper: false, italic: false, opacity: 0.9 },
      { id: 'author', type: 'text', text: '{author}', x: 12, y: 87, w: 76, size: 4.3, font: 'sans', weight: 500, color: CREAM, align: 'start', upper: true, italic: false, opacity: 0.8 },
    ],
  };
}

export function resolveCoverText(text, book = {}) {
  return String(text || '')
    .replaceAll('{title}', book.title || 'Untitled book')
    .replaceAll('{author}', book.author || '')
    .replaceAll('{category}', t(book.category || ''))
    .replaceAll('{level}', t(book.level || ''));
}

function num(value, label, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`Cover ${label} must be between ${min} and ${max}.`);
  return Math.round(n * 100) / 100;
}
function mediaUrl(value, label) {
  const url = typeof value === 'string' ? value.trim() : '';
  if (url.length > 2000 || (url && !url.startsWith('/media/') && !/^https:\/\//i.test(url))) throw new Error(`Cover ${label} must be an uploaded file or an HTTPS link.`);
  return url;
}

/** Validate a cover design from the editor. `null` means "use the default typeset cover". */
export function normalizeCoverDesign(input) {
  if (input === null || input === undefined) return null;
  if (typeof input !== 'object' || Array.isArray(input)) throw new Error('Cover design must be an object.');
  if (!HEX.test(input.background || '')) throw new Error('Cover background must be a six-digit hex colour.');
  if (!Array.isArray(input.layers) || input.layers.length > MAX_LAYERS) throw new Error(`A cover can have at most ${MAX_LAYERS} layers.`);
  const ids = new Set();
  const layers = input.layers.map((layer, index) => {
    if (!layer || typeof layer !== 'object') throw new Error(`Cover layer ${index + 1} is invalid.`);
    const id = String(layer.id || '').slice(0, 60);
    if (!id || ids.has(id)) throw new Error('Every cover layer needs a unique id.');
    ids.add(id);
    const base = {
      id,
      type: layer.type === 'image' ? 'image' : 'text',
      x: num(layer.x, 'position', -50, 150),
      y: num(layer.y, 'position', -50, 150),
      w: num(layer.w, 'width', 2, 150),
      opacity: num(layer.opacity ?? 1, 'opacity', 0.05, 1),
    };
    if (base.type === 'image') return { ...base, url: mediaUrl(layer.url, 'image') };
    if (typeof layer.text !== 'string' || layer.text.length > 300) throw new Error('Cover text must be at most 300 characters.');
    if (!HEX.test(layer.color || '')) throw new Error('Cover text colour must be a six-digit hex colour.');
    return {
      ...base,
      text: layer.text,
      size: num(layer.size, 'text size', 1, 40),
      font: layer.font === 'sans' ? 'sans' : 'serif',
      weight: [400, 500, 600, 700].includes(Number(layer.weight)) ? Number(layer.weight) : 400,
      color: layer.color.toLowerCase(),
      align: ['start', 'center', 'end'].includes(layer.align) ? layer.align : 'start',
      upper: layer.upper === true,
      italic: layer.italic === true,
    };
  });
  return {
    version: 1,
    background: input.background.toLowerCase(),
    backgroundImage: mediaUrl(input.backgroundImage, 'background image'),
    frame: input.frame !== false,
    layers,
  };
}
