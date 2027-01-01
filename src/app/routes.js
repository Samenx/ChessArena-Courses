/**
 * Maps app views to real addresses and back, so pages can be refreshed, bookmarked and shared.
 * Pure: no window access, so it is testable and usable on the server.
 */

import { DEFAULT_CATALOG } from '../puzzles/themes.js';


const SIMPLE = {
  home: '/',
  store: '/courses',
  start: '/get-started',
  library: '/library',
  cart: '/cart',
  account: '/account',
  deleteAccount: '/account/delete',
  signin: '/signin',
  signup: '/signup',
  recover: '/recover',
  reset: '/reset',
  help: '/help',
  review: '/review',
  bots: '/bots',
  games: '/games',
  guess: '/elodle',
  evaluate: '/evaluate',
  puzzleHome: '/puzzles',
  events: '/events',
  eventNew: '/events/new',
  myEvents: '/events/mine',
  pricing: '/pricing',
  partners: '/partners',
  teach: '/teach',
  terms: '/terms',
  privacy: '/privacy',
  refunds: '/refunds',
  editor: '/studio',
  notfound: '/404',
};
const BY_PATH = Object.fromEntries(Object.entries(SIMPLE).map(([view, path]) => [path, view]));

const seg = value => encodeURIComponent(String(value));

/** Address for a view. Lesson and step numbers are shown 1-based. */
export function pathFor({ view, activeId = null, lessonNo = 0, stepNo = 0, line = false } = {}) {
  if (view === 'product' && activeId) return `/courses/${seg(activeId)}`;
  if (view === 'instructor' && activeId) return `/instructors/${seg(activeId)}`;
  if (view === 'join' && activeId) return `/join/${seg(activeId)}`;
  if (view === 'event' && activeId) return `/events/${seg(activeId)}`;
  if (view === 'eventEdit' && activeId) return `/events/${seg(activeId)}/edit`;
  if (view === 'eventManage' && activeId) return `/events/${seg(activeId)}/manage`;
  if (view === 'organizer' && activeId) return `/organizers/${seg(activeId)}`;
  if (view === 'puzzlePlay' && activeId) return `/puzzles/play/${seg(activeId)}`;
  if (view === 'puzzles' && activeId) return `/puzzles/${seg(activeId)}`;
  if (view === 'practice' && activeId) return line ? `/practice/${seg(activeId)}/${Math.max(0, Number(lessonNo) || 0) + 1}` : `/practice/${seg(activeId)}`;
  if (view === 'learn' && activeId) {
    const lesson = Math.max(0, Number(lessonNo) || 0) + 1;
    const step = Math.max(0, Number(stepNo) || 0) + 1;
    return `/learn/${seg(activeId)}/${lesson}${step > 1 ? `/${step}` : ''}`;
  }
  return SIMPLE[view] || '/';
}

function positive(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n - 1 : 0;
}

/**
 * Reads an address into { view, activeId, lessonNo, stepNo }. Unknown addresses give the not-found view.
 * A practice address with a lesson number (`line: true`) plays that lesson's line.
 */
export function parsePath(pathname = '/') {
  let path = String(pathname || '/').replace(/\/{2,}/g, '/');
  if (path.length > 1) path = path.replace(/\/$/, '');
  if (path === '/index.html') path = '/';
  const empty = { activeId: null, lessonNo: 0, stepNo: 0 };
  if (BY_PATH[path]) return { view: BY_PATH[path], ...empty };
  if (path === '/guess-the-elo') return { view: 'guess', ...empty }; // the feature's first address
  const parts = path.split('/').filter(Boolean);
  let id;
  try { id = parts[1] ? decodeURIComponent(parts[1]) : ''; } catch { return { view: 'notfound', ...empty }; }
  if (parts[0] === 'courses' && parts.length === 2 && id) return { view: 'product', ...empty, activeId: id };
  if (parts[0] === 'instructors' && parts.length === 2 && id) return { view: 'instructor', ...empty, activeId: id };
  if (parts[0] === 'join' && parts.length === 2 && id) return { view: 'join', ...empty, activeId: id };
  if (parts[0] === 'events' && parts.length === 2 && id) return { view: 'event', ...empty, activeId: id };
  if (parts[0] === 'events' && parts.length === 3 && id && parts[2] === 'edit') return { view: 'eventEdit', ...empty, activeId: id };
  if (parts[0] === 'events' && parts.length === 3 && id && parts[2] === 'manage') return { view: 'eventManage', ...empty, activeId: id };
  if (parts[0] === 'organizers' && parts.length === 2 && id) return { view: 'organizer', ...empty, activeId: id };
  if (parts[0] === 'puzzles' && parts.length === 3 && id === 'play' && /^[a-z0-9-]{2,40}$/.test(parts[2])) return { view: 'puzzlePlay', ...empty, activeId: parts[2] };
  if (parts[0] === 'puzzles' && parts.length === 2 && id) return { view: 'puzzles', ...empty, activeId: id };
  if (parts[0] === 'practice' && parts.length === 2 && id) return { view: 'practice', ...empty, activeId: id };
  if (parts[0] === 'practice' && parts.length === 3 && id && positive(parts[2]) + 1 === Number(parts[2])) return { view: 'practice', ...empty, activeId: id, lessonNo: positive(parts[2]), line: true };
  if (parts[0] === 'learn' && parts.length >= 2 && parts.length <= 4 && id) {
    return { view: 'learn', activeId: id, lessonNo: positive(parts[2] ?? 1), stepNo: positive(parts[3] ?? 1) };
  }
  return { view: 'notfound', ...empty };
}

const TITLES = {
  home: '', store: 'Courses', start: 'Get started', library: 'My library', cart: 'Cart', account: 'Account', deleteAccount: 'Delete your account',
  signin: 'Sign in', signup: 'Sign up', recover: 'Recover your account', reset: 'New password', help: 'Help',
  review: 'Review', bots: 'Chess bots', games: 'My games', guess: 'Elodle', evaluate: 'Evaluate the Position', puzzleHome: 'Puzzles', puzzlePlay: 'Puzzles', pricing: 'Pricing', partners: 'Our partners', teach: 'Teach on Chess Arena', join: 'Join a class', instructor: 'Instructor',
  events: 'Chess events', eventNew: 'Create an event', myEvents: 'My events', event: 'Chess events', eventEdit: 'Edit event', eventManage: 'Manage event', organizer: 'Organizer',
  terms: 'Terms of Service', privacy: 'Privacy Policy', refunds: 'Refund Policy', editor: 'Studio', notfound: 'Page not found',
};

/** Browser tab title for a view. `t` translates the label. */
export function titleFor(view, { brandName = 'Chess Arena', puzzle = '', bookTitle = '', lessonTitle = '', pageTitle = '', t = s => s } = {}) {
  let label = TITLES[view] ? t(TITLES[view]) : '';
  if (['event', 'organizer', 'instructor'].includes(view) && pageTitle) label = pageTitle;
  if (view === 'product' && bookTitle) label = bookTitle;
  if (view === 'practice' && bookTitle) label = `${t('Practise the opening')} · ${bookTitle}`;
  if (view === 'puzzles' && bookTitle) label = `${t('Road to Queen')} · ${bookTitle}`;
  if (view === 'puzzlePlay' && DEFAULT_CATALOG.theme(puzzle)) label = `${t(DEFAULT_CATALOG.theme(puzzle).name)} · ${t('Puzzles')}`;
  if (view === 'learn' && bookTitle) label = lessonTitle ? `${lessonTitle} · ${bookTitle}` : bookTitle;
  return label ? `${label} · ${brandName}` : brandName;
}
