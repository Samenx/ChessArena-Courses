/*
 * Face avatars. An avatar is a small JSON object (one value per feature) drawn as SVG by Avatar.jsx.
 * Pure module, shared by the browser and the server (which validates what it stores).
 */

export const SKIN = ['#fbe2cf', '#f3caa8', '#e7b48c', '#d39a6b', '#b97d51', '#99603c', '#7a4629', '#5a321f'];
export const HAIR_COLORS = ['#1e1916', '#3a2a20', '#65432a', '#9a4f2c', '#c7833f', '#e2c27c', '#a7a29b', '#ece7de', '#3f6fd8', '#cf6a9f'];
export const EYE_COLORS = ['#4a2f1d', '#1f1a17', '#7b5a2e', '#4f7a43', '#3f72a8', '#7a8794'];
export const HEADWEAR_COLORS = ['#1f2a3a', '#2f6690', '#7a2e3a', '#3f6b4a', '#c9b79c', '#f1ede4', '#6b4f8a', '#d9a03f'];
export const SHIRT_COLORS = ['#2f6690', '#3f6b4a', '#7a2e3a', '#4b463d', '#c9b79c', '#e4dccd', '#d9a03f', '#6b4f8a'];
export const BACKGROUNDS = ['#e6dccb', '#d5e3ee', '#e3ead5', '#f0dcd6', '#e4dcef', '#f2e6c8', '#cfd8d3', '#3a3631'];

export const OPTIONS = {
  face: ['oval', 'round', 'square', 'long', 'heart'],
  hair: ['short', 'side', 'buzz', 'curly', 'wavy', 'afro', 'long', 'bob', 'bun', 'ponytail', 'mohawk', 'spiky', 'bald'],
  eyes: ['round', 'dots', 'smile', 'wide', 'sleepy', 'wink'],
  brows: ['natural', 'thick', 'thin', 'arched', 'flat', 'angry'],
  nose: ['button', 'small', 'round', 'long', 'wide'],
  mouth: ['smile', 'grin', 'neutral', 'smirk', 'open', 'serious'],
  beard: ['none', 'stubble', 'mustache', 'goatee', 'short', 'full'],
  glasses: ['none', 'round', 'square', 'aviator', 'sunglasses'],
  headwear: ['none', 'hijab', 'shemagh', 'cap', 'beanie'],
  extras: ['none', 'freckles', 'blush', 'mole'],
};

const COLOR_FIELDS = { skin: SKIN, hairColor: HAIR_COLORS, eyeColor: EYE_COLORS, headwearColor: HEADWEAR_COLORS, shirt: SHIRT_COLORS, background: BACKGROUNDS };

export const DEFAULT_AVATAR = {
  face: 'oval', skin: 2, hair: 'short', hairColor: 1, eyes: 'round', eyeColor: 0, brows: 'natural', nose: 'button',
  mouth: 'smile', beard: 'none', glasses: 'none', headwear: 'none', headwearColor: 0, extras: 'none', shirt: 0, background: 0,
};

/** Keep only known values; anything missing or unknown falls back to the default. */
export function normalizeAvatar(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const out = {};
  for (const [key, list] of Object.entries(OPTIONS)) out[key] = list.includes(input[key]) ? input[key] : DEFAULT_AVATAR[key];
  for (const [key, list] of Object.entries(COLOR_FIELDS)) {
    const n = Number(input[key]);
    out[key] = Number.isInteger(n) && n >= 0 && n < list.length ? n : DEFAULT_AVATAR[key];
  }
  return out;
}

function hash(text) {
  let h = 2166136261;
  for (const ch of String(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** A pleasant random avatar. With a seed (a user or bot id) it is always the same face. */
export function randomAvatar(seed = Math.random().toString(36)) {
  let h = hash(seed);
  const next = n => { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; h ^= h >>> 13; return h % n; };
  const pick = list => list[next(list.length)];
  const hair = pick(OPTIONS.hair.filter(x => x !== 'mohawk' && x !== 'spiky'));
  return normalizeAvatar({
    face: pick(OPTIONS.face), skin: next(SKIN.length), hair, hairColor: next(7), eyes: pick(['round', 'dots', 'round', 'smile']),
    eyeColor: next(EYE_COLORS.length), brows: pick(['natural', 'thick', 'thin', 'arched', 'flat']), nose: pick(OPTIONS.nose),
    mouth: pick(['smile', 'grin', 'neutral', 'smirk', 'smile']), beard: next(4) === 0 ? pick(['stubble', 'mustache', 'goatee', 'short', 'full']) : 'none',
    glasses: next(5) === 0 ? pick(['round', 'square', 'aviator']) : 'none', headwear: 'none', headwearColor: next(HEADWEAR_COLORS.length),
    extras: next(6) === 0 ? pick(['freckles', 'blush']) : 'none', shirt: next(SHIRT_COLORS.length), background: next(7),
  });
}

/** The avatar to draw: the saved one, or the stable generated face for that id. */
export const avatarFor = (saved, seed) => normalizeAvatar(saved) || randomAvatar(seed || 'guest');

/** Darken (amount > 0) or lighten (amount < 0) a hex colour. */
export function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const ch = s => {
    const v = (n >> s) & 255;
    return Math.round(amount > 0 ? v * (1 - amount) : v + (255 - v) * -amount);
  };
  return `#${[16, 8, 0].map(s => ch(s).toString(16).padStart(2, '0')).join('')}`;
}
