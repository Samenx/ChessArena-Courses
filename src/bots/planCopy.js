/*
 * The words on the Pricing page's three cards (Free, Pro, Premium), editable in Site settings → Pricing.
 * Each card has a short intro and a list of lines. Lines with a number (games a bot learns from, bots
 * per subscriber) are not text: they come from the limits, so they always match what the site does.
 * Text is kept per language (en, ar); a card the admin never changed uses the default wording, which
 * is translated like the rest of the site. Pure: shared by the server (validation) and the app.
 */
export const CARDS = ['free', 'pro', 'premium'];
export const LANGUAGES = ['en', 'ar'];
export const MAX_LINES = 8;
const MAX_TEXT = 200;

export const DEFAULT_COPY = Object.freeze({
  free: { intro: 'Everything you need to practise against one player.', items: ['1 bot', 'Unlimited games', 'Share with friends: they play your Fast bot free too', 'Game review with Stockfish 19'] },
  pro: { intro: 'Everything in Free, plus:', items: ['The closest imitation: traps, typical mistakes, time-trouble habits', 'Play In-depth bots shared with you', 'Update your bots with new games'] },
  premium: { intro: 'Everything in Pro, plus:', items: ['Every Chess Arena course included', 'Everything in Pro'] },
});

/** The lines with numbers, from the limits. Each: [text, params]. */
export const numberLines = L => ({
  free: [['Fast bots: built from the latest {n} games', { n: L.fastGames }], ['One Elodle game a day'], ['One strategy position a day']],
  pro: [['Up to {n} bots', { n: L.proBots ?? 3 }], ['In-depth bots: built from {n} games', { n: L.deepGames }], ['Unlimited Elodle games'], ['Unlimited strategy positions, with a positional rating']],
  premium: [['Up to {n} bots', { n: L.maxBots }], ['Master bots: up to {n} games analysed', { n: Number(L.masterGames).toLocaleString('en-US') }], ['Unlimited Elodle games'], ['Strategy positions: play them out as long as you like']],
});

const text = v => String(v ?? '').trim().slice(0, MAX_TEXT);
const both = v => ({ en: text(v?.en), ar: text(v?.ar) });

/** Keeps only well-formed custom text: { [card]: { intro: { en, ar }, items: [{ en, ar }] } }. */
export function normalizeCopy(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const card of CARDS) {
    const c = input[card];
    if (!c || typeof c !== 'object') continue;
    const items = (Array.isArray(c.items) ? c.items : []).map(both).filter(i => i.en || i.ar);
    if (items.length > MAX_LINES) throw new Error(`A card can have at most ${MAX_LINES} lines.`);
    out[card] = { intro: both(c.intro), items };
  }
  return out;
}

/**
 * The card's words in `language`: custom text when the admin wrote some (an empty Arabic line falls back
 * to the English one, translated if the site knows the phrase), else the default wording through `translate(text, params)`.
 */
export function cardText(copy, card, language, translate) {
  const custom = copy?.[card];
  const pick = v => v?.[language] || (v?.en ? translate(v.en) : '');
  if (!custom) return { intro: translate(DEFAULT_COPY[card].intro), items: DEFAULT_COPY[card].items.map(i => translate(i)), custom: false };
  return { intro: pick(custom.intro), items: custom.items.map(pick).filter(Boolean), custom: true };
}
