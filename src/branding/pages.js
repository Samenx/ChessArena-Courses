import { normalizeSections, normalizeStyle } from './home.js';

/**
 * Pages an admin can edit in Site settings → Pages, besides the home page. Each page keeps its own content
 * (the `page` section) and can get any home page section above or below it. `fields` lists the texts of the
 * page's own content that can be rewritten; empty means the page's own wording is used.
 */
export const EDITABLE_PAGES = {
  bots: { name: 'Chess bots', block: 'The bot page: banner with the replay board, steps, features and the bot builder', fields: ['title', 'subtitle'] },
  store: { name: 'Course catalogue', block: 'The course list with search and filters', fields: [] },
  start: { name: 'Getting started', block: 'The course finder questions and suggestions', fields: [] },
  library: { name: 'My library', block: 'The learner’s courses, orders and badges (signed-in only)', fields: [] },
  review: { name: 'Practice', block: 'The practice session (signed-in only)', fields: [] },
  help: { name: 'Help and support', block: 'Contact details, questions and the message form', fields: [] },
  cart: { name: 'Cart', block: 'The cart and checkout', fields: [] },
  account: { name: 'Account settings', block: 'Profile, password and preferences (signed-in only)', fields: [] },
  auth: { name: 'Sign in and sign up', block: 'The sign-in and create-account form', fields: [] },
};

export const PAGE_FIELD_LABELS = { title: 'Headline', subtitle: 'Introduction' };

/** The application view that shows each editable page. */
export function pageKeyFor(view) {
  if (view === 'signin' || view === 'signup') return 'auth';
  return Object.hasOwn(EDITABLE_PAGES, view) ? view : '';
}

export function defaultPageSections() {
  return [{ id: 'page', type: 'page', hidden: false, style: normalizeStyle({ paddingY: 0, maxWidth: 1600 }), content: { title: '', subtitle: '' } }];
}

/** Sections to render for a page: the stored layout, or only the page's own content. */
export function pageSections(pages, key) {
  const sections = pages?.[key]?.sections;
  return Array.isArray(sections) && sections.length ? sections : defaultPageSections();
}

/** Validate every edited page. Unknown pages are refused so a typo never stores dead data. */
export function normalizePages(input) {
  if (input === undefined || input === null) return {};
  if (typeof input !== 'object' || Array.isArray(input)) throw new Error('Page settings must be an object.');
  const out = {};
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(EDITABLE_PAGES, key)) throw new Error(`“${key}” is not a page that can be edited.`);
    const sections = normalizeSections(value?.sections, { pageName: EDITABLE_PAGES[key].name, allowPage: true });
    const fields = EDITABLE_PAGES[key].fields;
    for (const section of sections) if (section.type === 'page') for (const name of Object.keys(section.content)) if (!fields.includes(name)) section.content[name] = '';
    out[key] = { sections };
  }
  return out;
}
