import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { api, enc } from './api.js';
import Nav from './Nav.jsx';
import { DEFAULT_BRAND, darkenHex, normalizeBrand } from '../branding/brand.js';
import { DEFAULT_HOME, normalizeHome } from '../branding/home.js';
import { directionFor, t } from '../i18n.js';
import { pageToStep, stepToPage } from '../courses/steps.js';
import { courseCompletionPercent, completedLessonIds, recordExerciseCompletion, recordLessonCompletion } from '../progress/completion.js';
import { Account, Auth, Cart, Catalog, Home, Library, Product } from '../store/pages.jsx';
import LessonReader from '../reader/LessonReader.jsx';
import Studio from '../studio/Studio.jsx';
import Practice from '../practice/Practice.jsx';
import { EmptyState } from '../ui/common.jsx';

function readStore(key) { try { return localStorage.getItem(key); } catch { return null; } }
function writeStore(key, value) { try { localStorage.setItem(key, value); } catch { /* private mode */ } }
function getClientId() {
  let id = readStore('press-client-id');
  if (!id) { id = globalThis.crypto?.randomUUID?.() || `local-${Date.now()}-${Math.random().toString(36).slice(2)}`; writeStore('press-client-id', id); }
  return id;
}
const withObjectives = rows => rows.map(b => ({ ...b, objectives: b.objectives || [], lessons: b.lessons || [], chapterList: b.chapterList || [] }));

export default function App() {
  const [clientId] = useState(getClientId);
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
  const [adminUsers, setAdminUsers] = useState([]);

  const [view, setView] = useState('home');
  const [activeId, setActiveId] = useState(null);
  const [lessonNo, setLessonNo] = useState(0);
  const [stepNo, setStepNo] = useState(0);
  const [studioBook, setStudioBook] = useState(null);
  const [returnAfterAuth, setReturnAfterAuth] = useState('home');

  const [dark, setDark] = useState(() => readStore('chessarena-theme') === 'dark');
  const [language, setLanguage] = useState(() => (readStore('chessarena-language') === 'ar' ? 'ar' : 'en'));
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [level, setLevel] = useState('All');
  const [toast, setToast] = useState('');
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const notify = useCallback(message => setToast(message), []);
  const book = books.find(b => b.id === activeId) || null;
  const canAuthor = ['admin', 'instructor'].includes(user?.role);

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
        if (!readStore('chessarena-theme')) setDark(nextBrand.theme === 'dark');
        setLoadState('ready');
      } catch {
        if (live) setLoadState('error');
      }
    })();
    return () => { live = false; };
  }, [clientId]);

  useEffect(() => {
    let live = true;
    api(`/api/cart?clientId=${enc(clientId)}`).then(items => { if (live) setCart(items); }).catch(() => {});
    if (user) {
      api('/api/progress').then(p => { if (live) setCourseProgress(p); }).catch(() => {});
      api('/api/orders').then(o => { if (live) setOrders(o); }).catch(() => {});
      if (user.role === 'admin') api('/api/admin/users').then(u => { if (live) setAdminUsers(u); }).catch(() => {});
    } else { setCourseProgress({}); setOrders([]); setAdminUsers([]); }
    return () => { live = false; };
  }, [clientId, user?.id]);

  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }, [dark]);
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = directionFor(language);
    writeStore('chessarena-language', language);
  }, [language]);
  useEffect(() => { if (!toast) return undefined; const id = setTimeout(() => setToast(''), 3200); return () => clearTimeout(id); }, [toast]);

  // ---- navigation (with browser history) ----
  const navigate = (next, extra = {}, replace = false) => {
    const state = { view: next, activeId: extra.activeId ?? activeId, lessonNo: extra.lessonNo ?? lessonNo };
    if (replace) window.history.replaceState(state, ''); else window.history.pushState(state, '');
    setView(next);
    window.scrollTo({ top: 0 });
  };
  useEffect(() => {
    window.history.replaceState({ view: 'home', activeId: null, lessonNo: 0 }, '');
    const onPop = event => {
      const s = event.state;
      if (!s?.view) return;
      setActiveId(s.activeId);
      setLessonNo(s.lessonNo || 0);
      setView(s.view);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const go = next => {
    if (next === 'editor' && !canAuthor) { notify('Instructor access required.'); return; }
    if ((next === 'review' || next === 'library') && !user) { setReturnAfterAuth(next); navigate('signin'); return; }
    if (next === 'signin' || next === 'signup') { setAuthError(''); if (!['signin', 'signup'].includes(view)) setReturnAfterAuth(view === 'product' ? 'product' : 'home'); }
    navigate(next);
  };
  const openBook = b => { setActiveId(b.id); navigate('product', { activeId: b.id }); };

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
    if (completed) entry = recordLessonCompletion(entry, lesson.id, target.lessons.length);
    setCourseProgress(old => ({ ...old, [target.id]: entry }));
    api(`/api/progress/${enc(target.id)}`, { method: 'PUT', body: { lessonIndex: index, lessonId: lesson.id, pageIndex, ...(pageId ? { pageId } : {}), completed, ...(exerciseId ? { exerciseId, exerciseCompleted: true } : {}) } })
      .then(data => setCourseProgress(old => ({ ...old, [target.id]: { ...old[target.id], ...data } })))
      .catch(e => notify(`Progress could not be saved: ${e.message}`));
  };

  const startBook = (b, requestedIndex = null, preview = false) => {
    if (!b.owned && !b.canManage) { notify('Add this book to your library to start reading.'); return; }
    if (!b.lessons?.length) { notify('This book has no lessons yet.'); return; }
    const p = courseProgress[b.id] || {};
    const saved = p.lessonId ? b.lessons.findIndex(l => l.id === p.lessonId) : (p.lessonIndex ?? 0);
    const index = Math.min(Math.max(0, requestedIndex ?? Math.max(0, saved)), b.lessons.length - 1);
    const lesson = b.lessons[index];
    const step = requestedIndex === null && p.lessonId === lesson.id ? pageToStep(lesson, p.lessonPages?.[lesson.id] ?? p.pageIndex, p.lessonPageIds?.[lesson.id]) : 0;
    setActiveId(b.id); setLessonNo(index); setStepNo(step);
    if (b.owned && !preview) saveProgress(b, index, { stepIndex: step });
    navigate('learn', { activeId: b.id, lessonNo: index });
  };
  const openLesson = index => {
    if (!book || index < 0 || index >= book.lessons.length) return;
    const lesson = book.lessons[index];
    const p = courseProgress[book.id] || {};
    const step = pageToStep(lesson, p.lessonPages?.[lesson.id] ?? 0, p.lessonPageIds?.[lesson.id]);
    setLessonNo(index); setStepNo(step);
    if (book.owned) saveProgress(book, index, { stepIndex: step });
    navigate('learn', { lessonNo: index }, true);
  };

  // ---- commerce ----
  const addToLibrary = async b => {
    if (Number(b.price) === 0) {
      if (!user) { setReturnAfterAuth('product'); navigate('signin'); notify('Sign in to add this free course to your library.'); return; }
      try {
        await api(`/api/books/${enc(b.id)}/enroll?clientId=${enc(clientId)}`, { method: 'POST' });
        await refreshBooks();
        notify('Added to your library.');
      } catch (e) { notify(e.message); }
      return;
    }
    try { const data = await api('/api/cart', { method: 'POST', body: { clientId, bookId: b.id } }); setCart(data.items); notify('Added to your cart.'); } catch (e) { notify(e.message); }
  };
  const removeCart = async id => {
    try { const data = await api(`/api/cart/${enc(id)}?clientId=${enc(clientId)}`, { method: 'DELETE' }); setCart(data.items); } catch (e) { notify(e.message); }
  };

  // ---- auth ----
  const submitAuth = async (event, mode) => {
    event.preventDefault();
    setAuthError(''); setAuthBusy(true);
    try {
      const result = await api(`/api/auth/${mode}`, { method: 'POST', body: authForm });
      setUser(result.user);
      await refreshBooks();
      setAuthForm({ name: '', email: '', password: '' });
      navigate(returnAfterAuth || 'home', {}, true);
      notify(mode === 'signup' ? 'Your account is ready.' : 'Welcome back.');
    } catch (error) { setAuthError(error.message); } finally { setAuthBusy(false); }
  };
  const signOut = async () => {
    await api('/api/auth/signout', { method: 'POST' }).catch(() => {});
    setUser(null);
    await refreshBooks().catch(() => {});
    navigate('home');
    notify('You are signed out.');
  };

  // ---- admin ----
  const removeBook = async id => {
    try { await api(`/api/books/${enc(id)}`, { method: 'DELETE' }); setBooks(all => all.filter(b => b.id !== id)); notify('Book deleted.'); } catch (e) { notify(e.message); }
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
  const updateUserRole = async (id, role) => {
    try { const data = await api(`/api/admin/users/${enc(id)}`, { method: 'PATCH', body: { role } }); setAdminUsers(list => list.map(u => (u.id === id ? data : u))); notify('Role updated.'); } catch (e) { notify(e.message); }
  };

  const owned = useMemo(() => books.filter(b => b.owned), [books]);
  const progressFor = id => courseProgress[id];
  const cartBooks = cart.map(id => books.find(b => b.id === id)).filter(Boolean);

  let page;
  if (loadState === 'loading') page = <div className="page loading" aria-busy="true"><span className="spinner" /></div>;
  else if (loadState === 'error') page = <div className="page"><EmptyState glyph="♚" title="The server could not be reached" action={<button className="btn" onClick={() => window.location.reload()}>Try again</button>}>Check that the API and PostgreSQL are running, then reload.</EmptyState></div>;
  else if (view === 'home') page = <Home books={books} user={user} owned={owned} progressFor={progressFor} heroImage={heroImage} home={home} go={go} openBook={openBook} continueBook={b => startBook(b)} />;
  else if (view === 'store') page = <Catalog books={books} query={query} setQuery={setQuery} category={category} setCategory={setCategory} level={level} setLevel={setLevel} progressFor={progressFor} openBook={openBook} />;
  else if (view === 'product' && book) page = <Product book={book} progress={progressFor(book.id)} inCart={cart.includes(book.id)} go={go} startBook={startBook} addToLibrary={addToLibrary} openStudio={() => { setStudioBook(book.id); go('editor'); }} />;
  else if (view === 'learn' && book?.lessons?.length) {
    page = (
      <LessonReader
        key={`${book.id}-${lessonNo}`}
        book={book}
        lessonIndex={lessonNo}
        initialStep={stepNo}
        progress={progressFor(book.id)}
        canSave={Boolean(book.owned && user)}
        preview={!book.owned}
        onExit={() => openBook(book)}
        onOpenLesson={openLesson}
        onStepChange={index => { setStepNo(index); saveProgress(book, lessonNo, { stepIndex: index }); }}
        onExerciseSolved={id => saveProgress(book, lessonNo, { stepIndex: stepNo, exerciseId: id })}
        onFinishLesson={() => saveProgress(book, lessonNo, { stepIndex: stepNo, completed: true })}
      />
    );
  } else if (view === 'library' && user) page = <Library owned={owned} progressFor={progressFor} orders={orders} startBook={startBook} go={go} openBook={openBook} />;
  else if (view === 'cart') page = <Cart items={cartBooks} removeItem={removeCart} go={go} openBook={openBook} />;
  else if (view === 'account' && user) page = <Account user={user} go={go} signOut={signOut} />;
  else if (view === 'signin' || view === 'signup') page = <Auth mode={view} form={authForm} setForm={setAuthForm} error={authError} busy={authBusy} onSubmit={submitAuth} go={go} />;
  else if (view === 'review' && user) page = <Practice notify={notify} />;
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
        notify={notify}
        site={{ heroDraft, setHeroDraft, saveHero, heroImage, home, homeDraft, setHomeDraft, saveHome, brand, brandDraft, setBrandDraft, saveBrand, adminUsers, updateUserRole }}
      />
    );
  } else page = <Home books={books} user={user} owned={owned} progressFor={progressFor} heroImage={heroImage} home={home} go={go} openBook={openBook} continueBook={b => startBook(b)} />;

  const immersive = view === 'learn' || view === 'editor';
  return (
    <div className={`app ${immersive ? 'is-immersive' : ''}`} style={{ '--brand': brand.primary, '--brand-strong': darkenHex(brand.primary) }}>
      <a className="skip" href="#main">Skip to content</a>
      <Nav
        brand={brand} view={view} go={go} user={user} cartCount={cart.length} canAuthor={canAuthor}
        dark={dark} toggleTheme={() => { const next = !dark; writeStore('chessarena-theme', next ? 'dark' : 'light'); setDark(next); }}
        language={language} setLanguage={setLanguage} query={query} setQuery={setQuery} signOut={signOut}
      />
      <main id="main" key={language}>{page}</main>
      {!immersive && (
        <footer className="site-foot">
          <span>{brand.name}</span>
          <span className="muted">Interactive chess books</span>
        </footer>
      )}
      {toast && <div className="toast" role="status"><span>{toast}</span><button className="icon-btn icon-btn-sm" onClick={() => setToast('')} aria-label="Dismiss"><X size={14} /></button></div>}
    </div>
  );
}
