import React, { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, BookmarkCheck, Check, ChevronRight, Clock, Crown, Globe, LifeBuoy, Lock, LogOut, Medal, MessageCircle, NotebookPen, PenLine, PlayCircle, Shield, ShoppingBag, Swords, Tag } from 'lucide-react';
import { api } from '../app/api.js';
import Agreement from '../legal/Agreement.jsx';
import { describePromo } from '../commerce/promo.js';
import { categoriesOf, formatHours } from '../courses/metadata.js';
import { lessonStatus, stepKind, stepsFromLesson } from '../courses/steps.js';
import { completedLessonIds, lessonIsComplete } from '../progress/completion.js';
import { courseOutcome, skillSummary } from '../progress/outcomes.js';
import { t, tn } from '../i18n.js';
import Prose from '../ui/Prose.jsx';
import { DEFAULT_HOME } from '../branding/home.js';
import { BadgeCard } from '../ui/Badge.jsx';
import { BookCover, EmptyState, Price, Progress } from '../ui/common.jsx';
import HomeSections from './HomeSections.jsx';
import { ChangePassword } from './support.jsx';
import { formatMoney } from '../commerce/money.js';
import { whatsappLink } from '../commerce/whatsapp.js';
import Avatar from '../ui/Avatar.jsx';
import AvatarEditor from '../ui/AvatarEditor.jsx';
import Reviews, { Stars } from './Reviews.jsx';
import LearningStats from './LearningStats.jsx';

export function lessonCount(book) { return book.lessons?.length || 0; }

export function BookCard({ book, progress, onOpen }) {
  const owned = book.owned;
  const pct = progress?.progress || 0;
  const hours = formatHours(book.expectedHours);
  const hasSample = !owned && (book.lessons || []).some(lesson => lesson.isPreview);
  return (
    <button className="book-card" onClick={() => onOpen(book)}>
      <BookCover book={book} />
      <span className="book-card-body">
        <b className="book-card-title">{book.title}</b>
        <span className="book-card-author">{book.author}</span>
        {book.reviews > 0 && <span className="book-card-rating"><Stars value={book.rating} size={12} /> <b>{Number(book.rating).toFixed(1)}</b> <span>({book.reviews})</span></span>}
        <span className="book-card-meta">{t(book.level)} · {lessonCount(book) ? tn(lessonCount(book), '{n} lesson', '{n} lessons') : t('No lessons yet')}{hours ? ` · ${hours}` : ''}</span>
        {(hasSample || book.badge) && (
          <span className="card-tags">
            {hasSample && <span className="tag tag-free"><PlayCircle size={11} /> {t('Free sample')}</span>}
            {book.badge && <span className="tag tag-badge" title={book.badge.name}><Medal size={11} /> {t('Badge')}</span>}
          </span>
        )}
        {owned
          ? <span className="book-card-owned"><Progress value={pct} small /><small>{pct ? `${pct}%` : t('Start learning')}{book.includedWithPremium && <em className="premium-chip"><Crown size={10} aria-hidden="true" /> {t('Premium')}</em>}</small></span>
          : <Price book={book} />}
      </span>
    </button>
  );
}

export function Home({ books, user, owned, progressFor, heroImage, home = DEFAULT_HOME, go, openBook, continueBook, prefs }) {
  const follow = target => {
    if (typeof target === 'string' && target.startsWith('book:')) {
      const book = books.find(item => item.id === target.slice(5));
      if (book) openBook(book); else go('store');
      return;
    }
    go(target);
  };
  return (
    <HomeSections
      home={home} books={books} user={user} owned={owned} progressFor={progressFor} heroImage={heroImage} prefs={prefs}
      follow={follow} continueBook={continueBook}
      renderCard={book => <BookCard key={book.id} book={book} progress={progressFor(book.id)} onOpen={openBook} />}
    />
  );
}

export function Catalog({ books, query, setQuery, category, setCategory, level, setLevel, progressFor, openBook, go }) {
  const categories = ['All', ...new Set(['Openings', 'Middlegame', 'Tactics', 'Strategy', 'Endgames', ...books.flatMap(categoriesOf)])];
  const list = books.filter(b => b.status !== 'draft'
    && (category === 'All' || categoriesOf(b).includes(category))
    && (level === 'All' || b.level === level)
    && `${b.title} ${b.author} ${categoriesOf(b).join(' ')}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="page">
      <header className="page-head">
        <div><h1>{t('Courses')}</h1><p className="lede">{t('Interactive books on every phase of the game.')}</p></div>
        {go && <button className="btn" onClick={() => go('start')}>{t('Help me choose')}</button>}
      </header>
      <div className="filters">
        <div className="chips" role="radiogroup" aria-label={t('Category')}>
          {categories.map(c => <button key={c} role="radio" aria-checked={category === c} className={`chip ${category === c ? 'is-on' : ''}`} onClick={() => setCategory(c)}>{t(c)}</button>)}
        </div>
        <select className="select select-sm" value={level} onChange={e => setLevel(e.target.value)} aria-label={t('Level')}>
          <option value="All">{t('All levels')}</option><option value="Beginner">{t('Beginner')}</option><option value="Intermediate">{t('Intermediate')}</option><option value="Advanced">{t('Advanced')}</option>
        </select>
      </div>
      {list.length ? (
        <div className="book-grid">{list.map(book => <BookCard key={book.id} book={book} progress={progressFor(book.id)} onOpen={openBook} />)}</div>
      ) : (
        <EmptyState title={t('No courses match')} action={<button className="btn" onClick={() => { setQuery(''); setCategory('All'); setLevel('All'); }}>{t('Clear filters')}</button>}>
          {query ? t('Nothing found for “{query}”.', { query }) : t('Try another category or level.')}
        </EmptyState>
      )}
    </div>
  );
}

/** What the learner has actually achieved in a course, and what the badge still needs. */
export function LearningProgress({ book, progress, badge, brand }) {
  const outcome = useMemo(() => courseOutcome(book, progress), [book, progress]);
  const req = outcome.badge;
  return (
    <section className="outcomes">
      <header className="section-head"><h2>{t('Your progress')}</h2></header>
      <div className="outcome-stats">
        <div><b>{outcome.topicsDone} / {outcome.topics.length}</b><span>{t('topics completed')}</span></div>
        <div><b>{req.lessonsCompleted} / {req.lessonsTotal}</b><span>{t('lessons completed')}</span></div>
        <div><b>{outcome.exercisesSolved} / {outcome.exercisesTotal}</b><span>{t('exercises and quizzes solved')}</span></div>
        {req.quizTotal > 0 && <div><b>{req.quizScore}%</b><span>{t('quiz score')}</span></div>}
      </div>
      <div className="outcome-grid">
        <div>
          <h3>{t('Topics')}</h3>
          <ul className="topic-list">
            {outcome.topics.map(topic => (
              <li key={topic.id} className={topic.done ? 'is-done' : ''}>
                <span className="toc-state">{topic.done ? <Check size={12} strokeWidth={3} /> : null}</span>
                <span className="topic-title">{topic.title}</span>
                <span className="topic-bar"><Progress value={topic.total ? topic.completed / topic.total * 100 : 0} small /></span>
                <small className="muted">{topic.completed}/{topic.total}</small>
              </li>
            ))}
          </ul>
          {book.objectives?.length > 0 && (
            <>
              <h3>{t('Skills this course builds')}</h3>
              <ul className="skill-list">{book.objectives.map(item => <li key={item}><Check size={13} /> {item}</li>)}</ul>
            </>
          )}
        </div>
        {(badge || book.badge) && <div className="badge-goal">
          {badge ? (
            <>
              <h3><Medal size={17} /> {t('Badge earned')}</h3>
              <BadgeCard badge={badge} brandName={brand?.name} accent={brand?.primary} />
            </>
          ) : (
            <>
              <h3><Medal size={17} /> {t('Earn the badge')}: {book.badge.name}</h3>
              <ul className="checklist">
                <li className={req.lessonsDone ? 'is-done' : ''}>{req.lessonsDone ? <Check size={15} strokeWidth={3} /> : <span className="dot" />} {t('Finish every lesson')} ({req.lessonsCompleted}/{req.lessonsTotal})</li>
                {req.quizTotal > 0 && req.threshold > 0 && <li className={req.quizzesPassed ? 'is-done' : ''}>{req.quizzesPassed ? <Check size={15} strokeWidth={3} /> : <span className="dot" />} {t('Answer at least {pct}% of the quizzes', { pct: req.threshold })} ({req.quizSolved}/{req.quizTotal})</li>}
                {req.hasFinalQuiz && <li className={req.finalSolved ? 'is-done' : ''}>{req.finalSolved ? <Check size={15} strokeWidth={3} /> : <span className="dot" />} {t('Pass the final quiz')}{req.finalQuizTitle ? `: ${req.finalQuizTitle.slice(0, 60)}` : ''}</li>}
              </ul>
              <p className="muted small">{t('The badge shows your name and the course title, and you can save it as an image.')}</p>
            </>
          )}
        </div>}
      </div>
    </section>
  );
}

export function Product({ book, books = [], progress, inCart, go, startBook, addToLibrary, openStudio, openBook, notes = [], openLessonAt, badge, brand, notify = () => {}, onReviewsChange, checkoutOn = false }) {
  const lessons = book.lessons || [];
  const done = completedLessonIds(progress);
  const canRead = book.owned || book.canManage;
  const exerciseCount = canRead ? lessons.reduce((n, l) => n + stepsFromLesson(l).filter(s => stepKind(s) === 'exercise').length, 0) : 0;
  const resumeLesson = progress?.lessonId && lessons.find(l => l.id === progress.lessonId);
  const price = Number(book.price) || 0;
  const hours = formatHours(book.expectedHours);
  const samples = lessons.filter(lesson => lesson.isPreview);
  const editions = (book.editions || []).map(edition => books.find(item => item.id === edition.id) || edition).filter(edition => edition.status === 'published' || book.canManage);

  let action;
  if (book.owned) {
    action = (
      <>
        {book.includedWithPremium && <p className="premium-included"><Crown size={14} aria-hidden="true" /> {t('Included with Premium')}</p>}
        <div className="buy-progress"><Progress value={progress?.progress || 0} /><span>{done.length} / {lessons.length} {t('lessons')}</span></div>
        <button className="btn btn-primary btn-lg btn-block" onClick={() => startBook(book)}>{resumeLesson ? `${t('Continue')}: ${resumeLesson.title}` : t('Start learning')} <ArrowRight size={17} className="flip-rtl" /></button>
        {resumeLesson && <button className="btn btn-quiet btn-block" onClick={() => startBook(book, 0)}>{t('Start from beginning')}</button>}
      </>
    );
  } else if (book.canManage) {
    action = (
      <>
        <p className="muted small">{t('You are an author of this book.')}</p>
        <button className="btn btn-primary btn-block" onClick={openStudio}><PenLine size={16} /> {t('Edit in Studio')}</button>
        {lessons.length > 0 && <button className="btn btn-block" onClick={() => startBook(book, 0, true)}>{t('Read as a student')}</button>}
      </>
    );
  } else if (!lessons.length) {
    action = <p className="muted">{t('This course is being prepared.')}</p>;
  } else if (!price) {
    action = <>{book.was > 0 && <Price book={book} />}<button className="btn btn-primary btn-lg btn-block" onClick={() => addToLibrary(book)}>{t('Add to my library — free')}</button></>;
  } else {
    action = (
      <>
        <Price book={book} />
        <button className="btn btn-primary btn-lg btn-block" onClick={() => (inCart ? go('cart') : addToLibrary(book))}><ShoppingBag size={17} /> {inCart ? t('In your cart') : t('Add to cart')}</button>
        <p className="muted small"><Shield size={13} /> {checkoutOn ? t('Pay by CliQ. We confirm your order on WhatsApp.') : t('Paid checkout is currently unavailable.')} {t('Promo codes can be applied in the cart.')}</p>
      </>
    );
  }
  // Phones: the one main action stays at the bottom of the screen while the learner reads the page.
  let mobileAction = null;
  if (book.owned) mobileAction = <button className="btn btn-primary btn-block" onClick={() => startBook(book)}>{resumeLesson ? t('Continue') : t('Start learning')} <ArrowRight size={16} className="flip-rtl" /></button>;
  else if (!book.canManage && lessons.length && !price) mobileAction = <button className="btn btn-primary btn-block" onClick={() => addToLibrary(book)}>{t('Add to my library — free')}</button>;
  else if (!book.canManage && lessons.length) mobileAction = <><Price book={book} /><button className="btn btn-primary" onClick={() => (inCart ? go('cart') : addToLibrary(book))}><ShoppingBag size={16} /> {inCart ? t('In your cart') : t('Add to cart')}</button></>;
  const sampleAction = !book.owned && !book.canManage && samples.length > 0 && (
    <button className="btn btn-block" onClick={() => startBook(book, lessons.indexOf(samples[0]), true)}><PlayCircle size={16} /> {t('Try a free lesson')}</button>
  );

  return (
    <div className={`page product ${mobileAction ? 'has-mobile-bar' : ''}`}>
      {mobileAction && <div className="mobile-buy-bar">{mobileAction}</div>}
      {book.canManage && book.status === 'draft' && (
        <div className="banner"><span><b>{t('Draft.')}</b> {t('Only you can see this page.')}</span><button className="btn btn-sm" onClick={openStudio}>{t('Back to Studio')}</button></div>
      )}
      <nav className="crumbs"><button className="link-quiet" onClick={() => go('store')}>{t('Courses')}</button><span className="crumb-sep">/</span><span>{t(book.category)}</span></nav>
      <div className="product-top">
        <div className="product-cover"><BookCover book={book} size="lg" live /></div>
        <div className="product-info">
          <span className="eyebrow">{categoriesOf(book).map(c => t(c)).join(' · ')} · {t(book.level)} · {t(book.language === 'ar' ? 'Arabic' : 'English')}</span>
          <h1>{book.title}</h1>
          {book.author && <p className="byline">{t('by {author}', { author: book.author })}</p>}
          {book.reviews > 0 && <a className="rating-line" href="#reviews"><Stars value={book.rating} /> <b>{Number(book.rating).toFixed(1)}</b> <span className="muted">({tn(book.reviews, '{n} rating', '{n} ratings')})</span></a>}
          <ul className="product-facts">
            <li><BookOpen size={15} /> {tn(lessons.length, '{n} lesson', '{n} lessons')} · {tn(book.chapterList?.length || 0, '{n} chapter', '{n} chapters')}</li>
            {hours && <li><Clock size={15} /> {t('About {hours} to finish', { hours })}</li>}
            {book.badge && <li><Medal size={15} /> {t('Completion badge')}: <b>{book.badge.name}</b></li>}
            {samples.length > 0 && !book.owned && <li><PlayCircle size={15} /> {tn(samples.length, '{n} free sample lesson', '{n} free sample lessons')}</li>}
            {editions.length > 0 && (
              <li className="edition-switch"><Globe size={15} /> {t('Also in')}: {editions.map(edition => (
                <button key={edition.id} className="link" onClick={() => { const target = books.find(item => item.id === edition.id); if (target) openBook(target); }}>{edition.language === 'ar' ? 'العربية' : 'English'}</button>
              ))}{book.owned ? <small className="muted"> — {t('included with your course')}</small> : null}</li>
            )}
          </ul>
          <Prose text={book.description} />
          {book.objectives?.length > 0 && (
            <div className="learn-list">
              <h3>{t('What you’ll learn')}</h3>
              <ul>{book.objectives.map(item => <li key={item}><Check size={15} /> {item}</li>)}</ul>
            </div>
          )}
        </div>
        <aside className="buy-box">{action}{sampleAction}</aside>
      </div>

      {book.owned && <LearningProgress book={book} progress={progress} badge={badge} brand={brand} />}

      {book.owned && notes.length > 0 && (
        <section className="contents">
          <header className="section-head"><h2>{t('Your notes and bookmarks')}</h2><span className="muted">{notes.length}</span></header>
          <ul className="note-list note-list-page">
            {notes.map(note => {
              const index = lessons.findIndex(lesson => lesson.id === note.lessonId);
              return (
                <li key={note.id} className={`note-item note-${note.kind}`}>
                  <button className="note-open" disabled={index < 0} onClick={() => openLessonAt(index, note.stepIndex)}>
                    {note.kind === 'bookmark' ? <BookmarkCheck size={15} /> : <NotebookPen size={15} />}
                    <span><small className="muted">{lessons[index]?.title} · {t('Step {n}', { n: note.stepIndex + 1 })}</small><span className="note-body" dir="auto">{note.kind === 'note' ? note.body : note.stepTitle || t('Bookmark')}</span></span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="contents" id="contents">
        <header className="section-head">
          <h2>{t('Contents')}</h2>
          <span className="muted">{tn(book.chapterList?.length || 0, '{n} chapter', '{n} chapters')} · {tn(lessons.length, '{n} lesson', '{n} lessons')}{exerciseCount ? ` · ${tn(exerciseCount, '{n} exercise', '{n} exercises')}` : ''}</span>
        </header>
        {(book.chapterList || []).map((chapter, c) => (
          <div key={chapter.id || c} className="contents-chapter">
            <h3><span className="chapter-num">{c + 1}</span>{chapter.title}</h3>
            <ol>
              {(chapter.lessons || []).map((lesson, l) => {
                const index = lessons.findIndex(item => item.id === lesson.id);
                const complete = lessonIsComplete(progress, lesson.id);
                const open = canRead || lesson.isPreview;
                const status = open ? lessonStatus(lesson) : null;
                return (
                  <li key={lesson.id || l}>
                    <button className="contents-lesson" disabled={!open} onClick={() => startBook(book, index, !book.owned)}>
                      <span className={`toc-state ${complete ? 'is-done' : ''}`}>{complete ? <Check size={12} strokeWidth={3} /> : open ? <BookOpen size={12} /> : <Lock size={11} />}</span>
                      <span className="contents-title">{lesson.title}</span>
                      {lesson.isPreview && !book.owned && <span className="tag tag-free">{t('Free preview')}</span>}
                      {status && <span className="muted small">{tn(status.steps, '{n} step', '{n} steps')}{status.exercises ? ` · ${tn(status.exercises, '{n} to solve', '{n} to solve')}` : ''}</span>}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
        {!book.chapterList?.length && <p className="muted">{t('The author is preparing the contents.')}</p>}
      </section>

      {book.authorBio && (
        <section className="contents instructor">
          <header className="section-head"><h2>{t('About the instructor')}</h2></header>
          <div className="instructor-body"><b>{book.author}</b><Prose text={book.authorBio} /></div>
        </section>
      )}

      {book.status === 'published' && <Reviews book={book} notify={notify} onChange={onReviewsChange} />}
    </div>
  );
}

export function Library({ owned, progressFor, orders, startBook, go, openBook, badges = [], brand, payments = {}, user }) {
  const skills = useMemo(() => skillSummary(owned, progressFor), [owned, progressFor]);
  const language = typeof document !== 'undefined' && document.documentElement.lang === 'ar' ? 'ar' : 'en';
  const pending = orders.filter(o => o.status === 'pending_payment' && o.reference);
  const chatFor = o => whatsappLink(payments.whatsapp, { reference: o.reference, items: o.items, discount: Number(o.discount) || 0, total: o.amount, name: user?.name, email: user?.email }, undefined, language);
  return (
    <div className="page">
      <header className="page-head">
        <div><h1>{t('My library')}</h1><p className="lede">{t('Pick up where you left off, or review a line you have learned.')}</p></div>
        <button className="btn" onClick={() => go('review')}>{t('Practice saved lines')}</button>
      </header>
      {pending.map(o => (
        <div key={o.id} className="callout order-pending">
          <div>
            <b>{t('Order {ref} is waiting for payment', { ref: o.reference })} · {formatMoney(o.amount)}</b>
            <p className="small">{o.items.map(i => i.title).join(' · ')}</p>
            <p className="muted small">{t('Your courses unlock as soon as we confirm the CliQ transfer.')}</p>
          </div>
          {payments.whatsapp && <a className="btn btn-sm btn-primary" href={chatFor(o)} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} /> {t('Open WhatsApp')}</a>}
        </div>
      ))}
      <LearningStats compact />
      {owned.length ? (
        <div className="library">
          {owned.map(book => {
            const p = progressFor(book.id) || {};
            const total = lessonCount(book);
            const doneCount = completedLessonIds(p).length;
            const next = p.lessonId && book.lessons?.find(l => l.id === p.lessonId);
            const outcome = courseOutcome(book, p);
            const earned = badges.find(item => item.bookId === book.id);
            return (
              <article key={book.id} className="library-row">
                <button className="library-cover" onClick={() => openBook(book)} aria-label={book.title}><BookCover book={book} size="sm" /></button>
                <div className="library-main">
                  <button className="library-title" onClick={() => openBook(book)}>{book.title}</button>
                  <span className="muted small">{book.author}{p.lastOpenedAt ? ` · ${t('last opened {date}', { date: new Date(p.lastOpenedAt).toLocaleDateString() })}` : ''}</span>
                  <div className="library-progress"><Progress value={p.progress || 0} small /><span className="small">{t('{done} of {total} lessons', { done: doneCount, total })}</span></div>
                  <span className="library-outcome small">{outcome.topicsDone}/{outcome.topics.length} {t('topics')} · {outcome.exercisesSolved}/{outcome.exercisesTotal} {t('solved')}{outcome.badge.quizTotal ? ` · ${t('quizzes')} ${outcome.badge.quizScore}%` : ''}{earned ? <> · <Medal size={12} /> {t('Badge earned')}</> : ''}</span>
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
        <EmptyState glyph="♜" title={t('Your library is empty')} action={<span className="inline-form"><button className="btn btn-primary" onClick={() => go('start')}>{t('Help me choose')}</button><button className="btn" onClick={() => go('store')}>{t('Browse the store')}</button></span>}>
          {t('Free courses you add and books you buy appear here, with your progress.')}
        </EmptyState>
      )}
      {skills.length > 0 && (
        <section className="section skills">
          <header className="section-head"><h2>{t('Your skills')}</h2></header>
          <div className="skill-grid">
            {skills.map(skill => (
              <div key={skill.skill} className="panel skill-card">
                <b>{t(skill.skill)}</b>
                <Progress value={skill.lessonsTotal ? skill.lessonsDone / skill.lessonsTotal * 100 : 0} small />
                <small className="muted">{skill.lessonsDone}/{skill.lessonsTotal} {t('lessons')} · {skill.topicsDone} {t('topics')} · {skill.exercisesSolved} {t('solved')}</small>
              </div>
            ))}
          </div>
        </section>
      )}
      {badges.length > 0 && (
        <section className="section">
          <header className="section-head"><h2><Medal size={20} /> {t('Your badges')}</h2></header>
          <div className="badge-grid">{badges.map(badge => <BadgeCard key={badge.id} badge={badge} brandName={brand?.name} accent={brand?.primary} />)}</div>
        </section>
      )}
      {orders.length > 0 && (
        <details className="orders">
          <summary>{t('Order history')} ({orders.length})</summary>
          <table className="table">
            <tbody>{orders.map(o => <tr key={o.id}><td dir="ltr">{o.reference || o.orderNumber || o.id}</td><td>{new Date(o.created).toLocaleDateString()}</td><td>{t(o.status.replace('_', ' '))}</td><td className="num">{formatMoney(o.amount)}</td></tr>)}</tbody>
          </table>
        </details>
      )}
    </div>
  );
}

export function Cart({ items, removeItem, go, openBook, clientId, user, onPromoCheckout, payments = {}, onCheckout }) {
  const total = items.reduce((n, b) => n + Number(b.price), 0);
  const [code, setCode] = useState('');
  const [promo, setPromo] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const itemKey = items.map(item => item.id).join(',');
  const [promoKey, setPromoKey] = useState('');
  const active = promo && promoKey === itemKey ? promo : null;
  const apply = async event => {
    event.preventDefault();
    setError(''); setBusy(true);
    try { setPromo(await api('/api/promo/check', { method: 'POST', body: { code, clientId } })); setPromoKey(itemKey); } catch (e) { setPromo(null); setError(e.message); } finally { setBusy(false); }
  };
  const claim = async () => {
    setBusy(true);
    const ok = await onPromoCheckout(active.code);
    setBusy(false);
    if (ok) { setPromo(null); setCode(''); }
  };
  const [placed, setPlaced] = useState(null);
  const pay = async () => {
    setBusy(true);
    const order = await onCheckout(active?.code);
    setBusy(false);
    if (order?.pending) { setPlaced(order); setPromo(null); setCode(''); }
  };
  if (placed) return (
    <div className="page page-narrow">
      <header className="page-head"><div><h1>{t('Order {ref}', { ref: placed.reference })}</h1><p className="lede">{t('Waiting for payment')} · <b>{formatMoney(placed.total)}</b></p></div></header>
      <section className="panel order-placed">
        <ol className="order-steps">
          <li>{t('Send the ready message on WhatsApp. It already holds your order number and total.')}</li>
          <li>{t('We reply with the CliQ alias. Transfer the total from your bank app.')}</li>
          <li>{t('Send us the transfer confirmation in the same chat. Your courses unlock as soon as we confirm it.')}</li>
        </ol>
        <div className="inline-form">
          {placed.whatsappUrl && <a className="btn btn-primary" href={placed.whatsappUrl} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /> {t('Open WhatsApp')}</a>}
          <button className="btn" onClick={() => go('library')}>{t('Go to my library')}</button>
        </div>
        <p className="muted small">{t('You can find this order and reopen the chat from your library.')}</p>
      </section>
    </div>
  );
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
                <button className="btn btn-quiet btn-sm" onClick={() => removeItem(book.id)}>{t('Remove')}</button>
              </li>
            ))}
          </ul>
          <aside className="cart-total">
            <form className="promo-form" onSubmit={apply}>
              <label className="field">
                <span className="field-label"><Tag size={13} /> {t('Promo code')}</span>
                <span className="inline-form"><input className="input" value={code} onChange={e => setCode(e.target.value.toUpperCase())} maxLength={40} dir="ltr" placeholder="SPRING25" /><button className="btn btn-sm" disabled={busy || code.trim().length < 3}>{t('Apply')}</button></span>
              </label>
              {error && <span className="field-error" role="alert">{error}</span>}
            </form>
            {active ? (
              <>
                <div className="cart-sum"><span>{t('Subtotal')}</span><span>{formatMoney(active.subtotal)}</span></div>
                <div className="cart-sum is-discount"><span>{active.code} · {describePromo(active)}</span><span>−{formatMoney(active.discount)}</span></div>
                <div className="cart-sum"><span>{t('Total')}</span><b>{formatMoney(active.total)}</b></div>
              </>
            ) : <div className="cart-sum"><span>{t('Total')}</span><b>{formatMoney(total)}</b></div>}
            {active && active.total === 0 ? (
              user
                ? <button className="btn btn-primary btn-block" disabled={busy} onClick={claim}>{t('Get these courses for free')}</button>
                : <button className="btn btn-primary btn-block" onClick={() => go('signin')}>{t('Sign in to use the code')}</button>
            ) : (
              payments.whatsapp ? (
                user ? (
                  <>
                    <button className="btn btn-primary btn-block" disabled={busy} onClick={pay}><MessageCircle size={16} /> {t('Checkout on WhatsApp')}</button>
                    <p className="muted small">{t('Pay by CliQ. WhatsApp opens with your order ready to send, and we reply with the payment details.')}</p>
                    <Agreement refunds />
                  </>
                ) : <button className="btn btn-primary btn-block" onClick={() => go('signin')}>{t('Sign in to check out')}</button>
              ) : (
                <>
                  <button className="btn btn-primary btn-block" disabled>{t('Checkout unavailable')}</button>
                  <p className="muted small">{t('Paid checkout is unavailable until a payment provider is configured. Your cart is saved.')}</p>
                </>
              )
            )}
          </aside>
        </div>
      ) : (
        <EmptyState glyph="♙" title={t('Your cart is empty')} action={<button className="btn btn-primary" onClick={() => go('store')}>{t('Browse the store')}</button>} />
      )}
    </div>
  );
}

export function Account({ user, go, signOut, notify, badges = [], onUser, mailOn = false, language = 'en' }) {
  const [editing, setEditing] = useState(false);
  const [resent, setResent] = useState(false);
  const resend = async () => {
    try { await api('/api/auth/verify/resend', { method: 'POST', body: { language } }); setResent(true); notify(t('We sent you a new confirmation email.')); } catch (e) { notify(e.message); }
  };
  const [saving, setSaving] = useState(false);
  const saveAvatar = async avatar => {
    setSaving(true);
    try { const { user: next } = await api('/api/account/avatar', { method: 'PUT', body: { avatar } }); onUser?.(next); setEditing(false); notify(t('Avatar saved.')); }
    catch (e) { notify(e.message); } finally { setSaving(false); }
  };
  const links = [
    ['library', BookOpen, t('My library'), badges.length ? `${tn(badges.length, '{n} badge', '{n} badges')} · ${t('Your books and progress')}` : t('Your books and progress')],
    ['bots', Swords, t('Chess bots'), t('Your bot and bots shared with you')],
    ['review', PenLine, t('Practice'), t('Lines you saved to drill')],
    ['cart', ShoppingBag, t('Cart and orders'), t('Your basket and past orders')],
    ['help', LifeBuoy, t('Help and support'), t('Questions, problems and account recovery')],
  ];
  return (
    <div className="page account-page">
      <header className="account-head">
        <button className="account-avatar" onClick={() => setEditing(true)} aria-label={t('Edit avatar')}>
          <Avatar avatar={user.avatar} seed={user.id} size={96} />
          <span className="account-avatar-edit"><PenLine size={13} /></span>
        </button>
        <div className="account-id">
          <h1>{user.name}</h1>
          <p><span dir="ltr">{user.email}</span><span className="badge">{t(user.role === 'admin' ? 'Admin' : 'Student')}</span></p>
        </div>
        <div className="account-head-actions">
          <button className="btn" onClick={() => setEditing(true)}>{t('Edit avatar')}</button>
          <button className="btn btn-quiet" onClick={signOut}><LogOut size={15} /> {t('Sign out')}</button>
        </div>
      </header>
      {mailOn && user.emailVerified === false && (
        <p className="callout account-verify" role="status">
          <span>{t('Confirm your email address so you can always recover your account. Open the link we emailed to {email}.', { email: user.email })}</span>
          <button className="btn btn-sm" onClick={resend} disabled={resent}>{resent ? t('Email sent') : t('Send the email again')}</button>
        </p>
      )}
      <LearningStats notify={notify} />
      <div className="account-grid">
        <ChangePassword notify={notify} />
        <nav className="panel account-section account-links" aria-label={t('Your account')}>
          <header><h2>{t('Your account')}</h2></header>
          {links.map(([target, Icon, title, text]) => (
            <button key={target} onClick={() => go(target)}>
              <span className="account-link-icon"><Icon size={17} /></span>
              <span><b>{title}</b><small>{text}</small></span>
              <ChevronRight size={16} className="flip-rtl" />
            </button>
          ))}
        </nav>
      </div>
      {editing && <AvatarEditor value={user.avatar} seed={user.id} onClose={() => setEditing(false)} onSave={saveAvatar} busy={saving} />}
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="17" height="17" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export function Auth({ mode, form, setForm, error, busy, onSubmit, go, googleAuth = false }) {
  const signup = mode === 'signup';
  return (
    <div className="auth">
      <form className="auth-card" onSubmit={event => onSubmit(event, mode)}>
        <span className="auth-glyph" aria-hidden="true">♞</span>
        <h1>{signup ? t('Create an account') : t('Sign in')}</h1>
        <p className="muted">{signup ? t('Keep your books, progress and saved lines in one place.') : t('Continue learning from your personal chess library.')}</p>
        {error && <p className="callout callout-bad" role="alert">{error}</p>}
        {googleAuth && (
          <>
            <a className="btn btn-lg btn-block btn-google" href="/api/auth/google/start"><GoogleMark /> {signup ? t('Sign up with Google') : t('Continue with Google')}</a>
            <div className="auth-or"><span>{t('or')}</span></div>
          </>
        )}
        {signup && <label className="field"><span className="field-label">{t('Your name')}</span><input className="input" autoComplete="name" required minLength={2} maxLength={100} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>}
        <label className="field"><span className="field-label">{t('Email address')}</span><input className="input" type="email" autoComplete="email" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} dir="ltr" /></label>
        <label className="field"><span className="field-label">{t('Password')}</span><input className="input" type="password" autoComplete={signup ? 'new-password' : 'current-password'} required minLength={signup ? 8 : undefined} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} dir="ltr" />{signup && <span className="field-hint">{t('At least 8 characters')}</span>}</label>
        {!signup && <button type="button" className="link auth-forgot" onClick={() => go('recover')}>{t('Forgot your password?')}</button>}
        <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? '…' : signup ? t('Create an account') : t('Sign in')}</button>
        {signup && <Agreement />}
        <p className="auth-switch">
          {signup ? t('Already have an account?') : t('New to Chess Arena?')}{' '}
          <button type="button" className="link" onClick={() => go(signup ? 'signin' : 'signup')}>{signup ? t('Sign in') : t('Create an account')}</button>
        </p>
        <p className="auth-switch"><button type="button" className="link" onClick={() => go('help')}>{t('Need help?')}</button></p>
      </form>
    </div>
  );
}
