import { validateExercise } from '../chess/exercise.js';
import { HERO_FONTS, HERO_FONTS_AR, HERO_SIZE } from './heroFonts.js';

export const HOME_TARGETS = {
  store: 'Course catalogue',
  signup: 'Create an account',
  signin: 'Sign in',
  library: 'My library',
  review: 'Practice',
  start: 'Getting started (course finder)',
  help: 'Help and support',
  bots: 'Chess bots',
  events: 'Chess events',
};

export const DEFAULT_HOME = Object.freeze({
  title: 'Play the player, not the engine.',
  subtitle: 'Give us any Lichess or Chess.com username. We study their games and build a bot that opens, attacks and slips up the way they do.',
  primaryLabel: 'Make an Action',
  primaryTarget: 'bots',
  secondaryLabel: 'Browse the courses',
  secondaryTarget: 'store',
  showPuzzle: false,
  puzzle: {
    title: 'Try it: White to play',
    explanation: 'Every book here is interactive. Find the strongest move for White.',
    exercise: {
      version: 1,
      startingFen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
      userColor: 'w',
      incorrectFeedback: 'Not quite. Look at the squares around Black’s king.',
      revealCorrectMove: false,
      revealAfter: 3,
      hint: 'Black’s own pawns are boxing the king in.',
      root: { id: 'root', children: [
        { id: 'd8', san: 'Rd8#', automatic: false, accepted: true, explanation: 'Checkmate. The pawns on f7, g7 and h7 take away every escape square: the classic **back-rank mate**.', feedback: '', children: [] },
        { id: 'd7', san: 'Rd7', automatic: false, accepted: false, explanation: '', feedback: 'Good instinct to use the open file — but the rook can go one square further.', children: [] },
      ] },
    },
  },
});

function text(value, label, max, { required = false } = {}) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw new Error(`${label} must be text.`);
  const trimmed = value.trim();
  if (required && !trimmed) throw new Error(`${label} is required.`);
  if (trimmed.length > max) throw new Error(`${label} must be at most ${max} characters.`);
  return trimmed;
}

function target(value, label) {
  if (typeof value === 'string' && /^book:[A-Za-z0-9_-]{1,120}$/.test(value)) return value;
  if (!Object.hasOwn(HOME_TARGETS, value)) throw new Error(`${label} must link to a known page.`);
  return value;
}

// ---------------------------------------------------------------- page builder

export const SECTION_TYPES = {
  hero: 'Hero banner',
  slider: 'Slider',
  courses: 'Course shelf',
  events: 'Upcoming events',
  continue: 'Continue studying',
  text: 'Text block',
  image: 'Image',
  cta: 'Call to action',
  features: 'Feature columns',
  spacer: 'Spacer',
};
export const COURSE_SOURCES = { latest: 'Newest courses', recommended: 'Recommended for the visitor', free: 'Free courses', category: 'One category', manual: 'Courses I pick' };
export const VISIBILITY = { all: 'Everyone', guests: 'Visitors who are signed out', members: 'Signed-in learners' };
const HEX = /^#[0-9a-f]{6}$/i;
const MAX_SECTIONS = 30;

export const DEFAULT_STYLE = Object.freeze({
  background: '', backgroundImage: '', overlay: 0, color: '', accent: '',
  paddingY: 48, maxWidth: 1180, align: 'start', titleSize: 0, textSize: 0, radius: 8, visibility: 'all',
});

function colour(value) { return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : ''; }
function clamp(value, min, max, fallback) { const n = Number(value); return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback; }
function media(value, label) {
  const url = typeof value === 'string' ? value.trim() : '';
  if (url.length > 2000 || (url && !url.startsWith('/media/') && !/^https:\/\//i.test(url))) throw new Error(`${label} must be an uploaded file or an HTTPS link.`);
  return url;
}
function sectionId(value, index) {
  const id = String(value || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  return id || `section-${index + 1}`;
}

export function normalizeStyle(input = {}) {
  const s = input && typeof input === 'object' ? input : {};
  return {
    background: colour(s.background),
    backgroundImage: media(s.backgroundImage, 'Section background image'),
    overlay: clamp(s.overlay, 0, 90, 0),
    color: colour(s.color),
    accent: colour(s.accent),
    paddingY: clamp(s.paddingY, 0, 200, DEFAULT_STYLE.paddingY),
    maxWidth: clamp(s.maxWidth, 480, 1600, DEFAULT_STYLE.maxWidth),
    align: ['start', 'center', 'end'].includes(s.align) ? s.align : 'start',
    titleSize: clamp(s.titleSize, 0, 96, 0),
    textSize: clamp(s.textSize, 0, 32, 0),
    radius: clamp(s.radius, 0, 40, DEFAULT_STYLE.radius),
    visibility: Object.hasOwn(VISIBILITY, s.visibility) ? s.visibility : 'all',
  };
}

function button(input, label) {
  return { label: text(input?.label, `${label} text`, 60), target: input?.target ? target(input.target, label) : 'store' };
}

function sectionContent(type, d) {
  switch (type) {
    case 'hero': return {
      title: text(d.title, 'Hero headline', 160), subtitle: text(d.subtitle, 'Hero introduction', 600),
      primary: button(d.primary, 'Hero main button'), secondary: button(d.secondary, 'Hero second button'),
      showPuzzle: d.showPuzzle !== false,
      slider: d.slider === true,
      imageMotion: d.imageMotion !== false,
      headlineFont: Object.hasOwn(HERO_FONTS, d.headlineFont) ? d.headlineFont : 'default',
      headlineFontAr: Object.hasOwn(HERO_FONTS_AR, d.headlineFontAr) ? d.headlineFontAr : 'default',
      headlineSize: clamp(d.headlineSize, HERO_SIZE.min, HERO_SIZE.max, HERO_SIZE.default),
    };
    case 'slider': {
      const slides = Array.isArray(d.slides) ? d.slides.slice(0, 12) : [];
      return {
        title: text(d.title, 'Slider heading', 160),
        interval: clamp(d.interval, 0, 30, 6),
        height: clamp(d.height, 160, 800, 380),
        slides: slides.map((slide, i) => ({
          image: media(slide?.image, `Slide ${i + 1} image`),
          title: text(slide?.title, `Slide ${i + 1} heading`, 160),
          text: text(slide?.text, `Slide ${i + 1} text`, 600),
          button: button(slide?.button, `Slide ${i + 1} button`),
        })),
      };
    }
    case 'courses': {
      const source = Object.hasOwn(COURSE_SOURCES, d.source) ? d.source : 'latest';
      return {
        title: text(d.title, 'Course shelf heading', 160), subtitle: text(d.subtitle, 'Course shelf introduction', 400),
        source, category: text(d.category, 'Course shelf category', 80),
        bookIds: (Array.isArray(d.bookIds) ? d.bookIds : []).filter(id => typeof id === 'string' && id.length <= 120).slice(0, 24),
        limit: clamp(d.limit, 1, 24, 8), showAllLink: d.showAllLink !== false,
      };
    }
    case 'events': {
      const mode = ['all', 'in_person', 'online'].includes(d.mode) ? d.mode : 'all';
      return {
        title: text(d.title, 'Events heading', 160), subtitle: text(d.subtitle, 'Events introduction', 400),
        mode, limit: clamp(d.limit, 1, 12, 3), showAllLink: d.showAllLink !== false,
      };
    }
    case 'continue': return {};
    case 'text': return { title: text(d.title, 'Text heading', 160), body: text(d.body, 'Text', 8000) };
    case 'image': return { url: media(d.url, 'Image'), caption: text(d.caption, 'Image caption', 300), width: clamp(d.width, 10, 100, 100), link: d.link ? target(d.link, 'Image link') : '' };
    case 'cta': return { title: text(d.title, 'Call to action heading', 160), body: text(d.body, 'Call to action text', 1000), button: button(d.button, 'Call to action button') };
    case 'features': {
      const items = Array.isArray(d.items) ? d.items.slice(0, 8) : [];
      return {
        title: text(d.title, 'Features heading', 160),
        columns: clamp(d.columns, 1, 4, 3),
        items: items.map((item, i) => ({ icon: text(item?.icon, `Feature ${i + 1} icon`, 4), title: text(item?.title, `Feature ${i + 1} heading`, 120), text: text(item?.text, `Feature ${i + 1} text`, 600) })),
      };
    }
    case 'spacer': return { height: clamp(d.height, 0, 400, 40) };
    default: throw new Error('Unknown home page section.');
  }
}

/** Default layout, built from the (older) single-hero settings so existing sites look the same. */
export function defaultSections(home = DEFAULT_HOME) {
  return [
    { id: 'continue', type: 'continue', hidden: false, style: normalizeStyle({ paddingY: 16, visibility: 'members' }), content: {} },
    { id: 'hero', type: 'hero', hidden: false, style: normalizeStyle({ paddingY: 56 }), content: {
      title: home.title, subtitle: home.subtitle,
      primary: { label: home.primaryLabel, target: home.primaryTarget },
      secondary: { label: home.secondaryLabel, target: home.secondaryTarget },
      showPuzzle: home.showPuzzle !== false,
      slider: true,
      imageMotion: true,
      headlineFont: 'default', headlineFontAr: 'default', headlineSize: HERO_SIZE.default,
    } },
    { id: 'shelf', type: 'courses', hidden: false, style: normalizeStyle({ paddingY: 32 }), content: { title: 'Choose your next study', subtitle: '', source: 'latest', category: '', bookIds: [], limit: 8, showAllLink: true } },
    { id: 'events', type: 'events', hidden: false, style: normalizeStyle({ paddingY: 32 }), content: { title: 'Upcoming events', subtitle: '', mode: 'all', limit: 3, showAllLink: true } },
    { id: 'how', type: 'features', hidden: false, style: normalizeStyle({ paddingY: 32 }), content: { title: '', columns: 3, items: [
      { icon: '1', title: 'Read', text: 'Short explanations next to the board, written by the author.' },
      { icon: '2', title: 'Play', text: 'Find the move yourself. Wrong tries get feedback, not just a red cross.' },
      { icon: '3', title: 'Keep', text: 'Your library remembers where you stopped and what you have solved.' },
    ] } },
  ];
}

export function newSection(type, index = 0) {
  const id = `${type}-${Date.now().toString(36)}${index}`;
  const content = {
    hero: { title: 'A new headline', subtitle: '', primary: { label: 'Browse the courses', target: 'store' }, secondary: { label: '', target: 'signup' }, showPuzzle: false },
    slider: { title: '', interval: 6, height: 380, slides: [{ image: '', title: 'First slide', text: '', button: { label: '', target: 'store' } }] },
    courses: { title: 'Recommended for you', subtitle: '', source: 'recommended', category: '', bookIds: [], limit: 4, showAllLink: true },
    events: { title: 'Upcoming events', subtitle: '', mode: 'all', limit: 3, showAllLink: true },
    continue: {},
    text: { title: 'A heading', body: 'Write something here.' },
    image: { url: '', caption: '', width: 100, link: '' },
    cta: { title: 'Ready to start?', body: '', button: { label: 'Create a free account', target: 'signup' } },
    features: { title: '', columns: 3, items: [{ icon: '♞', title: 'Feature', text: '' }] },
    spacer: { height: 40 },
  }[type];
  if (!content) throw new Error('Unknown home page section.');
  return { id, type, hidden: false, style: normalizeStyle(type === 'cta' ? { align: 'center' } : {}), content };
}

/**
 * Validate a list of sections. Other pages (see pages.js) also allow one `page` section: the page's own
 * content (the catalogue, the bot builder, ...), which can be moved and restyled but not removed or hidden.
 */
export function normalizeSections(input, { pageName = 'The home page', allowPage = false } = {}) {
  if (!Array.isArray(input)) throw new Error(`${pageName} sections must be a list.`);
  if (input.length > MAX_SECTIONS) throw new Error(`${pageName} can have at most ${MAX_SECTIONS} sections.`);
  const ids = new Set();
  let pages = 0;
  const out = input.map((section, index) => {
    const isPage = allowPage && section?.type === 'page';
    if (!section || typeof section !== 'object' || (!isPage && !Object.hasOwn(SECTION_TYPES, section.type))) throw new Error(`${pageName}: section ${index + 1} is invalid.`);
    if (isPage) {
      pages += 1;
      return { id: 'page', type: 'page', hidden: false, style: normalizeStyle(section.style), content: pageContent(section.content || {}) };
    }
    let id = sectionId(section.id, index);
    while (ids.has(id) || id === 'page') id = `${id}-${index}`;
    ids.add(id);
    return { id, type: section.type, hidden: section.hidden === true, style: normalizeStyle(section.style), content: sectionContent(section.type, section.content || {}) };
  });
  if (allowPage && pages !== 1) throw new Error(`${pageName} must keep its page content exactly once.`);
  return out;
}

function pageContent(d) {
  return { title: text(d.title, 'Page headline', 160), subtitle: text(d.subtitle, 'Page introduction', 600) };
}

/** Sections to render: the stored layout, or the default layout for older settings. */
export function homeSections(home) {
  return Array.isArray(home?.sections) ? home.sections : defaultSections(home || DEFAULT_HOME);
}

/** Validate admin-edited home page settings (hero text, buttons, and the hero puzzle). */
export function normalizeHome(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Home page settings must be an object.');
  const showPuzzle = input.showPuzzle !== false;
  let puzzle = DEFAULT_HOME.puzzle;
  if (input.puzzle !== undefined) {
    if (!input.puzzle || typeof input.puzzle !== 'object') throw new Error('The home page puzzle is invalid.');
    try { validateExercise(input.puzzle.exercise); } catch (error) { throw new Error(`Home page puzzle: ${error.message}`); }
    if (!input.puzzle.exercise.root.children.some(node => node.accepted !== false && !node.automatic)) {
      throw new Error('Home page puzzle: add at least one correct move.');
    }
    puzzle = {
      title: text(input.puzzle.title, 'Puzzle heading', 180),
      explanation: text(input.puzzle.explanation, 'Puzzle question', 2000),
      exercise: input.puzzle.exercise,
    };
  }
  return {
    title: text(input.title, 'Headline', 160, { required: true }),
    subtitle: text(input.subtitle, 'Introduction', 600),
    primaryLabel: text(input.primaryLabel, 'Main button text', 60, { required: true }),
    primaryTarget: target(input.primaryTarget ?? 'store', 'Main button'),
    secondaryLabel: text(input.secondaryLabel, 'Second button text', 60),
    secondaryTarget: target(input.secondaryTarget ?? 'signup', 'Second button'),
    showPuzzle,
    puzzle,
    ...(input.sections !== undefined ? { sections: normalizeSections(input.sections) } : {}),
  };
}
