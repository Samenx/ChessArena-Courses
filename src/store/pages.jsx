import React, { useMemo } from 'react';
import { ArrowRight, BookOpen, Check, Lock, PenLine, Shield, ShoppingBag } from 'lucide-react';
import { lessonStatus, stepKind, stepsFromLesson } from '../courses/steps.js';
import { completedLessonIds, lessonIsComplete } from '../progress/completion.js';
import { t } from '../i18n.js';
import ExerciseStep from '../reader/ExerciseStep.jsx';
import Prose, { InlineText } from '../ui/Prose.jsx';
import { DEFAULT_HOME } from '../branding/home.js';
import { BookCover, EmptyState, Price, Progress } from '../ui/common.jsx';

export function lessonCount(book) { return book.lessons?.length || 0; }

export function BookCard({ book, progress, onOpen }) {
  const owned = book.owned;
  const pct = progress?.progress || 0;
  return (
    <button className="book-card" onClick={() => onOpen(book)}>
      <BookCover book={book} />
      <span className="book-card-body">
        <b className="book-card-title">{book.title}</b>
        <span className="book-card-author">{book.author}</span>
        <span className="book-card-meta">{book.level} · {lessonCount(book) || 'No'} {lessonCount(book) === 1 ? 'lesson' : 'lessons'}</span>
        {owned
          ? <span className="book-card-owned"><Progress value={pct} small /><small>{pct ? `${pct}%` : t('Start learning')}</small></span>
          : <Price book={book} />}
      </span>
    </button>
  );
}

export function Home({ books, user, owned, progressFor, heroImage, home = DEFAULT_HOME, go, openBook, continueBook }) {
  const puzzle = useMemo(() => ({ id: 'home-puzzle', type: 'exercise', ...home.puzzle }), [home.puzzle]);
  const showSecondary = home.secondaryLabel && !(user && ['signup', 'signin'].includes(home.secondaryTarget));
  const recent = useMemo(() => owned.slice().sort((a, b) => new Date(progressFor(b.id)?.lastOpenedAt || 0) - new Date(progressFor(a.id)?.lastOpenedAt || 0))[0], [owned]);
  const shelf = books.filter(b => b.status === 'published').slice(0, 8);
  return (
    <div className="home">
      {recent && (
        <section className="page continue-strip">
          <BookCover book={recent} size="sm" />
          <div>
            <span className="eyebrow">{t('Continue studying')}</span>
            <b>{recent.title}</b>
            <Progress value={progressFor(recent.id)?.progress || 0} small />
          </div>
          <button className="btn btn-primary" onClick={() => continueBook(recent)}>{t('Continue')} <ArrowRight size={16} className="flip-rtl" /></button>
        </section>
      )}
      <section className={`page hero ${home.showPuzzle ? '' : 'hero-solo'}`} style={heroImage ? { '--hero-image': `url(${heroImage})` } : undefined}>
        <div className="hero-copy">
          <h1 dir="auto"><InlineText text={home.title} /></h1>
          {home.subtitle && <p className="lede" dir="auto">{home.subtitle}</p>}
          <div className="hero-actions">
            <button className="btn btn-primary btn-lg" onClick={() => go(home.primaryTarget)}>{home.primaryLabel} <ArrowRight size={17} className="flip-rtl" /></button>
            {showSecondary && <button className="btn btn-lg" onClick={() => go(home.secondaryTarget)}>{home.secondaryLabel}</button>}
          </div>
        </div>
        {home.showPuzzle && (
          <div className="hero-demo">
            <ExerciseStep
              step={puzzle}
              renderLayout={({ board, text }) => (
                <div className="demo">
                  <div className="demo-board">{board}</div>
                  <div className="demo-text">{text}</div>
                </div>
              )}
            />
          </div>
        )}
      </section>
      <section className="page section">
        <header className="section-head">
          <h2>{t('Choose your next study')}</h2>
          <button className="link" onClick={() => go('store')}>{t('Browse all courses')} <ArrowRight size={14} className="flip-rtl" /></button>
        </header>
        {shelf.length ? (
          <div className="book-grid">{shelf.map(book => <BookCard key={book.id} book={book} progress={progressFor(book.id)} onOpen={openBook} />)}</div>
        ) : <EmptyState title="The shelves are being stocked">New courses will appear here soon.</EmptyState>}
      </section>
      <section className="page section how">
        <div><span className="how-num">1</span><b>Read</b><p>Short explanations next to the board, written by the author.</p></div>
        <div><span className="how-num">2</span><b>Play</b><p>Find the move yourself. Wrong tries get feedback, not just a red cross.</p></div>
        <div><span className="how-num">3</span><b>Keep</b><p>Your library remembers where you stopped and what you have solved.</p></div>
      </section>
    </div>
  );
}

export function Catalog({ books, query, setQuery, category, setCategory, level, setLevel, progressFor, openBook }) {
  const categories = ['All', ...new Set(['Openings', 'Middlegame', 'Tactics', 'Strategy', 'Endgames', ...books.map(b => b.category).filter(Boolean)])];
  const list = books.filter(b => b.status !== 'draft'
    && (category === 'All' || b.category === category)
    && (level === 'All' || b.level === level)
    && `${b.title} ${b.author} ${b.category}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="page">
      <header className="page-head">
        <div><h1>{t('Courses')}</h1><p className="lede">Interactive books on every phase of the game.</p></div>
      </header>
      <div className="filters">
        <div className="chips" role="radiogroup" aria-label="Category">
          {categories.map(c => <button key={c} role="radio" aria-checked={category === c} className={`chip ${category === c ? 'is-on' : ''}`} onClick={() => setCategory(c)}>{c}</button>)}
        </div>
        <select className="select select-sm" value={level} onChange={e => setLevel(e.target.value)} aria-label="Level">
          <option value="All">All levels</option><option>Beginner</option><option>Intermediate</option><option>Advanced</option>
        </select>
      </div>
      {list.length ? (
        <div className="book-grid">{list.map(book => <BookCard key={book.id} book={book} progress={progressFor(book.id)} onOpen={openBook} />)}</div>
      ) : (
        <EmptyState title="No courses match" action={<button className="btn" onClick={() => { setQuery(''); setCategory('All'); setLevel('All'); }}>Clear filters</button>}>
          {query ? `Nothing found for “${query}”.` : 'Try another category or level.'}
        </EmptyState>
      )}
    </div>
  );
}

export function Product({ book, progress, inCart, go, startBook, addToLibrary, openStudio }) {
  const lessons = book.lessons || [];
  const done = completedLessonIds(progress);
  const canRead = book.owned || book.canManage;
  const exerciseCount = canRead ? lessons.reduce((n, l) => n + stepsFromLesson(l).filter(s => stepKind(s) === 'exercise').length, 0) : 0;
  const resumeLesson = progress?.lessonId && lessons.find(l => l.id === progress.lessonId);
  const price = Number(book.price) || 0;

  let action;
  if (book.owned) {
    action = (
      <>
        <div className="buy-progress"><Progress value={progress?.progress || 0} /><span>{done.length} / {lessons.length} {t('lessons')}</span></div>
        <button className="btn btn-primary btn-lg btn-block" onClick={() => startBook(book)}>{resumeLesson ? `${t('Continue')}: ${resumeLesson.title}` : t('Start learning')} <ArrowRight size={17} className="flip-rtl" /></button>
        {resumeLesson && <button className="btn btn-quiet btn-block" onClick={() => startBook(book, 0)}>{t('Start from beginning')}</button>}
      </>
    );
  } else if (book.canManage) {
    action = (
      <>
        <p className="muted small">You are an author of this book.</p>
        <button className="btn btn-primary btn-block" onClick={openStudio}><PenLine size={16} /> Edit in Studio</button>
        {lessons.length > 0 && <button className="btn btn-block" onClick={() => startBook(book, 0, true)}>Read as a student</button>}
      </>
    );
  } else if (!lessons.length) {
    action = <p className="muted">This course is being prepared.</p>;
  } else if (!price) {
    action = <button className="btn btn-primary btn-lg btn-block" onClick={() => addToLibrary(book)}>Add to my library — free</button>;
  } else {
    action = (
      <>
        <Price book={book} />
        <button className="btn btn-primary btn-lg btn-block" onClick={() => (inCart ? go('cart') : addToLibrary(book))}><ShoppingBag size={17} /> {inCart ? 'In your cart' : 'Add to cart'}</button>
        <p className="muted small"><Shield size={13} /> {t('Paid checkout is currently unavailable.')}</p>
      </>
    );
  }

  return (
    <div className="page product">
      {book.canManage && book.status === 'draft' && (
        <div className="banner"><span><b>Draft.</b> Only you can see this page.</span><button className="btn btn-sm" onClick={openStudio}>Back to Studio</button></div>
      )}
      <nav className="crumbs"><button className="link-quiet" onClick={() => go('store')}>{t('Courses')}</button><span className="crumb-sep">/</span><span>{book.category}</span></nav>
      <div className="product-top">
        <div className="product-cover"><BookCover book={book} size="lg" live /></div>
        <div className="product-info">
          <span className="eyebrow">{book.category} · {book.level} · {t(book.language === 'ar' ? 'Arabic' : 'English')}</span>
          <h1>{book.title}</h1>
          {book.author && <p className="byline">by {book.author}</p>}
          <Prose text={book.description} />
          {book.objectives?.length > 0 && (
            <div className="learn-list">
              <h3>{t('What you’ll learn')}</h3>
              <ul>{book.objectives.map(item => <li key={item}><Check size={15} /> {item}</li>)}</ul>
            </div>
          )}
        </div>
        <aside className="buy-box">{action}</aside>
      </div>

      <section className="contents" id="contents">
        <header className="section-head">
          <h2>{t('Contents')}</h2>
          <span className="muted">{book.chapterList?.length || 0} {t('chapters')} · {lessons.length} {t('lessons')}{exerciseCount ? ` · ${exerciseCount} exercises` : ''}</span>
        </header>
        {(book.chapterList || []).map((chapter, c) => (
          <div key={chapter.id || c} className="contents-chapter">
            <h3><span className="chapter-num">{c + 1}</span>{chapter.title}</h3>
            <ol>
              {(chapter.lessons || []).map((lesson, l) => {
                const index = lessons.findIndex(item => item.id === lesson.id);
                const complete = lessonIsComplete(progress, lesson.id);
                const status = canRead ? lessonStatus(lesson) : null;
                return (
                  <li key={lesson.id || l}>
                    <button className="contents-lesson" disabled={!canRead} onClick={() => startBook(book, index, !book.owned)}>
                      <span className={`toc-state ${complete ? 'is-done' : ''}`}>{complete ? <Check size={12} strokeWidth={3} /> : canRead ? <BookOpen size={12} /> : <Lock size={11} />}</span>
                      <span className="contents-title">{lesson.title}</span>
                      {status && <span className="muted small">{status.steps} steps{status.exercises ? ` · ${status.exercises} to solve` : ''}</span>}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
        {!book.chapterList?.length && <p className="muted">The author is preparing the contents.</p>}
      </section>
    </div>
  );
}

export function Library({ owned, progressFor, orders, startBook, go, openBook }) {
  return (
    <div className="page">
      <header className="page-head">
        <div><h1>{t('My library')}</h1><p className="lede">{t('Pick up where you left off, or review a line you have learned.')}</p></div>
        <button className="btn" onClick={() => go('review')}>{t('Practice saved lines')}</button>
      </header>
      {owned.length ? (
        <div className="library">
          {owned.map(book => {
            const p = progressFor(book.id) || {};
            const total = lessonCount(book);
            const doneCount = completedLessonIds(p).length;
            const next = p.lessonId && book.lessons?.find(l => l.id === p.lessonId);
            return (
              <article key={book.id} className="library-row">
                <button className="library-cover" onClick={() => openBook(book)} aria-label={book.title}><BookCover book={book} size="sm" /></button>
                <div className="library-main">
                  <button className="library-title" onClick={() => openBook(book)}>{book.title}</button>
                  <span className="muted small">{book.author}{p.lastOpenedAt ? ` · last opened ${new Date(p.lastOpenedAt).toLocaleDateString()}` : ''}</span>
                  <div className="library-progress"><Progress value={p.progress || 0} small /><span className="small">{doneCount} of {total} lessons</span></div>
                </div>
                <div className="library-actions">
                  <button className="btn btn-primary" onClick={() => startBook(book)}>{p.progress || next ? t('Continue') : t('Start learning')} <ArrowRight size={15} className="flip-rtl" /></button>
                  {next && <small className="muted">{next.title}</small>}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState glyph="♜" title="Your library is empty" action={<button className="btn btn-primary" onClick={() => go('store')}>{t('Browse the store')}</button>}>
          Free courses you add and books you buy appear here, with your progress.
        </EmptyState>
      )}
      {orders.length > 0 && (
        <details className="orders">
          <summary>Order history ({orders.length})</summary>
          <table className="table">
            <tbody>{orders.map(o => <tr key={o.id}><td>{o.orderNumber || o.id}</td><td>{new Date(o.created).toLocaleDateString()}</td><td>{o.status.replace('_', ' ')}</td><td className="num">${o.amount.toFixed(2)}</td></tr>)}</tbody>
          </table>
        </details>
      )}
    </div>
  );
}

export function Cart({ items, removeItem, go, openBook }) {
  const total = items.reduce((n, b) => n + Number(b.price), 0);
  return (
    <div className="page page-narrow">
      <header className="page-head"><div><h1>{t('Shopping cart')}</h1></div></header>
      {items.length ? (
        <div className="cart">
          <ul className="cart-lines">
            {items.map(book => (
              <li key={book.id}>
                <button className="cart-cover" onClick={() => openBook(book)}><BookCover book={book} size="xs" /></button>
                <div><b>{book.title}</b><small className="muted">{book.author}</small></div>
                <Price book={book} />
                <button className="btn btn-quiet btn-sm" onClick={() => removeItem(book.id)}>Remove</button>
              </li>
            ))}
          </ul>
          <aside className="cart-total">
            <div className="cart-sum"><span>Total</span><b>${total.toFixed(2)}</b></div>
            <button className="btn btn-primary btn-block" disabled>{t('Checkout unavailable')}</button>
            <p className="muted small">{t('Paid checkout is unavailable until a payment provider is configured. Your cart is saved.')}</p>
          </aside>
        </div>
      ) : (
        <EmptyState glyph="♙" title={t('Your cart is empty')} action={<button className="btn btn-primary" onClick={() => go('store')}>{t('Browse the store')}</button>} />
      )}
    </div>
  );
}

export function Account({ user, go, signOut }) {
  return (
    <div className="page page-narrow">
      <header className="page-head"><div><h1>{t('Account settings')}</h1></div></header>
      <section className="panel account">
        <span className="avatar avatar-lg">{user.name.slice(0, 1).toUpperCase()}</span>
        <div><b>{user.name}</b><span className="muted">{user.email}</span><span className="badge">{user.role}</span></div>
        <button className="btn" onClick={signOut}>{t('Sign out')}</button>
      </section>
      <nav className="link-list">
        <button onClick={() => go('library')}><span><b>{t('My library')}</b><small>Your books and progress</small></span><ArrowRight size={16} className="flip-rtl" /></button>
        <button onClick={() => go('review')}><span><b>{t('Practice')}</b><small>Lines you saved to drill</small></span><ArrowRight size={16} className="flip-rtl" /></button>
        <button onClick={() => go('cart')}><span><b>Cart and orders</b><small>Your basket and past orders</small></span><ArrowRight size={16} className="flip-rtl" /></button>
      </nav>
    </div>
  );
}

export function Auth({ mode, form, setForm, error, busy, onSubmit, go }) {
  const signup = mode === 'signup';
  return (
    <div className="auth">
      <form className="auth-card" onSubmit={event => onSubmit(event, mode)}>
        <span className="auth-glyph" aria-hidden="true">♞</span>
        <h1>{signup ? t('Create an account') : t('Sign in')}</h1>
        <p className="muted">{signup ? 'Keep your books, progress and saved lines in one place.' : t('Continue learning from your personal chess library.')}</p>
        {error && <p className="callout callout-bad" role="alert">{error}</p>}
        {signup && <label className="field"><span className="field-label">{t('Your name')}</span><input className="input" autoComplete="name" required minLength={2} maxLength={100} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>}
        <label className="field"><span className="field-label">{t('Email address')}</span><input className="input" type="email" autoComplete="email" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} dir="ltr" /></label>
        <label className="field"><span className="field-label">{t('Password')}</span><input className="input" type="password" autoComplete={signup ? 'new-password' : 'current-password'} required minLength={signup ? 8 : undefined} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} dir="ltr" />{signup && <span className="field-hint">{t('At least 8 characters')}</span>}</label>
        <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? '…' : signup ? t('Create an account') : t('Sign in')}</button>
        <p className="auth-switch">
          {signup ? t('Already have an account?') : t('New to Chess Arena?')}{' '}
          <button type="button" className="link" onClick={() => go(signup ? 'signin' : 'signup')}>{signup ? t('Sign in') : t('Create an account')}</button>
        </p>
      </form>
    </div>
  );
}
