import React, { useEffect, useRef, useState } from 'react';
import { moveItem, useDragReorder } from './dragReorder.js';
import { AlertCircle, ArrowLeft, BookOpen, Check, Inbox, Settings, Users, ChevronDown, ChevronRight, ChevronUp, Eye, FileUp, Loader2, Medal, Plus, Trash2 } from 'lucide-react';
import BadgeEditor from './BadgeEditor.jsx';
import { api, enc } from '../app/api.js';
import { bookReadiness, lessonStatus } from '../courses/steps.js';
import { BookCover, Dialog, EmptyState, StatusBadge } from '../ui/common.jsx';
import BookSettings, { ReadinessList } from './BookSettings.jsx';
import { editionsOf, mainEdition, studioBooks } from '../courses/editions.js';
import LessonEditor from './LessonEditor.jsx';
import SiteSettings from './SiteSettings.jsx';
import { ImportGuide, Importer } from './BookImport.jsx';
import PgnImport from './PgnImport.jsx';
import { AnalyticsPanel, PaymentsPanel, PromoPanel, ReviewReports, SupportInbox } from './AdminPanels.jsx';
import BotAdmin from './BotAdmin.jsx';
import EventsPanel from './EventsPanel.jsx';
import EvaluatePanel from './EvaluatePanel.jsx';
import PeoplePanel from './PeoplePanel.jsx';
import PuzzlesPanel from './PuzzlesPanel.jsx';
import { InstructorEarnings, InstructorsPanel } from './Instructors.jsx';

const STATE_LABEL = { empty: 'Empty', incomplete: 'Needs attention', ready: 'Ready' };

function SaveIndicator({ state }) {
  if (!state) return null;
  const { status, error, flush } = state;
  if (status === 'saving') return <span className="save-state"><Loader2 size={14} className="spin" /> Saving…</span>;
  if (status === 'dirty') return <span className="save-state">Unsaved changes</span>;
  if (status === 'error') return <span className="save-state is-error" title={error}><AlertCircle size={14} /> Not saved: {error} <button className="link" onClick={() => flush?.()}>Retry</button></span>;
  return <span className="save-state is-saved"><Check size={14} /> Saved</span>;
}

function NewBookDialog({ user, onClose, onCreate }) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState(user?.name || '');
  const [category, setCategory] = useState('Openings');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async event => {
    event.preventDefault();
    if (!title.trim()) { setError('Give your book a title.'); return; }
    setBusy(true);
    try { await onCreate({ title: title.trim(), author: author.trim(), category }); } catch (e) { setError(e.message); setBusy(false); }
  };
  return (
    <Dialog title="Start a new book" onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <p className="muted">Just the essentials — you can change everything later. We will set up a first chapter and lesson so you can start writing right away.</p>
        <label className="field"><span className="field-label">Title</span><input className="input input-lg" value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. The Vienna Game for Club Players" maxLength={180} /></label>
        <div className="field-row">
          <label className="field"><span className="field-label">Author</span><input className="input" value={author} onChange={e => setAuthor(e.target.value)} /></label>
          <label className="field"><span className="field-label">Category</span><select className="select" value={category} onChange={e => setCategory(e.target.value)}>{['Openings', 'Middlegame', 'Tactics', 'Strategy', 'Endgames'].map(c => <option key={c}>{c}</option>)}</select></label>
        </div>
        {error && <p className="field-error">{error}</p>}
        <div className="dialog-actions"><button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create and start writing'}</button></div>
      </form>
    </Dialog>
  );
}

/** The Studio's pages in groups. Instructors see only their books and their earnings. */
const STUDIO_GROUPS = [
  { key: 'content', label: 'Content', icon: BookOpen, items: [['books', 'Books'], ['import', 'Book import'], ['puzzles', 'Puzzles'], ['evaluate', 'Evaluate'], ['bots', 'Chess bots'], ['events', 'Events']] },
  { key: 'people', label: 'People and sales', icon: Users, items: [['people', 'People'], ['analytics', 'Analytics'], ['payments', 'Payments'], ['instructors', 'Instructors'], ['promos', 'Promo codes']] },
  { key: 'inbox', label: 'Inbox', icon: Inbox, items: [['support', 'Help requests'], ['reviews', 'Reported reviews']] },
  { key: 'site', label: 'Site settings', icon: Settings, items: [['site', 'Site settings']] },
];
const INSTRUCTOR_GROUPS = [{ key: 'mine', label: 'My books', icon: BookOpen, items: [['books', 'My books'], ['earnings', 'Earnings']] }];

/** An instructor's draft that waits for an admin to publish it. */
const ReviewBadge = () => <span className="badge badge-review">Waiting for review</span>;

function Shelf({ books, allBooks = books, onOpen, onNew, onImport, isAdmin = true }) {
  if (!books.length) {
    return (
      <EmptyState glyph="♘" title="Write your first chess book" action={<span className="inline-form"><button className="btn btn-primary btn-lg" onClick={onNew}><Plus size={17} /> Start a new book</button>{isAdmin && <button className="btn btn-lg" onClick={onImport}><FileUp size={17} /> Import from a text file</button>}</span>}>
        Books are made of chapters and lessons. Each lesson is a short sequence of explanations, positions and exercises.
      </EmptyState>
    );
  }
  return (
    <div className="shelf">
      {/* books waiting for review first, so an admin sees them */}
      {[...books].sort((a, b) => Number(Boolean(b.reviewRequested)) - Number(Boolean(a.reviewRequested))).map(book => {
        const r = bookReadiness(book);
        return (
          <button key={book.id} className="shelf-row" onClick={() => onOpen(book.id)}>
            <BookCover book={book} size="sm" />
            <span className="shelf-main">
              <b>{book.title}{editionsOf(book, allBooks).filter(item => item.id !== book.id).map(item => <span key={item.id} className="badge edition-tag">{item.language === 'ar' ? 'العربية' : 'English'}</span>)}</b>
              <small>{book.instructor ? `By instructor ${book.instructor} · ` : null}{book.author || 'No author yet'} · {book.chapterList?.length || 0} chapters · {r.lessonCount} lessons · {r.exerciseCount} exercises</small>
            </span>
            <span className="shelf-state">
              {book.reviewRequested ? <ReviewBadge /> : <StatusBadge status={book.status} />}
              <small className={r.needsWork.length ? 'is-warn' : 'is-ok'}>{r.needsWork.length ? `${r.needsWork.length} lesson${r.needsWork.length === 1 ? '' : 's'} to finish` : r.lessonCount ? 'All lessons ready' : 'No lessons yet'}</small>
            </span>
            <ChevronRight size={18} className="flip-rtl muted" />
          </button>
        );
      })}
    </div>
  );
}

function ChapterPanel({ book, chapter, index, onRename, onAddLesson, onOpenLesson, onDelete }) {
  const [title, setTitle] = useState(chapter.title);
  const inputRef = useRef(null);
  useEffect(() => { setTitle(chapter.title); if (/^Chapter \d+$/.test(chapter.title)) inputRef.current?.select(); }, [chapter.id]);
  const commit = () => { if (title.trim() && title.trim() !== chapter.title) onRename(title.trim()); else setTitle(chapter.title); };
  return (
    <div className="chapter-panel">
      <span className="eyebrow">Chapter {index + 1}</span>
      <input ref={inputRef} className="title-input" value={title} onChange={e => setTitle(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} aria-label="Chapter title" maxLength={180} />
      <ol className="lesson-rows">
        {(chapter.lessons || []).map((lesson, i) => {
          const s = lessonStatus(lesson);
          return (
            <li key={lesson.id}>
              <button className="lesson-row" onClick={() => onOpenLesson(lesson.id)}>
                <span className="lesson-row-num">{i + 1}</span>
                <span className="lesson-row-title">{lesson.title}</span>
                <span className="muted small">{s.steps} steps{s.exercises ? ` · ${s.exercises} exercises` : ''}</span>
                <span className={`state-pill state-${s.state}`}>{STATE_LABEL[s.state]}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <button className="btn" onClick={onAddLesson}><Plus size={15} /> Add a lesson to this chapter</button>
      <section className="danger-zone">
        <div><b>Delete this chapter</b><p className="muted small">Also deletes its {chapter.lessons?.length || 0} lesson(s).</p></div>
        <button className="btn danger-text" onClick={onDelete}><Trash2 size={15} /> Delete chapter</button>
      </section>
      <p className="muted small">{book.title}</p>
    </div>
  );
}

/** One chapter's lessons, reorderable by dragging within the chapter. */
function OutlineLessons({ chapter, sel, onSelect, onMoveLesson, onDeleteLesson, onAddLesson, busy }) {
  const dragProps = useDragReorder(`lessons-${chapter.id}`, (from, to) => onMoveLesson(chapter, from, to), { disabled: busy });
  return (
    <ol className="outline-lessons">
      {(chapter.lessons || []).map((lesson, l) => {
        const s = lessonStatus(lesson).state;
        const on = sel.type === 'lesson' && sel.id === lesson.id;
        return (
          <li key={lesson.id} className={`outline-row ${on ? 'is-selected' : ''}`} {...dragProps(l)} title="Drag to reorder">
            <button className="outline-label" onClick={() => onSelect({ type: 'lesson', id: lesson.id })} aria-current={on ? 'page' : undefined}>
              <span className={`state-dot state-${s}`} title={STATE_LABEL[s]} /><span className="outline-text">{lesson.title}</span>
            </button>
            <span className="outline-tools">
              <button className="icon-btn icon-btn-sm" disabled={busy || l === 0} onClick={() => onMoveLesson(chapter, l, l - 1)} aria-label={`Move ${lesson.title} up`}><ChevronUp size={14} /></button>
              <button className="icon-btn icon-btn-sm" disabled={busy || l === chapter.lessons.length - 1} onClick={() => onMoveLesson(chapter, l, l + 1)} aria-label={`Move ${lesson.title} down`}><ChevronDown size={14} /></button>
              <button className="icon-btn icon-btn-sm" disabled={busy} onClick={() => onDeleteLesson(lesson)} aria-label={`Delete ${lesson.title}`}><Trash2 size={13} /></button>
            </span>
          </li>
        );
      })}
      <li><button className="outline-add" disabled={busy} onClick={() => onAddLesson(chapter)}><Plus size={13} /> Add lesson</button></li>
    </ol>
  );
}

function Outline({ book, sel, onSelect, onAddChapter, onAddLesson, onMoveChapter, onMoveLesson, onDeleteLesson, busy }) {
  const r = bookReadiness(book);
  const chapterDrag = useDragReorder('chapters', onMoveChapter, { disabled: busy });
  return (
    <aside className="outline" aria-label="Book outline">
      <button className={`outline-book ${sel.type === 'book' ? 'is-selected' : ''}`} onClick={() => onSelect({ type: 'book' })}>
        <BookCover book={book} size="xs" />
        <span><b>{book.title}</b><small>Book details & publishing</small></span>
      </button>
      <ol className="outline-chapters">
        {(book.chapterList || []).map((chapter, c) => (
          <li key={chapter.id} className="outline-chapter">
            <div {...chapterDrag(c)} title="Drag to reorder" className={`outline-row outline-chapter-row ${sel.type === 'chapter' && sel.id === chapter.id ? 'is-selected' : ''}`}>
              <button className="outline-label" onClick={() => onSelect({ type: 'chapter', id: chapter.id })}>
                <span className="outline-num">{c + 1}</span><span className="outline-text">{chapter.title}</span>
              </button>
              <span className="outline-tools">
                <button className="icon-btn icon-btn-sm" disabled={busy || c === 0} onClick={() => onMoveChapter(c, c - 1)} aria-label={`Move ${chapter.title} up`}><ChevronUp size={14} /></button>
                <button className="icon-btn icon-btn-sm" disabled={busy || c === book.chapterList.length - 1} onClick={() => onMoveChapter(c, c + 1)} aria-label={`Move ${chapter.title} down`}><ChevronDown size={14} /></button>
              </span>
            </div>
            <OutlineLessons chapter={chapter} sel={sel} onSelect={onSelect} onMoveLesson={onMoveLesson} onDeleteLesson={onDeleteLesson} onAddLesson={onAddLesson} busy={busy} />
          </li>
        ))}
      </ol>
      <button className="outline-add outline-add-chapter" disabled={busy} onClick={onAddChapter}><Plus size={14} /> Add chapter</button>
      <button className={`outline-badge ${sel.type === 'badge' ? 'is-selected' : ''} ${book.badge ? 'has-badge' : ''}`} onClick={() => onSelect({ type: 'badge' })}>
        <Medal size={16} />
        <span><b>{book.badge ? book.badge.name : 'Add a completion badge'}</b><small>{book.badge ? 'Completion badge · end of the book' : 'Optional · awarded at the end of the book'}</small></span>
      </button>
      <footer className="outline-foot">
        <span><span className="state-dot state-ready" /> Ready</span>
        <span><span className="state-dot state-incomplete" /> Needs attention</span>
        <span><span className="state-dot state-empty" /> Empty</span>
        <b>{r.lessonCount - r.needsWork.length} of {r.lessonCount} lessons ready</b>
      </footer>
    </aside>
  );
}

export default function Studio({ books, user, isAdmin, initialBookId = null, refreshBooks, patchBook, removeBook, openBookPage, openPractice, readAsStudent, notify, site }) {
  const [area, setArea] = useState('books');
  const [bookId, setBookId] = useState(initialBookId);
  const [sel, setSel] = useState({ type: 'book' });
  const [saveState, setSaveState] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const book = books.find(item => item.id === bookId);
  const chapter = sel.type === 'chapter' ? book?.chapterList?.find(c => c.id === sel.id)
    : sel.type === 'lesson' ? book?.chapterList?.find(c => c.lessons?.some(l => l.id === sel.id)) : null;
  const lesson = sel.type === 'lesson' ? chapter?.lessons?.find(l => l.id === sel.id) : null;

  useEffect(() => { if (bookId && !book) { setBookId(null); setSel({ type: 'book' }); } }, [book, bookId]);
  useEffect(() => { if (!['book', 'badge'].includes(sel.type) && book && !chapter) setSel({ type: 'book' }); }, [book, chapter, sel.type]);

  const reportSave = (status, error, flush) => setSaveState({ status, error, flush });
  const flushPending = async () => { if (saveState?.status === 'dirty' || saveState?.status === 'saving') await saveState.flush?.(); };
  const select = async next => { await flushPending(); setSaveState(null); setSel(next); window.scrollTo({ top: 0 }); };
  const run = async (fn, ok) => {
    setBusy(true);
    try { const result = await fn(); if (ok) notify(ok); return result; } catch (e) { notify(e.message); return null; } finally { setBusy(false); }
  };

  const createBook = async ({ title, author, category }) => {
    const created = await api('/api/books', { method: 'POST', body: { title, author, category, status: 'draft', language: 'en', objectives: [] } });
    const chapterRow = await api(`/api/books/${enc(created.id)}/chapters`, { method: 'POST', body: { title: 'Chapter 1' } });
    const lessonRow = await api(`/api/books/${enc(created.id)}/lessons`, { method: 'POST', body: { chapterId: chapterRow.id, title: 'Untitled lesson', pages: [] } });
    await refreshBooks();
    setDialog(null);
    setBookId(created.id);
    setSel({ type: 'lesson', id: lessonRow.id });
  };
  const addChapter = () => run(async () => {
    const row = await api(`/api/books/${enc(book.id)}/chapters`, { method: 'POST', body: { title: `Chapter ${(book.chapterList?.length || 0) + 1}` } });
    await refreshBooks();
    await select({ type: 'chapter', id: row.id });
  });
  const addLesson = target => run(async () => {
    await flushPending();
    const row = await api(`/api/books/${enc(book.id)}/lessons`, { method: 'POST', body: { chapterId: target.id, title: 'Untitled lesson', pages: [] } });
    await refreshBooks();
    setSaveState(null);
    setSel({ type: 'lesson', id: row.id });
  });
  const reorder = (url, items, from, to) => {
    if (to < 0 || to >= items.length || from === to) return;
    const ids = moveItem(items.map(item => item.id), from, to);
    return run(async () => { await flushPending(); await api(url, { method: 'PATCH', body: { ids } }); await refreshBooks(); });
  };
  // `to` is a target index; the up/down buttons pass index ± 1.
  const moveChapter = (from, to) => reorder(`/api/books/${enc(book.id)}/chapters/order`, book.chapterList, from, to);
  const moveLesson = (ch, from, to) => reorder(`/api/books/${enc(book.id)}/chapters/${enc(ch.id)}/lessons/order`, ch.lessons, from, to);
  const deleteLesson = item => {
    if (!window.confirm(`Delete the lesson “${item.title}”? Its content and student progress for it will be removed.`)) return;
    run(async () => {
      await api(`/api/books/${enc(book.id)}/lessons/${enc(item.id)}`, { method: 'DELETE' });
      if (sel.id === item.id) { setSaveState(null); setSel({ type: 'book' }); }
      await refreshBooks();
    }, 'Lesson deleted');
  };
  const deleteChapter = item => {
    if (!window.confirm(`Delete “${item.title}” and its ${item.lessons?.length || 0} lesson(s)?`)) return;
    run(async () => {
      await api(`/api/books/${enc(book.id)}/chapters/${enc(item.id)}`, { method: 'DELETE' });
      setSel({ type: 'book' });
      await refreshBooks();
    }, 'Chapter deleted');
  };
  const renameChapter = (item, title) => run(async () => {
    await api(`/api/books/${enc(book.id)}/chapters/${enc(item.id)}`, { method: 'PATCH', body: { title } });
    patchBook(book.id, b => ({ ...b, chapterList: b.chapterList.map(c => (c.id === item.id ? { ...c, title } : c)) }));
  });
  // instructors: send a draft to the admins to publish, or take it back
  const setReview = review => run(async () => {
    await flushPending();
    await api(`/api/books/${enc(book.id)}`, { method: 'PATCH', body: { review } });
    patchBook(book.id, b => ({ ...b, reviewRequested: review }));
    setDialog(null);
  }, review ? 'Sent for review. An admin will publish it.' : 'Review request taken back.');
  const setStatus = status => run(async () => {
    await flushPending();
    await api(`/api/books/${enc(book.id)}`, { method: 'PATCH', body: { status } });
    patchBook(book.id, b => ({ ...b, status, reviewRequested: false }));
    setDialog(null);
  }, status === 'published' ? 'Your book is published.' : 'Book moved back to drafts.');
  const lessonSaved = saved => patchBook(book.id, b => {
    const swap = item => (item.id === saved.id ? { ...item, ...saved } : item);
    return { ...b, lessons: b.lessons.map(swap), chapterList: b.chapterList.map(c => ({ ...c, lessons: c.lessons.map(swap) })) };
  });

  if (!book && area === 'importer' && isAdmin) {
    return (
      <div className="page studio-home">
        <Importer
          notify={notify}
          books={books}
          onBack={() => setArea('books')}
          onCreated={async (id, { edition = false } = {}) => {
            await refreshBooks();
            setArea('books');
            setBookId(id);
            setSel({ type: 'book' });
            notify(edition ? 'The translation was added inside this book.' : 'Your book was imported as a draft.');
          }}
        />
      </div>
    );
  }
  if (!book) {
    const tab = (key, label) => <button role="tab" aria-selected={area === key} className={area === key ? 'is-on' : ''} onClick={() => setArea(key)}>{label}</button>;
    return (
      <div className="page studio-home">
        <header className="page-head">
          <div><h1>Studio</h1><p className="lede">{isAdmin ? 'Write and publish interactive chess books.' : 'Write your chess books. An admin publishes each one after a review.'}</p></div>
          {area === 'books' && books.length > 0 && (
            <span className="inline-form">
              {isAdmin && <button className="btn" onClick={() => setArea('importer')}><FileUp size={16} /> Import a book</button>}
              <button className="btn btn-primary" onClick={() => setDialog('new')}><Plus size={16} /> New book</button>
            </span>
          )}
        </header>
        {(() => {
          // Admins have many pages: four groups on top, the chosen group's pages underneath.
          const groups = isAdmin ? STUDIO_GROUPS : INSTRUCTOR_GROUPS;
          const current = groups.find(g => g.items.some(([key]) => key === area)) || groups[0];
          return (
            <nav className="studio-nav" aria-label="Studio">
              {groups.length > 1 && (
                <div className="subnav studio-groups" role="tablist">
                  {groups.map(g => {
                    const Icon = g.icon;
                    return <button key={g.key} role="tab" aria-selected={g === current} className={g === current ? 'is-on' : ''} onClick={() => setArea(g.items[0][0])}><Icon size={16} aria-hidden="true" /> {g.label}</button>;
                  })}
                </div>
              )}
              {current.items.length > 1 && (
                <div className="studio-pages" role="tablist" aria-label={current.label}>
                  {current.items.map(([key, label]) => tab(key, label))}
                </div>
              )}
            </nav>
          );
        })()}
        {area === 'books' && <Shelf isAdmin={isAdmin} books={studioBooks(books)} allBooks={books} onOpen={id => { setBookId(id); setSel({ type: 'book' }); }} onNew={() => setDialog('new')} onImport={() => setArea('importer')} />}
        {area === 'earnings' && !isAdmin && <InstructorEarnings />}
        {area === 'instructors' && isAdmin && <InstructorsPanel notify={notify} />}
        {area === 'import' && isAdmin && <PgnImport notify={notify} onCreated={async id => { await refreshBooks(); setArea('books'); setBookId(id); setSel({ type: 'book' }); }} />}
        {area === 'import' && isAdmin && <ImportGuide onStart={() => setArea('importer')} />}
        {area === 'puzzles' && isAdmin && <PuzzlesPanel notify={notify} />}
        {area === 'people' && isAdmin && <PeoplePanel books={books} notify={notify} />}
        {area === 'analytics' && isAdmin && <AnalyticsPanel />}
        {area === 'payments' && isAdmin && <PaymentsPanel notify={notify} />}
        {area === 'promos' && isAdmin && <PromoPanel notify={notify} books={books} />}
        {area === 'support' && isAdmin && <SupportInbox notify={notify} />}
        {area === 'reviews' && isAdmin && <ReviewReports notify={notify} />}
        {area === 'bots' && isAdmin && <BotAdmin notify={notify} />}
        {area === 'events' && isAdmin && <EventsPanel notify={notify} />}
        {area === 'evaluate' && isAdmin && <EvaluatePanel notify={notify} />}
        {area === 'site' && isAdmin && <SiteSettings {...site} notify={notify} />}
        {dialog === 'new' && <NewBookDialog user={user} onClose={() => setDialog(null)} onCreate={createBook} />}
      </div>
    );
  }

  const readiness = bookReadiness(book);
  const chapterIndex = chapter ? book.chapterList.indexOf(chapter) : -1;
  const hasLessons = (book.chapterList || []).some(c => c.lessons?.length);
  return (
    <div className="workspace">
      <Outline book={book} sel={sel} busy={busy} onSelect={select} onAddChapter={addChapter} onAddLesson={addLesson} onMoveChapter={moveChapter} onMoveLesson={moveLesson} onDeleteLesson={deleteLesson} />
      <div className="ws-main">
        <header className="ws-bar">
          <nav className="crumbs" aria-label="You are here">
            <button className="link-quiet" onClick={async () => { await flushPending(); setBookId(null); }}><ArrowLeft size={14} className="flip-rtl" /> Studio</button>
            <span className="crumb-sep">/</span>
            <button className={sel.type === 'book' ? 'crumb-on' : 'link-quiet'} onClick={() => select({ type: 'book' })}>{book.title}</button>
            {chapter && <><span className="crumb-sep">/</span><button className={sel.type === 'chapter' ? 'crumb-on' : 'link-quiet'} onClick={() => select({ type: 'chapter', id: chapter.id })}>Ch. {chapterIndex + 1} · {chapter.title}</button></>}
            {lesson && <><span className="crumb-sep">/</span><span className="crumb-on">{lesson.title}</span></>}
            {sel.type === 'badge' && <><span className="crumb-sep">/</span><span className="crumb-on">Completion badge</span></>}
          </nav>
          <span className="ws-bar-spacer" />
          <SaveIndicator state={saveState} />
          {book.reviewRequested ? <ReviewBadge /> : <StatusBadge status={book.status} />}
          {readAsStudent && (
            <button className="btn btn-sm" disabled={!hasLessons} title={hasLessons ? 'Open the book in the reader, as a student sees it. Nothing is published.' : 'Add a lesson first.'}
              onClick={async () => { await flushPending(); readAsStudent(book.id); }}><BookOpen size={14} /> Read as a student</button>
          )}
          {book.status === 'published'
            ? <button className="btn btn-sm" onClick={() => openBookPage(book.id)}><Eye size={14} /> View live</button>
            : !isAdmin && book.reviewRequested
              ? <button className="btn btn-sm" disabled={busy} onClick={() => setReview(false)}>Take back</button>
              : <button className="btn btn-sm btn-primary" onClick={() => setDialog('publish')}>{isAdmin ? 'Publish…' : 'Send for review…'}</button>}
        </header>
        <div className="ws-content">
          {sel.type === 'book' && (
            <BookSettings
              key={book.id}
              brandLogo={site.brand?.logoUrl}
              isAdmin={isAdmin}
              book={book}
              allBooks={books}
              onOpenBook={async id => { await flushPending(); setSaveState(null); setBookId(id); setSel({ type: 'book' }); window.scrollTo({ top: 0 }); }}
              refreshBooks={refreshBooks}
              notify={notify}
              onSaveState={reportSave}
              onSaved={value => patchBook(book.id, b => ({ ...b, ...value }))}
              onOpenLesson={id => select({ type: 'lesson', id })}
              onViewPage={() => openBookPage(book.id)}
              onTryPractice={async () => { await flushPending(); openPractice?.(book.id); }}
              onPublish={() => setDialog('publish')}
              onUnpublish={() => setStatus('draft')}
              onCancelReview={() => setReview(false)}
              onDelete={() => {
                const others = editionsOf(book, books).filter(item => item.id !== book.id);
                const isMain = mainEdition(book, books).id === book.id;
                const lang = item => (item.language === 'ar' ? 'Arabic' : 'English');
                const question = !others.length ? `Delete “${book.title}” permanently?`
                  : isMain ? `Delete “${book.title}” and its ${others.map(lang).join(' and ')} version permanently?`
                  : `Delete only the ${lang(book)} version of this book? “${mainEdition(book, books).title}” stays.`;
                if (window.confirm(question)) removeBook(book.id, { all: isMain });
              }}
            />
          )}
          {sel.type === 'chapter' && chapter && (
            <ChapterPanel key={chapter.id} book={book} chapter={chapter} index={chapterIndex} onRename={title => renameChapter(chapter, title)} onAddLesson={() => addLesson(chapter)} onOpenLesson={id => select({ type: 'lesson', id })} onDelete={() => deleteChapter(chapter)} />
          )}
          {sel.type === 'badge' && (
            <BadgeEditor key={`badge-${book.id}`} book={book} brand={site.brand} notify={notify} onSaveState={reportSave} onSaved={badge => patchBook(book.id, b => ({ ...b, badge }))} />
          )}
          {sel.type === 'lesson' && lesson && (
            <LessonEditor key={lesson.id} book={book} chapter={chapter} lesson={lesson} onSaved={lessonSaved} onSaveState={reportSave} />
          )}
        </div>
      </div>
      {dialog === 'publish' && (
        <Dialog
          title={readiness.ready ? (isAdmin ? 'Publish this book?' : 'Send this book for review?') : 'Not quite ready to publish'}
          onClose={() => setDialog(null)}
          footer={<><button className="btn btn-quiet" onClick={() => setDialog(null)}>{readiness.ready ? 'Cancel' : 'Keep writing'}</button>{isAdmin
            ? <button className="btn btn-primary" disabled={!readiness.ready || busy} onClick={() => setStatus('published')}>Publish</button>
            : <button className="btn btn-primary" disabled={!readiness.ready || busy} onClick={() => setReview(true)}>Send for review</button>}</>}
        >
          <p className="muted">{!readiness.ready ? 'Students would meet empty or broken pages. Finish these first:'
            : isAdmin ? `Students will be able to find “${book.title}” in the catalogue. You can keep editing after publishing.${book.instructor ? ` It was written by the instructor ${book.instructor}.` : ''}`
            : `An admin reads “${book.title}” and publishes it. You can keep editing while you wait.`}</p>
          <ReadinessList book={book} onOpenLesson={id => { setDialog(null); select({ type: 'lesson', id }); }} />
        </Dialog>
      )}
    </div>
  );
}
