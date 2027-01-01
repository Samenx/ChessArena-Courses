import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { api, enc, PLAN_CHANGED } from './api.js';
import Nav from './Nav.jsx';
import { codeFromLink, saveBookCode, savedBookCode } from '../commerce/bookCode.js';
import { DEFAULT_BRAND, darkenHex, normalizeBrand } from '../branding/brand.js';
import { DEFAULT_HOME, normalizeHome } from '../branding/home.js';
import { appearanceVars, DEFAULT_APPEARANCE, DEFAULT_FOOTER } from '../branding/site.js';
import SiteFooter from './SiteFooter.jsx';
import LegalPage from '../legal/LegalPage.jsx';
import { directionFor, loadArabic, t } from '../i18n.js';
import { pageToStep, stepToPage } from '../courses/steps.js';
import { courseCompletionPercent, completedLessonIds, recordExerciseCompletion, recordLessonCompletion } from '../progress/completion.js';
import { ANY_SHELF } from '../courses/shelf.js';
import { Account, Auth, BookCard, Cart, Catalog, Home, Library, Product } from '../store/pages.jsx';
import GetStarted from '../store/GetStarted.jsx';
import Pricing from '../store/Pricing.jsx';
import { DeleteAccountPage, HelpPage, RecoverPage, ReportDialog, ResetPage } from '../store/support.jsx';
// Large areas load on first visit, so the store and home page stay light.
const LessonReader = lazy(() => import('../reader/LessonReader.jsx'));
const Studio = lazy(() => import('../studio/Studio.jsx'));
const Practice = lazy(() => import('../practice/Practice.jsx'));
const DailyReminderOffer = lazy(() => import('./DailyReminderOffer.jsx'));
const RatePrompt = lazy(() => import('./RatePrompt.jsx'));
const BotPage = lazy(() => import('../bots/BotPage.jsx'));
const PracticeGame = lazy(() => import('../openingbot/PracticeGame.jsx'));
const MyGames = lazy(() => import('../bots/MyGames.jsx'));
const EventsPage = lazy(() => import('../events/EventsPage.jsx'));
const EventPage = lazy(() => import('../events/EventPage.jsx'));
const EventForm = lazy(() => import('../events/EventForm.jsx'));
const EventManage = lazy(() => import('../events/EventManage.jsx'));
const MyEvents = lazy(() => import('../events/MyEvents.jsx'));
const OrganizerPage = lazy(() => import('../events/OrganizerPage.jsx'));
const GuessElo = lazy(() => import('../guessElo/GuessElo.jsx'));
const EvaluatePage = lazy(() => import('../evaluate/EvaluatePage.jsx'));
const InstructorPage = lazy(() => import('../teach/InstructorPage.jsx'));
const JoinPage = lazy(() => import('../teach/JoinPage.jsx'));
const TeachPage = lazy(() => import('../teach/TeachPage.jsx'));
const PartnersPage = lazy(() => import('../partners/PartnersPage.jsx'));
const Puzzles = lazy(() => import('../puzzles/Puzzles.jsx'));
const PuzzleRoad = lazy(() => import('../puzzleRoad/PuzzleRoad.jsx'));
/** Event pages only open for someone signed in. */
const SIGNED_IN_EVENT_VIEWS = ['eventNew', 'myEvents', 'eventEdit', 'eventManage'];
import { BadgeCard } from '../ui/Badge.jsx';
import { celebrate } from '../ui/celebrate.js';
import { Dialog, EmptyState } from '../ui/common.jsx';
import ErrorBoundary from '../ui/ErrorBoundary.jsx';
import { editionFor, localizeBooks } from '../courses/editions.js';
import { DEFAULT_CURRENCY, formatMoney, setCurrency, setDisplayCurrency } from '../commerce/money.js';
import { currencyForCountry, detectCountry, inJordan, saveCurrency, savedCurrency } from '../commerce/region.js';
import { payByCard, readCardReturn, waitForUnlock, startCardPayments } from '../commerce/cardPayments.js';
import { buyWithPlay, coursePlayOffer, openedFromApp, playPriceLabel, restorePlayPurchases, startPlayBilling, usePlay } from '../commerce/playBilling.js';
import { soldByInstructor } from '../commerce/instructor.js';
import { pageKeyFor, pageSections } from '../branding/pages.js';
import HomeSections from '../store/HomeSections.jsx';
import { parsePath, pathFor, titleFor } from './routes.js';
import { forgetThisDevice, refreshNotifications } from './push.js';
import { goodMoment } from './moments.js';
import { forgetJoin, pendingJoin } from '../teach/pendingJoin.js';
import { forgetTeach, pendingTeach, rememberTeach } from '../teach/pending.js';
import { KingGlyph } from '../ui/pieces.jsx';
import PracticeButton from '../openingbot/PracticeButton.jsx';
import LineCard from '../openingbot/LineCard.jsx';
import RoadBanner from '../puzzleRoad/RoadBanner.jsx';
import { openPuzzles } from '../puzzleRoad/core.js';

function readStore(key) { try { return localStorage.getItem(key); } catch { return null; } }
function writeStore(key, value) { try { localStorage.setItem(key, value); } catch { /* private mode */ } }
function getClientId() {
  let id = readStore('press-client-id');
  if (!id) { id = globalThis.crypto?.randomUUID?.() || `local-${Date.now()}-${Math.random().toString(36).slice(2)}`; writeStore('press-client-id', id); }
  return id;
}
const withObjectives = rows => rows.map(b => ({ ...b, objectives: b.objectives || [], lessons: b.lessons || [], chapterList: b.chapterList || [] }));

/** One-time values carried in the address bar (Google sign-in result, password reset link). */
function readLaunchParams() {
  if (typeof window === 'undefined') return {};
  openedFromApp(window); // the app's referrer is read on the first page, before the address changes
  const params = new URLSearchParams(window.location.search);
  const launch = { reset: params.get('reset') || '', google: params.get('signed_in') === 'google', isNew: params.get('new') === '1', authError: params.get('auth_error') || '', verify: params.get('verify') || '', bot: /^[A-Za-z0-9_-]{16,64}$/.test(params.get('bot') || '') ? params.get('bot') : '', card: readCardReturn(window.location.search) };
  const code = codeFromLink(window.location.search);
  if (launch.reset || launch.google || launch.authError || launch.bot || launch.verify || launch.card || code) window.history.replaceState(null, '', window.location.pathname);
  launch.route = parsePath(window.location.pathname);
  // a book link from its instructor: the code waits until the student has signed in
  if (code && launch.route?.view === 'product' && launch.route.activeId) saveBookCode(launch.route.activeId, code);
  return launch;
}

/** Placeholder shapes while the catalogue loads, so the page does not jump when it arrives. */
function PageSkeleton({ view }) {
  if (view === 'learn' || view === 'editor') return <div className="page loading" aria-busy="true"><span className="spinner" /></div>;
  const cards = view === 'home' || view === 'store' || view === 'library' || view === 'start';
  return (
    <div className="page skeleton" aria-busy="true" aria-label={t('Loading')}>
      <div className="sk sk-title" />
      <div className="sk sk-line" />
      {cards
        ? <div className="sk-grid">{Array.from({ length: 6 }, (_, i) => <div key={i} className="sk-card"><div className="sk sk-cover" /><div className="sk sk-line" /><div className="sk sk-line sk-short" /></div>)}</div>
        : <div className="sk-block"><div className="sk sk-cover sk-wide" /><div><div className="sk sk-line" /><div className="sk sk-line" /><div className="sk sk-line sk-short" /></div></div>}
    </div>
  );
}

/** The id of the book whose link brought a code along, while it is still in the catalogue. */
const bookWithCode = rows => { const id = savedBookCode()?.bookId; return id && rows.some(b => b.id === id && !b.owned) ? id : null; };

export default function App() {
  const [clientId] = useState(getClientId);
  const [launch] = useState(readLaunchParams);
  const [books, setBooks] = useState([]);
  const [loadState, setLoadState] = useState('loading');
  const [user, setUser] = useState(null);
  const [orders, setOrders] = useState([]);
  const [cart, setCart] = useState([]);
  const [courseProgress, setCourseProgress] = useState({});
  const [brand, setBrand] = useState(DEFAULT_BRAND);
  const [brandDraft, setBrandDraft] = useState(DEFAULT_BRAND);
  const [heroImage, setHeroImage] = useState('');
  const [heroDraft, setHeroDraft] = useState('');
  const [home, setHome] = useState(DEFAULT_HOME);
  const [homeDraft, setHomeDraft] = useState(DEFAULT_HOME);
  const [support, setSupport] = useState({ email: '', whatsapp: '', hours: '', intro: '', faq: [] });
  const [appearance, setAppearance] = useState(DEFAULT_APPEARANCE);
  const [appearanceDraft, setAppearanceDraft] = useState(null); // live preview while the admin edits
  const [footer, setFooter] = useState(DEFAULT_FOOTER);
  const [currency, setCurrencyState] = useState(DEFAULT_CURRENCY);
  const [pages, setPages] = useState({});
  const [partnersVisible, setPartnersVisible] = useState(false); // an admin turns the partners page on
  setCurrency(currency); // prices below render in the site currency
  const [chosenCurrency, setChosenCurrency] = useState(savedCurrency);
  // what this visitor reads prices in: their choice, else their country's currency (the Studio always shows the site currency)
  const readIn = chosenCurrency || currencyForCountry(detectCountry());
  const chooseCurrency = code => { saveCurrency(code); setChosenCurrency(code); };
  const [googleAuth, setGoogleAuth] = useState(false);
  const [mailOn, setMailOn] = useState(false);
  const [payments, setPayments] = useState({ whatsapp: '' }); // the store's number, when paying by CliQ is on
  const [adminUsers, setAdminUsers] = useState([]);
  const [badges, setBadges] = useState([]);
  const [vouchers, setVouchers] = useState([]);
  const [dueCount, setDueCount] = useState(0);
  const [notes, setNotes] = useState({});
  const [earnedBadge, setEarnedBadge] = useState(null);
  const [report, setReport] = useState(null);

  const [view, setView] = useState(() => (launch.reset ? 'reset' : launch.authError ? 'signin' : launch.bot ? 'bots' : launch.route?.view === 'reset' ? 'home' : launch.route?.view || 'home'));
  setDisplayCurrency(view === 'editor' ? null : readIn);
  const [botShare, setBotShare] = useState(launch.bot);
  const [activeId, setActiveId] = useState(() => launch.route?.activeId || null);
  const [lessonNo, setLessonNo] = useState(() => launch.route?.lessonNo || 0);
  const [stepNo, setStepNo] = useState(() => launch.route?.stepNo || 0);
  const [practiceLine, setPracticeLine] = useState(() => Boolean(launch.route?.line)); // practising one lesson's line
  const [practiceStart, setPracticeStart] = useState(null); // 'free' | 'drill': start that game at once
  const [studioBook, setStudioBook] = useState(null);
  const [returnAfterAuth, setReturnAfterAuth] = useState('home');
  const [pageTitle, setPageTitle] = useState(''); // an event's or organizer's name, for the tab title

  const [dark, setDark] = useState(() => readStore('chessarena-theme') !== 'light');
  const [language, setLanguageNow] = useState(() => (readStore('chessarena-language') === 'ar' ? 'ar' : 'en'));
  const setLanguage = next => {
    // t() reads the document's language, so it changes before the page is drawn again
    const apply = () => { document.documentElement.lang = next; setLanguageNow(next); };
    if (next === 'ar') loadArabic().then(apply, () => notify(t('Check your internet connection, then reload the page.'))); else apply();
  };
  const [prefs, setPrefsState] = useState(() => { try { return JSON.parse(readStore('chessarena-prefs') || '{}'); } catch { return {}; } });
  const [shelf, setShelf] = useState(ANY_SHELF); // the filters of the Courses page
  const setQuery = query => setShelf(current => ({ ...current, query }));
  const [toast, setToast] = useState('');
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [authError, setAuthError] = useState(launch.authError);
  const [authBusy, setAuthBusy] = useState(false);

  const notify = useCallback(message => setToast(message), []);
  const play = usePlay();
  const book = books.find(b => b.id === activeId) || null;
  // admins, and instructors writing their own books
  const canAuthor = user?.role === 'admin' || user?.role === 'instructor';
  const setPrefs = next => { setPrefsState(next); writeStore('chessarena-prefs', JSON.stringify(next)); };

  /** Analytics: fire and forget. */
  const track = useCallback((name, extra = {}) => {
    try {
      fetch('/api/events', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, clientId, ...extra }), keepalive: true }).catch(() => {});
    } catch { /* never let analytics break the page */ }
  }, [clientId]);

  const refreshBooks = useCallback(async () => {
    const rows = await api(`/api/books?includeDrafts=1&clientId=${enc(clientId)}`);
    setBooks(withObjectives(rows));
    return rows;
  }, [clientId]);
  const patchBook = useCallback((id, fn) => setBooks(all => all.map(b => (b.id === id ? fn(b) : b))), []);

  // ---- initial data ----
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [rows, me, settings] = await Promise.all([
          api(`/api/books?includeDrafts=1&clientId=${enc(clientId)}`),
          api('/api/auth/me').catch(() => null),
          api('/api/settings').catch(() => ({})),
        ]);
        if (!live) return;
        setBooks(withObjectives(rows));
        setUser(me?.user || null);
        const nextBrand = settings.brand || DEFAULT_BRAND;
        setBrand(nextBrand); setBrandDraft(nextBrand);
        setHeroImage(settings.heroImage || ''); setHeroDraft(settings.heroImage || '');
        if (settings.home) { setHome(settings.home); setHomeDraft(settings.home); }
        if (settings.support) setSupport(settings.support);
        if (settings.appearance) setAppearance(settings.appearance);
        if (settings.footer) setFooter(settings.footer);
        if (settings.currency) setCurrencyState(settings.currency);
        if (settings.pages) setPages(settings.pages);
        setPartnersVisible(settings.partnersVisible === true);
        setGoogleAuth(Boolean(settings.googleAuth));
        setMailOn(Boolean(settings.mail));
        // CliQ is a Jordanian bank transfer: only visitors in Jordan are offered it
        if (settings.payments) setPayments(inJordan() ? settings.payments : { ...settings.payments, whatsapp: '' });
        if (!readStore('chessarena-theme')) setDark(nextBrand.theme === 'dark');
        setLoadState('ready');
        if (launch.verify) {
          api('/api/auth/verify', { method: 'POST', body: { token: launch.verify } })
            .then(() => { setToast(t('Your email address is confirmed.')); if (pendingTeach() && me?.user?.role === 'student') setView('teach'); setUser(u => (u ? { ...u, emailVerified: true } : u)); })
            .catch(e => setToast(e.message));
        }
        if (launch.google && me?.user) {
          setToast(launch.isNew ? 'Your account is ready.' : 'Welcome back.');
          const waiting = bookWithCode(rows);
          if (pendingJoin()) { setActiveId(pendingJoin()); setView('join'); }
          else if (waiting) { setActiveId(waiting); setView('product'); }
          else if (pendingTeach() && me.user.role === 'student') setView('teach');
          else if (launch.isNew) setView('start');
        }
      } catch {
        if (live) setLoadState('error');
      }
    })();
    try { if (!sessionStorage.getItem('ca-visit')) { sessionStorage.setItem('ca-visit', '1'); track('visit'); } } catch { track('visit'); }
    // a shared link opens the book's page directly
    const first = parsePath(window.location.pathname);
    if (first.view === 'product') track('course_view', { bookId: first.activeId });
    return () => { live = false; };
  }, [clientId]);

  useEffect(() => {
    const onPlan = () => {
      refreshBooks().catch(() => {});
      api(`/api/cart?clientId=${enc(clientId)}`).then(setCart).catch(() => {});
    };
    window.addEventListener(PLAN_CHANGED, onPlan);
    return () => window.removeEventListener(PLAN_CHANGED, onPlan);
  }, [clientId, refreshBooks]);

  useEffect(() => {
    let live = true;
    api(`/api/cart?clientId=${enc(clientId)}`).then(items => { if (live) setCart(items); }).catch(() => {});
    if (user) {
      api('/api/progress').then(p => { if (live) setCourseProgress(p); }).catch(() => {});
      api('/api/orders').then(o => { if (live) setOrders(o); }).catch(() => {});
      api('/api/badges').then(b => { if (live) setBadges(b); }).catch(() => {});
      api('/api/vouchers').then(v => { if (live) setVouchers(v); }).catch(() => {});
      api('/api/review/due').then(d => { if (live) setDueCount(d.due || 0); }).catch(() => {});
      if (user.role === 'admin') api('/api/admin/users').then(u => { if (live) setAdminUsers(u); }).catch(() => {});
      refreshNotifications(); // this device stays on file for the signed-in account
    } else { setCourseProgress({}); setOrders([]); setAdminUsers([]); setBadges([]); setVouchers([]); setNotes({}); setDueCount(0); }
    return () => { live = false; };
  }, [clientId, user?.id]);

  // Notes and bookmarks of the open course.
  useEffect(() => {
    if (!user || !book?.owned || notes[book.id]) return;
    api(`/api/notes?bookId=${enc(book.id)}`).then(list => setNotes(old => ({ ...old, [book.id]: list }))).catch(() => {});
  }, [user?.id, book?.id, book?.owned]);

  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }, [dark]);
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = directionFor(language);
    writeStore('chessarena-language', language);
  }, [language]);
  // Switching the app language swaps an open course (page or reader) to its edition in that language.
  useEffect(() => {
    const current = books.find(b => b.id === activeId);
    const target = editionFor(current, books, language);
    if (target && target.id !== current.id) {
      setActiveId(target.id);
      if (lessonNo >= (target.lessons?.length || 0)) setLessonNo(0);
      setStepNo(0);
      window.history.replaceState({ ...(window.history.state || {}), activeId: target.id }, '');
    }
  }, [language]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener('online', up); window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  useEffect(() => { if (!toast) return undefined; const id = setTimeout(() => setToast(''), 3200); return () => clearTimeout(id); }, [toast]);

  // ---- navigation (with browser history) ----
  const navigate = (next, extra = {}, replace = false) => {
    const state = { view: next, activeId: extra.activeId ?? activeId, lessonNo: extra.lessonNo ?? lessonNo, stepNo: extra.stepNo ?? 0, line: next === 'practice' && Boolean(extra.line) };
    setPracticeLine(state.line);
    const url = next === 'notfound' ? window.location.pathname : pathFor(state);
    if (replace) window.history.replaceState(state, '', url); else window.history.pushState(state, '', url);
    setView(next);
    window.scrollTo({ top: 0 });
  };
  useEffect(() => {
    // The events list keeps its filters in the query string, so a shared filtered link opens filtered.
    const query = view === 'events' ? window.location.search : '';
    window.history.replaceState({ view, activeId, lessonNo, stepNo, line: practiceLine }, '', view === 'reset' || view === 'notfound' ? window.location.pathname : pathFor({ view, activeId, lessonNo, stepNo, line: practiceLine }) + query);
    const onPop = event => {
      const s = event.state?.view ? event.state : parsePath(window.location.pathname);
      setActiveId(s.activeId ?? null);
      setLessonNo(s.lessonNo || 0);
      setStepNo(s.stepNo || 0);
      setPracticeLine(Boolean(s.line));
      setPracticeStart(null);
      setView(s.view);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  // Keep the address in step with what is on screen (step changes, edition swaps) without adding history entries.
  useEffect(() => {
    if (view === 'reset' || view === 'notfound') return;
    const url = pathFor({ view, activeId, lessonNo, stepNo, line: practiceLine });
    if (window.location.pathname !== url) window.history.replaceState({ view, activeId, lessonNo, stepNo, line: practiceLine }, '', url);
  }, [view, activeId, lessonNo, stepNo, practiceLine]);
  // An address opened directly may point at something this visitor cannot see yet.
  useEffect(() => {
    if (loadState !== 'ready') return;
    if ([...['library', 'review', 'account', 'games'], ...SIGNED_IN_EVENT_VIEWS].includes(view) && !user) { setReturnAfterAuth(view); navigate('signin', {}, true); return; }
    if (view === 'partners' && !partnersVisible && user?.role !== 'admin') { navigate('notfound', {}, true); return; }
    if (view === 'editor' && !canAuthor) { navigate(user ? 'notfound' : 'signin', {}, true); if (!user) setReturnAfterAuth('editor'); return; }
    if (['product', 'learn', 'practice', 'puzzles'].includes(view) && !books.some(b => b.id === activeId)) { navigate('notfound', {}, true); return; }
    if (view === 'practice' && !books.find(b => b.id === activeId)?.practice?.enabled) { navigate('product', {}, true); return; }
    if (view === 'puzzles' && !openPuzzles(books.find(b => b.id === activeId)).length) { navigate('product', {}, true); return; }
    if (view === 'learn') {
      const target = books.find(b => b.id === activeId);
      const lesson = target?.lessons?.[lessonNo];
      if (!lesson) { navigate('product', {}, true); return; }
      if (!(target.owned || target.canManage || lesson.isPreview === true)) navigate('product', {}, true);
    }
  }, [loadState, view, activeId, lessonNo, user?.id, books, partnersVisible]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const current = books.find(b => b.id === activeId);
    document.title = titleFor(view, { brandName: brand.name || 'Chess Arena', bookTitle: current?.title || '', lessonTitle: current?.lessons?.[lessonNo]?.title || '', pageTitle, puzzle: view === 'puzzlePlay' ? activeId : '', t });
  }, [view, activeId, lessonNo, books, brand.name, language, pageTitle]);
  const go = next => {
    if (next === 'editor' && !canAuthor) { notify('Admin access required.'); return; }
    if ((next === 'review' || next === 'library' || next === 'games' || SIGNED_IN_EVENT_VIEWS.includes(next)) && !user) { setReturnAfterAuth(next); navigate('signin'); return; }
    if (next === 'signin' || next === 'signup') { setAuthError(''); if (!['signin', 'signup', 'recover'].includes(view)) setReturnAfterAuth(view === 'product' ? 'product' : view === 'start' ? 'start' : view === 'teach' ? 'teach' : view === 'bots' ? 'bots' : view === 'guess' ? 'guess' : view === 'evaluate' ? 'evaluate' : view === 'puzzleHome' || view === 'puzzlePlay' ? 'puzzleHome' : view === 'pricing' ? 'pricing' : 'home'); }
    if (next === 'signup') track('signup_view');
    if (next === 'cart') track('cart_view');
    if (next === 'help') track('help_open');
    navigate(next);
  };
  // Chess events: their pages carry the event's slug (or the organizer's handle) as the id.
  const openEventView = (next, id, replace = false) => { setPageTitle(''); setActiveId(id); navigate(next, { activeId: id }, replace); };
  const eventProps = {
    user, go, notify, setTitle: setPageTitle,
    openEvent: slug => openEventView('event', slug), openEdit: slug => openEventView('eventEdit', slug), openManage: slug => openEventView('eventManage', slug),
    openOrganizer: handle => openEventView('organizer', handle),
    onSignIn: () => { setReturnAfterAuth(view); navigate('signin'); },
  };
  const openBook = b => { setActiveId(b.id); track('course_view', { bookId: b.id }); navigate('product', { activeId: b.id }); };
  // The opening computer of a book: opened from the book page or a lesson, Back returns there.
  const [practiceFromApp, setPracticeFromApp] = useState(false);
  const openPractice = b => { setActiveId(b.id); setPracticeFromApp(true); setPracticeStart(null); track('practice_open', { bookId: b.id }); navigate('practice', { activeId: b.id, stepNo }); };
  // Road to Queen: all the book's puzzles in one place.
  const openRoad = b => { setActiveId(b.id); track('road_open', { bookId: b.id }); navigate('puzzles', { activeId: b.id }); };
  // One lesson's line, started at once in the chosen mode. `replace` swaps one line for the next.
  const openLine = (b, index, mode, replace = false) => {
    setActiveId(b.id); setLessonNo(index); setPracticeStart(mode); if (!replace) setPracticeFromApp(true);
    track('practice_open', { bookId: b.id, lesson: index + 1, mode });
    navigate('practice', { activeId: b.id, lessonNo: index, stepNo, line: true }, replace);
  };
  const unlockFor = b => {
    const price = Number(b.price) || 0;
    return {
      unlockLabel: price ? buyLabel(b) : t('Add the full course to my library — free'),
      onUnlock: async () => { if (price) { await buyCourse(b); return; } await addToLibrary(b); },
    };
  };

  // ---- progress ----
  const saveProgress = (target, index, { stepIndex = 0, completed = false, exerciseId = null } = {}) => {
    const lesson = target.lessons[index];
    if (!lesson?.id || !target.owned || !user) return;
    const { pageIndex, pageId } = stepToPage(lesson, stepIndex);
    const current = courseProgress[target.id] || {};
    let entry = {
      ...current, lessonIndex: index, lessonId: lesson.id, pageIndex,
      lessonPages: { ...(current.lessonPages || {}), [lesson.id]: pageIndex },
      lessonPageIds: { ...(current.lessonPageIds || {}), ...(pageId ? { [lesson.id]: pageId } : {}) },
      lessonExercises: exerciseId ? recordExerciseCompletion(current, lesson.id, exerciseId).lessonExercises : current.lessonExercises || {},
      progress: courseCompletionPercent(target.lessons.length, completedLessonIds(current)),
      lastOpenedAt: new Date().toISOString(),
    };
    if (completed) { entry = recordLessonCompletion(entry, lesson.id, target.lessons.length); goodMoment('lesson'); }
    setCourseProgress(old => ({ ...old, [target.id]: entry }));
    api(`/api/progress/${enc(target.id)}`, { method: 'PUT', body: { lessonIndex: index, lessonId: lesson.id, pageIndex, ...(pageId ? { pageId } : {}), completed, ...(exerciseId ? { exerciseId, exerciseCompleted: true } : {}) } })
      .then(data => {
        const { badge, voucher, ...saved } = data;
        setCourseProgress(old => ({ ...old, [target.id]: { ...old[target.id], ...saved } }));
        if (voucher) { setVouchers(list => [voucher, ...list]); notify(t('You finished the course and earned a voucher: {code}. Find it on the course page.', { code: voucher.code })); }
        if (badge) { setBadges(list => [badge, ...list.filter(item => item.bookId !== badge.bookId)]); setEarnedBadge(badge); celebrate({ particles: 220, duration: 3200 }); }
      })
      .catch(e => notify(t('Progress could not be saved: {reason}', { reason: e.message })));
  };

  const canOpenLesson = (b, lesson) => b.owned || b.canManage || lesson?.isPreview === true;
  const startBook = (b, requestedIndex = null, preview = false) => {
    if (!b.lessons?.length) { notify('This book has no lessons yet.'); return; }
    if (!b.owned && !b.canManage) {
      const index = requestedIndex ?? b.lessons.findIndex(lesson => lesson.isPreview);
      if (index < 0 || !b.lessons[index]?.isPreview) { notify('Add this book to your library to start reading.'); return; }
      setActiveId(b.id); setLessonNo(index); setStepNo(0);
      navigate('learn', { activeId: b.id, lessonNo: index });
      return;
    }
    const p = courseProgress[b.id] || {};
    const saved = p.lessonId ? b.lessons.findIndex(l => l.id === p.lessonId) : (p.lessonIndex ?? 0);
    const index = Math.min(Math.max(0, requestedIndex ?? Math.max(0, saved)), b.lessons.length - 1);
    const lesson = b.lessons[index];
    const step = requestedIndex === null && p.lessonId === lesson.id ? pageToStep(lesson, p.lessonPages?.[lesson.id] ?? p.pageIndex, p.lessonPageIds?.[lesson.id]) : 0;
    setActiveId(b.id); setLessonNo(index); setStepNo(step);
    if (b.owned && !preview) saveProgress(b, index, { stepIndex: step });
    navigate('learn', { activeId: b.id, lessonNo: index, stepNo: step });
  };
  const openLessonAt = (index, stepIndex = null, target = book) => {
    if (!target || index < 0 || index >= target.lessons.length) return;
    const lesson = target.lessons[index];
    if (!canOpenLesson(target, lesson)) { notify('Add this book to your library to open this lesson.'); return; }
    const p = courseProgress[target.id] || {};
    const step = stepIndex ?? pageToStep(lesson, p.lessonPages?.[lesson.id] ?? 0, p.lessonPageIds?.[lesson.id]);
    setActiveId(target.id); setLessonNo(index); setStepNo(step);
    if (target.owned) saveProgress(target, index, { stepIndex: step });
    navigate('learn', { activeId: target.id, lessonNo: index, stepNo: step }, view === 'learn');
  };
  const openLesson = index => openLessonAt(index);

  // ---- notes ----
  const saveNote = async (bookId, note) => {
    try {
      const saved = await api('/api/notes', { method: 'POST', body: { bookId, ...note } });
      setNotes(old => ({ ...old, [bookId]: [...(old[bookId] || []).filter(item => item.id !== saved.id), saved] }));
      if (note.kind === 'bookmark') notify(t('Bookmarked.'));
      return true;
    } catch (e) { notify(e.message); return false; }
  };
  const deleteNote = async (bookId, id) => {
    try { await api(`/api/notes/${enc(id)}`, { method: 'DELETE' }); setNotes(old => ({ ...old, [bookId]: (old[bookId] || []).filter(item => item.id !== id) })); } catch (e) { notify(e.message); }
  };

  // Back from the card checkout: wait until the server has heard from Polar, then show what was bought.
  const cardReturn = useRef(launch.card);
  useEffect(() => {
    const back = cardReturn.current;
    if (!back || loadState !== 'ready') return;
    cardReturn.current = null;
    if (back.failed) { notify(t('The card payment did not go through. You can try again.')); return; }
    if (!user) return;
    notify(t('Confirming your payment…'));
    waitForUnlock(back.id).then(async ({ granted, kind }) => {
      if (granted) window.dispatchEvent(new Event(PLAN_CHANGED)); // reloads the courses and the cart
      if (kind === 'course') {
        await refreshBooks().catch(() => {});
        api('/api/orders').then(setOrders).catch(() => {});
        navigate('library');
      }
      if (granted && kind === 'course') celebrate();
      notify(!granted ? t('Your payment went through. It unlocks here as soon as it is confirmed.')
        : kind === 'pass' ? t('Your subscription is active. Enjoy the bots.') : t('The courses are in your library.'));
    });
  }, [loadState, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Google Play (only inside the Android app) ----
  useEffect(() => { startPlayBilling(); startCardPayments(); }, []);
  // the Android app opened: counted once per visit
  useEffect(() => {
    if (!play.inApp) return;
    try { if (sessionStorage.getItem('chessarena-app-open')) return; sessionStorage.setItem('chessarena-app-open', '1'); } catch { /* count anyway */ }
    track('app_open');
  }, [play.inApp, track]);
  useEffect(() => {
    // a purchase paid for but never confirmed (the app closed mid-way) is granted on the next open
    if (!user || !play.inApp || !play.enabled) return;
    restorePlayPurchases().then(n => { if (n) refreshBooks().catch(() => {}); }).catch(() => {});
  }, [user?.id, play.inApp, play.enabled, refreshBooks]);

  // ---- commerce ----
  /**
   * Buying a paid course. On the website it goes into the cart (paid by card or CliQ); in the Android app
   * Google Play's rules apply, so it is bought on the spot through Google Play.
   */
  const buyCourse = async b => {
    // never decide app or website before the check has finished
    const now = play.checked ? play : await startPlayBilling();
    // an instructor's book is bought on its page, from the instructor
    if (!now.inApp && soldByInstructor(b)) { if (view !== 'product') openBook(b); else document.querySelector('.buy-box')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    if (!now.inApp) { if (cart.includes(b.id)) { go('cart'); return; } const ok = await addToLibrary(b); if (ok) go('cart'); return; }
    if (!user) { setReturnAfterAuth('product'); navigate('signin'); notify(t('Sign in to buy this course.')); return; }
    const offer = coursePlayOffer(b.id, now);
    if (!offer) { notify(t('This course is not sold in the app.')); return; }
    try {
      await buyWithPlay(offer);
      await refreshBooks();
      track('purchase', { bookId: b.id });
      celebrate();
      notify(t('The course is yours. Enjoy!'));
    } catch (e) { if (!e.cancelled) notify(e.message); }
  };
  /** What the buy buttons say: the price, in Google Play's currency inside the app. */
  const buyLabel = b => {
    if (!play.inApp && soldByInstructor(b)) return `${t('Buy the course')} — ${formatMoney(Number(b.price) || 0)}`;
    if (!play.inApp) return cart.includes(b.id) ? t('Go to your cart') : `${t('Add the course to my cart')} — ${formatMoney(Number(b.price) || 0)}`;
    const offer = coursePlayOffer(b.id, play);
    return offer ? `${t('Buy the course')} — ${playPriceLabel(offer.price, language)}` : t('Not sold in the app');
  };
  const addToLibrary = async b => {
    if (Number(b.price) === 0) {
      if (!user) { setReturnAfterAuth('product'); navigate('signin'); notify('Sign in to add this free course to your library.'); return false; }
      try {
        await api(`/api/books/${enc(b.id)}/enroll?clientId=${enc(clientId)}`, { method: 'POST' });
        await refreshBooks();
        celebrate();
        notify(t('Added to your library. Enjoy the course!'));
        return true;
      } catch (e) { notify(e.message); return false; }
    }
    try {
      const data = await api('/api/cart', { method: 'POST', body: { clientId, bookId: b.id } });
      setCart(data.items);
      track('add_to_cart', { bookId: b.id });
      notify('Added to your cart.');
      return true;
    } catch (e) {
      notify(e.message);
      // the page was out of date (a redeemed plan, a purchase in another tab): show the truth
      if (e.status === 409) refreshBooks().catch(() => {});
      return false;
    }
  };
  const removeCart = async id => {
    try { const data = await api(`/api/cart/${enc(id)}?clientId=${enc(clientId)}`, { method: 'DELETE' }); setCart(data.items); } catch (e) { notify(e.message); }
  };
  const promoCheckout = async code => {
    track('checkout_start');
    try {
      await api('/api/orders', { method: 'POST', body: { clientId, promoCode: code } });
      setCart([]);
      await refreshBooks();
      api('/api/orders').then(setOrders).catch(() => {});
      api('/api/vouchers').then(setVouchers).catch(() => {});
      celebrate();
      notify(t('The courses are in your library.'));
      navigate('library');
      return true;
    } catch (e) { notify(e.message); return false; }
  };

  // Card checkout: the buyer pays on Polar's page and comes back to /cart or /pricing (see the effect below).
  const cardCheckout = async promoCode => {
    track('checkout_start');
    try { await payByCard({ kind: 'course', promoCode: promoCode || undefined, language }); } catch (e) { notify(e.message); }
  };

  // Paying by CliQ: the server saves a waiting order and returns a WhatsApp link holding it. The tab is
  // opened before the request so the browser does not block it as a pop-up.
  const cliqCheckout = async promoCode => {
    track('checkout_start');
    const win = window.open('', '_blank');
    try {
      const data = await api('/api/orders', { method: 'POST', body: { clientId, whatsapp: true, promoCode: promoCode || undefined, language } });
      setCart([]);
      api('/api/orders').then(setOrders).catch(() => {});
      if (win && data.whatsappUrl) { win.opener = null; win.location.href = data.whatsappUrl; } else win?.close();
      return data;
    } catch (e) { win?.close(); notify(e.message); return null; }
  };

  // ---- auth ----
  const submitAuth = async (event, mode) => {
    event.preventDefault();
    setAuthError(''); setAuthBusy(true);
    try {
      const result = await api(`/api/auth/${mode}`, { method: 'POST', body: { ...authForm, clientId, language } });
      setUser(result.user);
      const rows = await refreshBooks();
      setAuthForm({ name: '', email: '', password: '' });
      const room = (!returnAfterAuth || ['home', 'join'].includes(returnAfterAuth)) && pendingJoin();
      const waiting = !room && (!returnAfterAuth || returnAfterAuth === 'home') && bookWithCode(rows || books);
      if (waiting) setActiveId(waiting);
      const next = room ? 'join' : waiting ? 'product' : mode === 'signup' && (!returnAfterAuth || returnAfterAuth === 'home') ? 'start' : returnAfterAuth || 'home';
      if (room) setActiveId(room);
      navigate(next, room || waiting ? { activeId: room || waiting } : {}, true);
      notify(mode === 'signup' ? 'Your account is ready.' : 'Welcome back.');
    } catch (error) { setAuthError(error.message); } finally { setAuthBusy(false); }
  };
  const signOut = async () => {
    forgetTeach(); forgetJoin();
    await forgetThisDevice();
    await api('/api/auth/signout', { method: 'POST' }).catch(() => {});
    setUser(null);
    await refreshBooks().catch(() => {});
    navigate('home');
    notify('You are signed out.');
  };

  // ---- admin ----
  // `all`: the course in every language; otherwise only this edition (a translation).
  const removeBook = async (id, { all = false } = {}) => {
    try {
      const result = await api(`/api/books/${enc(id)}${all ? '?editions=all' : ''}`, { method: 'DELETE' });
      const gone = new Set(result?.ids || [id]);
      setBooks(list => list.filter(b => !gone.has(b.id)));
      await refreshBooks().catch(() => {});
      notify(gone.size > 1 ? 'The book and its other language version were deleted.' : 'Book deleted.');
    } catch (e) { notify(e.message); }
  };
  const saveHero = async () => {
    try { const data = await api('/api/settings', { method: 'PUT', body: { heroImage: heroDraft } }); setHeroImage(data.heroImage); notify('Home page image saved.'); } catch (e) { notify(e.message); }
  };
  const saveBrand = async () => {
    try { const data = await api('/api/settings', { method: 'PUT', body: { brand: normalizeBrand(brandDraft) } }); setBrand(data.brand); setBrandDraft(data.brand); notify('Brand saved.'); } catch (e) { notify(e.message); }
  };
  const saveHome = async () => {
    try {
      const normalized = normalizeHome(homeDraft);
      const data = await api('/api/settings', { method: 'PUT', body: { home: normalized } });
      const saved = data.home || normalized;
      setHome(saved); setHomeDraft(saved);
      notify('Home page saved.');
      return true;
    } catch (e) { notify(e.message); return false; }
  };
  const saveSupport = async next => {
    try { const data = await api('/api/settings', { method: 'PUT', body: { support: next } }); setSupport(data.support || next); notify('Help page saved.'); return true; } catch (e) { notify(e.message); return false; }
  };
  const saveAppearance = async next => {
    try { const data = await api('/api/settings', { method: 'PUT', body: { appearance: next } }); setAppearance(data.appearance || next); setAppearanceDraft(null); notify('Backgrounds saved.'); return true; } catch (e) { notify(e.message); return false; }
  };
  const saveFooter = async next => {
    try { const data = await api('/api/settings', { method: 'PUT', body: { footer: next } }); setFooter(data.footer || next); notify('Footer saved.'); return true; } catch (e) { notify(e.message); return false; }
  };
  const savePages = async next => {
    try { const data = await api('/api/settings', { method: 'PUT', body: { pages: next } }); setPages(data.pages || next); notify('Page published.'); return true; } catch (e) { notify(e.message); return false; }
  };
  const saveCurrency = async next => {
    try { const data = await api('/api/settings', { method: 'PUT', body: { currency: next } }); setCurrencyState(data.currency || next); notify('Currency saved.'); return true; } catch (e) { notify(e.message); return false; }
  };
  // `changes`: a role, or { role?, share? } (an instructor's share in percent)
  const updateUserRole = async (id, changes) => {
    const body = typeof changes === 'string' ? { role: changes } : changes;
    try {
      const data = await api(`/api/admin/users/${enc(id)}`, { method: 'PATCH', body });
      setAdminUsers(list => list.map(u => (u.id === id ? data : u)));
      notify(body.role ? 'Role updated.' : 'Share saved.');
      if (body.role) refreshBooks();
      return data;
    } catch (e) { notify(e.message); return null; }
  };

  // Shelves show each course once, in the app's language when that edition exists.
  const shelfBooks = useMemo(() => localizeBooks(books.filter(b => !b.draftOf), language), [books, language]);
  const owned = useMemo(() => shelfBooks.filter(b => b.owned), [shelfBooks]);
  const progressFor = id => courseProgress[id];
  const cartBooks = cart.map(id => books.find(b => b.id === id)).filter(Boolean);
  const badgeFor = id => badges.find(item => item.bookId === id) || null;
  // The voucher earned by finishing this course, in either language edition.
  const voucherFor = b => { const ids = [b.id, ...(b.editions || []).map(e => e.id)]; return vouchers.find(v => ids.includes(v.earnedFrom)) || null; };
  const homeProps = { books: shelfBooks, user, owned, progressFor, heroImage, home, go, openBook, prefs, continueBook: b => startBook(b), openEvent: eventProps.openEvent };

  // Pages edited in Site settings → Pages: sections the admin added around the page's own content.
  const pageKey = loadState === 'ready' && (user || !['library', 'review', 'account'].includes(view)) ? pageKeyFor(view) : '';
  const editedSections = pageKey ? pageSections(pages, pageKey) : null;
  const pageCopy = editedSections?.find(section => section.type === 'page')?.content || {};
  const follow = target => {
    if (typeof target === 'string' && target.startsWith('book:')) {
      const found = books.find(item => item.id === target.slice(5));
      if (found) openBook(found); else go('store');
      return;
    }
    go(target);
  };
  let page;
  if (loadState === 'loading') page = <PageSkeleton view={view} />;
  else if (loadState === 'error') page = <div className="page"><EmptyState page glyph={<KingGlyph />} title={t('The server could not be reached')} action={<button className="btn" onClick={() => window.location.reload()}>{t('Try again')}</button>}>{t('Check your internet connection, then reload the page.')}</EmptyState></div>;
  else if (view === 'home') page = <Home {...homeProps} />;
  else if (view === 'store') page = <Catalog books={shelfBooks} filters={shelf} setFilters={setShelf} progressFor={progressFor} openBook={openBook} go={go} />;
  else if (view === 'start') page = <GetStarted books={shelfBooks} prefs={prefs} setPrefs={setPrefs} user={user} go={go} openBook={openBook} tryLesson={(b, index) => startBook(b, index, true)} track={track} />;
  else if (view === 'product' && book) {
    page = (
      <Product
        book={book} books={books} progress={progressFor(book.id)} inCart={cart.includes(book.id)} go={go} startBook={startBook} addToLibrary={addToLibrary}
        playBuy={play.inApp ? { offer: coursePlayOffer(book.id, play), checked: play.checked, buy: () => buyCourse(book) } : null}
        openStudio={() => { setStudioBook(book.id); go('editor'); }} openBook={openBook}
        notes={notes[book.id] || []} openLessonAt={(index, step) => openLessonAt(index, step)} badge={badgeFor(book.id)} voucher={voucherFor(book)} brand={brand} notify={notify} cliqOn={Boolean(payments.whatsapp)} onReviewsChange={() => refreshBooks().catch(() => {})}
        openInstructor={handle => openEventView('instructor', handle)}
        user={user} language={language} onSignIn={(mode = 'signin') => { setReturnAfterAuth('product'); navigate(mode); }}
        onBought={async () => { await refreshBooks(); celebrate(); notify(t('Added to your library. Enjoy the course!')); }}
        practice={<PracticeButton book={book} clientId={clientId} onOpen={() => openPractice(book)} {...unlockFor(book)} />}
        road={<RoadBanner key={`${book.id}-${user?.id || ''}`} book={book} user={user} onOpen={() => openRoad(book)} />}
      />
    );
  } else if (view === 'puzzles' && book) {
    page = <PuzzleRoad key={`${book.id}-${user?.id || ''}`} book={book} user={user} notify={notify} onBack={() => openBook(book)} onOpenLesson={openLessonAt}
      onSignIn={() => { setReturnAfterAuth('puzzles'); navigate('signin'); }} onShare={() => track('share_result', { bookId: book.id })} />;
  } else if (view === 'practice' && book) {
    const lineLesson = practiceLine ? book.lessons?.[lessonNo] : null;
    page = <PracticeGame key={`${book.id}-${lineLesson?.id || 'book'}`} book={book} clientId={clientId} user={user} notify={notify}
      lessonId={lineLesson?.id ?? null} autostart={practiceStart}
      onOpenLine={(id, mode) => { const index = book.lessons.findIndex(l => l.id === id); if (index >= 0) openLine(book, index, mode, true); }} onSignIn={() => { setReturnAfterAuth('product'); navigate('signin'); }} onBack={() => (practiceFromApp ? window.history.back() : openBook(book))} {...unlockFor(book)} />;
  } else if (view === 'learn' && book?.lessons?.length) {
    const ownedHere = Boolean(book.owned && user);
    const price = Number(book.price) || 0;
    page = (
      <LessonReader
        key={`${book.id}-${lessonNo}`}
        book={book}
        lessonIndex={lessonNo}
        initialStep={stepNo}
        progress={progressFor(book.id)}
        canSave={ownedHere}
        preview={!book.owned}
        onExit={() => openBook(book)}
        onOpenLesson={openLesson}
        onOpenAt={(index, step) => openLessonAt(index, step)}
        onStepChange={index => { setStepNo(index); saveProgress(book, lessonNo, { stepIndex: index }); }}
        onExerciseSolved={id => saveProgress(book, lessonNo, { stepIndex: stepNo, exerciseId: id })}
        onFinishLesson={() => saveProgress(book, lessonNo, { stepIndex: stepNo, completed: true })}
        notes={ownedHere ? notes[book.id] || [] : null}
        onSaveNote={note => saveNote(book.id, note)}
        onDeleteNote={id => deleteNote(book.id, id)}
        onReport={({ lesson, stepIndex }) => setReport({ bookId: book.id, context: `${book.title} › ${lesson.title} › ${t('Step')} ${stepIndex + 1}` })}
        onTrack={(name, extra) => track(name, { bookId: book.id, ...extra })}
        onEnroll={book.owned || book.canManage ? null : async () => { if (price > 0) await buyCourse(book); else await addToLibrary(book); }}
        enrollLabel={price ? buyLabel(book) : t('Add the full course to my library — free')}
        practice={<PracticeButton book={book} clientId={clientId} placement="reader" onOpen={() => openPractice(book)} {...unlockFor(book)} />}
        lineCard={lesson => <LineCard book={book} lesson={lesson} clientId={clientId} onPlay={mode => openLine(book, book.lessons.indexOf(lesson), mode)} {...unlockFor(book)} />}
      />
    );
  } else if (view === 'library' && user) page = <Library owned={owned} progressFor={progressFor} orders={orders} startBook={startBook} go={go} openBook={openBook} badges={badges} brand={brand} payments={payments} user={user} inApp={play.inApp} notify={notify}
    openHomework={row => { const target = books.find(b => b.id === row.bookId); if (!target) return; const index = target.lessons.findIndex(l => l.id === row.lessonId); if (row.hasBook && index >= 0) openLessonAt(index, null, target); else openBook(target); }} />;
  else if (view === 'cart') page = <Cart items={cartBooks} removeItem={removeCart} go={go} openBook={openBook} clientId={clientId} user={user} onPromoCheckout={promoCheckout} onCardCheckout={cardCheckout} payments={payments} onCliqCheckout={cliqCheckout} inApp={play.inApp} vouchers={vouchers} />;
  else if (view === 'account' && user) page = <Account user={user} go={go} signOut={signOut} notify={notify} badges={badges} onUser={setUser} mailOn={mailOn} language={language} currency={{ code: readIn, chosen: chosenCurrency, choose: chooseCurrency }} />;
  else if (view === 'signin' || view === 'signup') page = <Auth mode={view} form={authForm} setForm={setAuthForm} error={authError} busy={authBusy} onSubmit={submitAuth} go={go} googleAuth={googleAuth} />;
  else if (view === 'recover') page = <RecoverPage go={go} support={support} language={language} />;
  else if (view === 'reset') page = <ResetPage token={launch.reset} onDone={async next => { setUser(next); await refreshBooks(); navigate('library', {}, true); notify(t('Your new password is saved. Welcome back.')); }} />;
  else if (view === 'help') page = <HelpPage support={support} user={user} clientId={clientId} go={go} />;
  else if (view === 'deleteAccount') page = <DeleteAccountPage user={user} go={go} />;
  else if (view === 'review' && user) page = <Practice notify={notify} onDueChange={setDueCount} onOpenBook={id => { const found = books.find(item => item.id === id); if (found) openBook(found); }} />;
  else if (view === 'instructor' && activeId) page = <InstructorPage key={activeId} handle={activeId} books={books} language={language} openBook={openBook} go={go} setTitle={setPageTitle} />;
  else if (view === 'join' && activeId) {
    page = <JoinPage key={activeId} code={activeId} user={user} go={go} signIn={mode => { setReturnAfterAuth('join'); setAuthError(''); navigate(mode); }}
      onJoined={async room => { await refreshBooks().catch(() => {}); navigate('library'); notify(t('You joined “{name}”.', { name: room.name })); }} />;
  }
  else if (view === 'teach') {
    page = <TeachPage key={user?.id || 'visitor'} user={user} canAuthor={canAuthor} language={language} go={go} track={track} notify={notify} onUser={setUser}
      signUp={() => { setReturnAfterAuth('teach'); setAuthError(''); navigate('signup'); }}
      onStarted={async next => { if (!pendingTeach()) rememberTeach(); setUser(old => ({ ...old, role: next.role })); await refreshBooks().catch(() => {}); navigate('editor'); }} />;
  }
  else if (view === 'partners') page = <PartnersPage language={language} />;
  else if (view === 'pricing') page = <Pricing user={user} go={go} notify={notify} />;
  else if (view === 'terms' || view === 'privacy' || view === 'refunds') page = <LegalPage view={view} language={language} brand={brand} support={support} footer={footer} go={go} />;
  else if (view === 'games' && user) page = <MyGames user={user} notify={notify} go={go} />;
  else if (view === 'events') page = <EventsPage {...eventProps} />;
  else if (view === 'event' && activeId) page = <EventPage key={activeId} slug={activeId} {...eventProps} />;
  else if (view === 'organizer' && activeId) page = <OrganizerPage key={activeId} handle={activeId} {...eventProps} />;
  else if ((view === 'eventNew' || (view === 'eventEdit' && activeId)) && user) {
    // One form for both: once a new event's first save gives it an address, the address changes and the form stays.
    page = <EventForm key="event-form" slug={view === 'eventEdit' ? activeId : null} {...eventProps} onSlug={slug => {
      const state = { view: 'eventEdit', activeId: slug, lessonNo: 0, stepNo: 0, line: false };
      window.history.replaceState(state, '', pathFor(state));
      setActiveId(slug); setView('eventEdit');
    }} />;
  }
  else if (view === 'eventManage' && user && activeId) page = <EventManage key={activeId} slug={activeId} mailOn={mailOn} {...eventProps} />;
  else if (view === 'myEvents' && user) page = <MyEvents {...eventProps} />;
  else if (view === 'guess') page = <GuessElo user={user} go={go} notify={notify} clientId={clientId} />;
  else if (view === 'evaluate') page = <EvaluatePage user={user} go={go} notify={notify} clientId={clientId} />;
  else if (view === 'puzzleHome' || view === 'puzzlePlay') {
    page = <Puzzles key={user?.id || 'visitor'} user={user} view={view === 'puzzlePlay' ? 'play' : 'home'} play={activeId} language={language} go={go} notify={notify}
      open={id => { setActiveId(id); track('puzzles_open', { stepId: id }); navigate('puzzlePlay', { activeId: id }); }} onSignIn={id => { setActiveId(id); setReturnAfterAuth('puzzlePlay'); setAuthError(''); navigate('signin', { activeId: id }); }} />;
  }
  else if (view === 'bots') page = <BotPage copy={pageCopy} user={user} go={go} notify={notify} shareToken={botShare} clearShareToken={() => setBotShare('')} />;
  else if (view === 'editor' && canAuthor) {
    page = (
      <Studio
        books={books.filter(b => b.canManage)}
        user={user}
        isAdmin={user.role === 'admin'}
        initialBookId={studioBook}
        refreshBooks={refreshBooks}
        patchBook={patchBook}
        removeBook={removeBook}
        openBookPage={id => { setActiveId(id); navigate('product', { activeId: id }); }}
        openPractice={id => { const target = books.find(b => b.id === id); if (target) openPractice(target); }}
        readAsStudent={async id => {
          // Fresh from the server so the reader shows every saved edit, drafts included.
          const fresh = withObjectives(await refreshBooks()).find(b => b.id === id);
          if (fresh) startBook(fresh, 0, true);
        }}
        notify={notify}
        site={{ heroDraft, setHeroDraft, saveHero, heroImage, home, homeDraft, setHomeDraft, saveHome, brand, brandDraft, setBrandDraft, saveBrand, adminUsers, updateUserRole, support, saveSupport, appearance, setAppearanceDraft, saveAppearance, footer, saveFooter, currency, saveCurrency, pages, savePages, books, user, progressFor, partnersVisible, setPartnersVisible }}
      />
    );
  } else if (view === 'notfound') {
    page = <div className="page"><EmptyState page glyph="♞" title={t('Page not found')} action={<><button className="btn btn-primary" onClick={() => go('store')}>{t('Browse courses')}</button> <button className="btn btn-quiet" onClick={() => go('home')}>{t('Go to the home page')}</button></>}>{t('This address does not match any page. The course may have been moved or unpublished.')}</EmptyState></div>;
  } else if (['library', 'review', 'account', 'editor', 'product', 'learn'].includes(view)) {
    page = <div className="page loading" aria-busy="true"><span className="spinner" /></div>;
  } else page = <Home {...homeProps} />;

  if (editedSections && editedSections.length > 1) {
    const own = page;
    page = (
      <HomeSections
        home={{ ...home, sections: editedSections }} books={shelfBooks} user={user} owned={owned} progressFor={progressFor} heroImage={heroImage} prefs={prefs}
        follow={follow} continueBook={b => startBook(b)} openEvent={eventProps.openEvent} renderPage={() => own}
        renderCard={book => <BookCard key={book.id} book={book} progress={progressFor(book.id)} onOpen={openBook} />}
      />
    );
  }
  const immersive = view === 'learn' || view === 'editor';
  const shownAppearance = appearanceDraft || appearance;
  return (
    <div className={`app ${immersive ? 'is-immersive' : ''} ${shownAppearance.page.backgroundImage ? 'has-app-image' : ''} ${shownAppearance.page.fixed ? 'is-bg-fixed' : ''}`} style={{ '--brand': brand.primary, '--brand-strong': darkenHex(brand.primary), ...appearanceVars(shownAppearance, dark) }}>
      <a className="skip" href="#main">{t('Skip to content')}</a>
      <Nav
        brand={brand} view={view} go={go} user={user} cartCount={play.inApp ? 0 : cart.length} inApp={play.inApp} dueCount={dueCount} canAuthor={canAuthor} showPartners={partnersVisible}
        dark={dark} toggleTheme={() => { const next = !dark; writeStore('chessarena-theme', next ? 'dark' : 'light'); setDark(next); }}
        language={language} setLanguage={setLanguage} query={shelf.query} setQuery={setQuery} signOut={signOut}
      />
      {!online && <div className="offline-banner" role="status">{t('You are offline. Your progress and edits will be saved when the connection returns.')}</div>}
      <main id="main" key={language}>
        {view === 'home' && user && <Suspense fallback={null}><DailyReminderOffer inApp={play.inApp} notify={notify} /></Suspense>}
        <ErrorBoundary resetKey={`${view} ${activeId} ${lessonNo}`}>
          <Suspense fallback={<div className="page loading" aria-busy="true"><span className="spinner" /></div>}>{page}</Suspense>
        </ErrorBoundary>
      </main>
      {!immersive && (
        <SiteFooter footer={footer} brand={brand} user={user} go={go} showPartners={partnersVisible} support={support} hasImage={Boolean(shownAppearance.footer.backgroundImage)} onReport={() => setReport({ bookId: null, context: view })} />
      )}
      {report && <ReportDialog user={user} clientId={clientId} context={report.context} bookId={report.bookId} onClose={() => setReport(null)} />}
      {earnedBadge && (
        <Dialog title={t('You earned a badge!')} onClose={() => setEarnedBadge(null)} footer={<><button className="btn btn-quiet" onClick={() => setEarnedBadge(null)}>{t('Close')}</button><button className="btn btn-primary" onClick={() => { setEarnedBadge(null); go('library'); }}>{t('See all my badges')}</button></>}>
          <p className="muted">{t('Congratulations — you finished the course and passed its quizzes.')}</p>
          <BadgeCard badge={earnedBadge} brandName={brand.name} accent={brand.primary} />
        </Dialog>
      )}
      {play.inApp && <Suspense fallback={null}><RatePrompt track={track} /></Suspense>}
      {toast && <div className="toast" role="status"><span>{t(toast)}</span><button className="icon-btn icon-btn-sm" onClick={() => setToast('')} aria-label={t('Dismiss')}><X size={14} /></button></div>}
    </div>
  );
}
