// Fonts an admin can pick for the home hero headline (Site settings → Home page → Hero).
// `google` is the Google Fonts family spec; fonts already in index.html (Noto Sans Arabic among them) have none and need no extra request.

export const HERO_FONTS = {
  default: { name: 'Default' },
  baskerville: { name: 'Libre Baskerville', stack: "'Libre Baskerville', Georgia, serif" },
  caslon: { name: 'Libre Caslon Display', stack: "'Libre Caslon Display', Georgia, serif" },
  playfair: { name: 'Playfair Display', stack: "'Playfair Display', Georgia, serif", google: 'Playfair+Display:wght@400;700' },
  garamond: { name: 'EB Garamond', stack: "'EB Garamond', Georgia, serif", google: 'EB+Garamond:wght@400;500' },
  cormorant: { name: 'Cormorant Garamond', stack: "'Cormorant Garamond', Georgia, serif", google: 'Cormorant+Garamond:wght@500;600', weight: 500 },
  dmserif: { name: 'DM Serif Display', stack: "'DM Serif Display', Georgia, serif", google: 'DM+Serif+Display' },
  fraunces: { name: 'Fraunces', stack: "'Fraunces', Georgia, serif", google: 'Fraunces:opsz,wght@9..144,400' },
  plex: { name: 'IBM Plex Sans', stack: "'IBM Plex Sans', system-ui, sans-serif", weight: 500 },
  manrope: { name: 'Manrope', stack: "'Manrope', system-ui, sans-serif", google: 'Manrope:wght@500;700', weight: 500 },
  grotesk: { name: 'Space Grotesk', stack: "'Space Grotesk', system-ui, sans-serif", google: 'Space+Grotesk:wght@500;700', weight: 500 },
};

export const HERO_FONTS_AR = {
  default: { name: 'Default' },
  notosans: { name: 'Noto Sans Arabic', stack: "'Noto Sans Arabic', sans-serif", weight: 600 },
  amiri: { name: 'Amiri', stack: "'Amiri', 'Noto Sans Arabic', serif", google: 'Amiri:wght@400;700' },
  naskh: { name: 'Noto Naskh Arabic', stack: "'Noto Naskh Arabic', 'Noto Sans Arabic', serif", google: 'Noto+Naskh+Arabic:wght@400;600' },
  messiri: { name: 'El Messiri', stack: "'El Messiri', 'Noto Sans Arabic', sans-serif", google: 'El+Messiri:wght@400;500', weight: 500 },
  reemkufi: { name: 'Reem Kufi', stack: "'Reem Kufi', 'Noto Sans Arabic', sans-serif", google: 'Reem+Kufi:wght@400;500' },
  ruqaa: { name: 'Aref Ruqaa', stack: "'Aref Ruqaa', 'Noto Sans Arabic', serif", google: 'Aref+Ruqaa' },
  cairo: { name: 'Cairo', stack: "'Cairo', 'Noto Sans Arabic', sans-serif", google: 'Cairo:wght@400;600' },
  plexar: { name: 'IBM Plex Sans Arabic', stack: "'IBM Plex Sans Arabic', 'Noto Sans Arabic', sans-serif", google: 'IBM+Plex+Sans+Arabic:wght@400;500', weight: 500 },
};

export const HERO_SIZE = { min: 60, max: 150, default: 100 };

/** Adds the Google Fonts stylesheet for a chosen font once; fonts that ship with the page need nothing. */
export function loadHeroFont(font) {
  if (typeof document === 'undefined' || !font?.google) return;
  const id = `hero-font-${font.google.split(':')[0]}`;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${font.google}&display=swap`;
  document.head.appendChild(link);
}

/** CSS custom properties for a hero's headline, from its saved content. Default choices set nothing. */
export function heroHeadlineStyle(content = {}) {
  const css = {};
  const latin = HERO_FONTS[content.headlineFont];
  const arabic = HERO_FONTS_AR[content.headlineFontAr];
  if (latin?.stack) { loadHeroFont(latin); css['--hero-font'] = latin.stack; css['--hero-weight'] = latin.weight || 400; }
  if (arabic?.stack) { loadHeroFont(arabic); css['--hero-font-ar'] = arabic.stack; css['--hero-weight-ar'] = arabic.weight || 400; }
  if (content.headlineSize && content.headlineSize !== HERO_SIZE.default) css['--hero-scale'] = content.headlineSize / 100;
  return css;
}
