import React, { useEffect, useMemo, useRef, useState } from 'react';
import { moveItem, useDragReorder } from './dragReorder.js';
import { AlertCircle, ArrowLeft, BookOpen, Check, Inbox, Settings, Users, ChevronDown, ChevronRight, ChevronUp, Eye, FileUp, List, Loader2, Medal, Plus, Trash2 } from 'lucide-react';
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
import NewBook from './NewBook.jsx';
import InstructorHelp from './InstructorHelp.jsx';
import ReviewQueue from './ReviewQueue.jsx';
import Classes from './Classes.jsx';
import PublishedBook, { PendingChange, UpdateDialog } from './PublishedBook.jsx';
import { FirstSteps, markPreviewed, ProfilePanel, useProfile } from './Teacher.jsx';
import { forgetTeach, pendingTeach } from '../teach/pending.js';
import { AnalyticsPanel, PaymentsPanel, PromoPanel, ReviewReports, SupportInbox } from './AdminPanels.jsx';
import BotAdmin from './BotAdmin.jsx';
import EventsPanel from './EventsPanel.jsx';
import EvaluatePanel from './EvaluatePanel.jsx';
import PeoplePanel from './PeoplePanel.jsx';
import PuzzlesPanel from './PuzzlesPanel.jsx';
import { InstructorEarnings, InstructorsPanel } from './Instructors.jsx';
import SellingPanel, { FeeCheck, FeeNote, WhatsappForm, useSales } from './Selling.jsx';
import { soldByInstructor } from '../commerce/instructor.js';
import { t } from '../i18n.js';
import '../i18n.studio.ar.js';

const STATE_LABEL = { empty: 'Empty', incomplete: 'Needs attention', ready: 'Ready' };

function SaveIndicator({ state }) {
  if (!state) return null;
  const { status, error, flush } = state;
  if (status === 'saving') return <span className="save-state"><Loader2 size={14} className="spin" /> {t('Saving…')}</span>;
  if (status === 'dirty') return <span className="save-state">{t('Unsaved changes')}</span>;
  if (status === 'error') return <span className="save-state is-error" title={t(error)}><AlertCircle size={14} /> {t('Not saved: {error}', { error: t(error) })} <button className="link" onClick={() => flush?.()}>{t('Retry')}</button></span>;
  return <span className="save-state is-saved"><Check size={14} /> {t('Saved')}</span>;
}

/** The Studio's pages in groups. Instructors see only their books and their earnings. */
const STUDIO_GROUPS = [
  { key: 'content', label: 'Content', icon: BookOpen, items: [['books', 'Books'], ['import', 'Book import'], ['puzzles', 'Puzzles'], ['evaluate', 'Evaluate'], ['bots', 'Chess bots'], ['events', 'Events']] },
  { key: 'people', label: 'People and sales', icon: Users, items: [['people', 'People'], ['analytics', 'Analytics'], ['payments', 'Payments'], ['instructors', 'Instructors'], ['promos', 'Promo codes']] },
  { key: 'inbox', label: 'Inbox', icon: Inbox, items: [['queue', 'Books to review'], ['support', 'Help requests'], ['reviews', 'Reported reviews']] },
  { key: 'site', label: 'Site settings', icon: Settings, items: [['site', 'Site settings']] },
];
const INSTRUCTOR_GROUPS = [{ key: 'mine', label: 'My books', icon: BookOpen, items: [['books', 'My books'], ['classes', 'Classes'], ['selling', 'Selling'], ['profile', 'About you'], ['help', 'Help'], ['earnings', 'Earnings']] }];
/** Earnings are only from sales made through the store before; without any there is no such page. */
const instructorGroups = sales => (sales?.storeSales ? INSTRUCTOR_GROUPS : INSTRUCTOR_GROUPS.map(g => ({ ...g, items: g.items.filter(([key]) => key !== 'earnings') })));

/** For admins: what to change before the book can be published, in all of it or in single lessons. */
function SendBack({ book, busy, onSend }) {
  const [note, setNote] = useState('');
  const [rows, setRows] = useState([]); // [{ lessonId, note }]
  const change = (index, next) => setRows(old => old.map((row, i) => (i === index ? { ...row, ...next } : row)));
  const notes = rows.filter(row => row.lessonId && row.note.trim()).map(row => ({ lessonId: row.lessonId, note: row.note.trim() }));
  return (
    <form className="send-back" onSubmit={e => { e.preventDefault(); if (note.trim() || notes.length) onSend(note.trim(), notes); }}>
      <label className="field"><span className="field-label">{t('Ask {instructor} for changes', { instructor: book.instructor })}</span>
        <textarea className="input" rows={3} maxLength={2000} dir="auto" value={note} onChange={e => setNote(e.target.value)} placeholder={t('What should they change?')} /></label>
      {rows.map((row, index) => (
        <div key={index} className="send-back-lesson">
          <select className="select" aria-label={t('Lesson')} value={row.lessonId} onChange={e => change(index, { lessonId: e.target.value })}><option value="">{t('Choose a lesson')}</option>{(book.chapterList || []).map(c => <optgroup key={c.id} label={c.title}>{c.lessons.map(l => <option key={l.id} value={l.id}>{l.title}</option>)}</optgroup>)}</select>
          <textarea className="input" rows={2} maxLength={1000} dir="auto" aria-label={t('What to change in this lesson')} placeholder={t('What to change in this lesson')} value={row.note} onChange={e => change(index, { note: e.target.value })} />
          <button type="button" className="btn btn-sm btn-quiet" onClick={() => setRows(old => old.filter((_, i) => i !== index))}>{t('Remove')}</button>
        </div>
      ))}
      <span className="inline-form">
        <button type="button" className="btn btn-sm" onClick={() => setRows(old => [...old, { lessonId: '', note: '' }])}><Plus size={14} aria-hidden="true" /> {t('Note on a lesson')}</button>
        <button className="btn" disabled={busy || !(note.trim() || notes.length)}>{t('Send back')}</button>
      </span>
    </form>
  );
}

/** An instructor's draft that waits for an admin to publish it. */
const ReviewBadge = () => <span className="badge badge-review">{t('Waiting for review')}</span>;

function Shelf({ books, allBooks = books, copyOf = () => null, onOpen, onNew, isAdmin = true }) {
  if (!books.length) {
    return (
      <EmptyState glyph="♘" title={t('Write your first chess book')} action={<span className="inline-form"><button className="btn btn-primary btn-lg" onClick={onNew}><Plus size={17} /> {t('Start a new book')}</button></span>}>
        {t('Books are made of chapters and lessons. Each lesson is a short sequence of explanations, positions and exercises.')}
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
              <b>{book.title}{editionsOf(book, allBooks).filter(item => item.id !== book.id).map(item => <span key={item.id} className="badge edition-tag">{item.language === 'ar' ? 'العربية' : t('English')}</span>)}</b>
              <small>{book.instructor ? t('By instructor {instructor} · {author} · {n} chapters · {lessonCount} lessons · {exerciseCount} exercises', { instructor: book.instructor, author: book.author || t('No author yet'), n: book.chapterList?.length || 0, lessonCount: r.lessonCount, exerciseCount: r.exerciseCount }) : t('{author} · {n} chapters · {lessonCount} lessons · {exerciseCount} exercises', { author: book.author || t('No author yet'), n: book.chapterList?.length || 0, lessonCount: r.lessonCount, exerciseCount: r.exerciseCount })}</small>
            </span>
            <span className="shelf-state">
              {book.reviewRequested ? <ReviewBadge /> : book.reviewNote || book.lessonNotes?.length ? <span className="badge badge-review">{t('Needs changes')}</span> : <StatusBadge status={book.status} />}
              {book.pendingChange ? <small className="is-warn">{t('New title or price waiting')}</small> : copyOf(book) && <small className="is-warn">{t('Changes not published yet')}</small>}
              <small className={r.needsWork.length ? 'is-warn' : 'is-ok'}>{r.needsWork.length ? r.needsWork.length === 1 ? t('{n} lesson to finish', { n: r.needsWork.length }) : t('{n} lessons to finish', { n: r.needsWork.length }) : r.lessonCount ? t('All lessons ready') : t('No lessons yet')}</small>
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
  useEffect(() => { setTitle(chapter.title); if (/^(Chapter|الفصل) \d+$/.test(chapter.title)) inputRef.current?.select(); }, [chapter.id]);
  const commit = () => { if (title.trim() && title.trim() !== chapter.title) onRename(title.trim()); else setTitle(chapter.title); };
  return (
    <div className="chapter-panel">
      <span className="eyebrow">{t('Chapter {n}', { n: index + 1 })}</span>
      <input ref={inputRef} className="title-input" value={title} onChange={e => setTitle(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} aria-label={t('Chapter title')} maxLength={180} />
      <ol className="lesson-rows">
        {(chapter.lessons || []).map((lesson, i) => {
          const s = lessonStatus(lesson);
          return (
            <li key={lesson.id}>
              <button className="lesson-row" onClick={() => onOpenLesson(lesson.id)}>
                <span className="lesson-row-num">{i + 1}</span>
                <span className="lesson-row-title">{lesson.title}</span>
                <span className="muted small">{s.exercises ? t('{steps} steps · {exercises} exercises', { steps: s.steps, exercises: s.exercises }) : t('{steps} steps', { steps: s.steps })}</span>
                <span className={`state-pill state-${s.state}`}>{t(STATE_LABEL[s.state])}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <button className="btn" onClick={onAddLesson}><Plus size={15} /> {t('Add a lesson to this chapter')}</button>
      <section className="danger-zone">
        <div><b>{t('Delete this chapter')}</b><p className="muted small">{t('Also deletes its {n} lesson(s).', { n: chapter.lessons?.length || 0 })}</p></div>
        <button className="btn danger-text" onClick={onDelete}><Trash2 size={15} /> {t('Delete chapter')}</button>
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
          <li key={lesson.id} className={`outline-row ${on ? 'is-selected' : ''}`} {...dragProps(l)} title={t('Drag to reorder')}>
            <button className="outline-label" onClick={() => onSelect({ type: 'lesson', id: lesson.id })} aria-current={on ? 'page' : undefined}>
              <span className={`state-dot state-${s}`} title={t(STATE_LABEL[s])} /><span className="outline-text" dir="auto">{lesson.title}</span>
            </button>
            <span className="outline-tools">
              <button className="icon-btn icon-btn-sm" disabled={busy || l === 0} onClick={() => onMoveLesson(chapter, l, l - 1)} aria-label={t('Move {title} up', { title: lesson.title })}><ChevronUp size={14} /></button>
              <button className="icon-btn icon-btn-sm" disabled={busy || l === chapter.lessons.length - 1} onClick={() => onMoveLesson(chapter, l, l + 1)} aria-label={t('Move {title} down', { title: lesson.title })}><ChevronDown size={14} /></button>
              <button className="icon-btn icon-btn-sm" disabled={busy} onClick={() => onDeleteLesson(lesson)} aria-label={t('Delete {title}', { title: lesson.title })}><Trash2 size={13} /></button>
            </span>
          </li>
        );
      })}
      <li><button className="outline-add" disabled={busy} onClick={() => onAddLesson(chapter)}><Plus size={13} /> {t('Add lesson')}</button></li>
    </ol>
  );
}

function Outline({ book, sel, onSelect: choose, onAddChapter, onImport, onAddLesson, onMoveChapter, onMoveLesson, onDeleteLesson, busy }) {
  const r = bookReadiness(book);
  const chapterDrag = useDragReorder('chapters', onMoveChapter, { disabled: busy });
  // phones: the outline folds away once something is chosen, or the editor would open out of sight under it
  const [open, setOpen] = useState(sel.type === 'book');
  useEffect(() => { if (sel.type !== 'book') setOpen(false); }, [sel.type, sel.id]);
  const onSelect = next => { setOpen(false); choose(next); };
  return (
    <aside className={`outline ${open ? 'is-open' : ''}`} aria-label={t('Book outline')}>
      <button type="button" className="outline-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <List size={17} aria-hidden="true" /><b>{t('Book outline')}</b><ChevronDown size={17} aria-hidden="true" />
      </button>
      <button className={`outline-book ${sel.type === 'book' ? 'is-selected' : ''}`} onClick={() => onSelect({ type: 'book' })}>
        <BookCover book={book} size="xs" />
        <span><b dir="auto">{book.title}</b><small>{t('Book details & publishing')}</small></span>
      </button>
      <ol className="outline-chapters">
        {(book.chapterList || []).map((chapter, c) => (
          <li key={chapter.id} className="outline-chapter">
            <div {...chapterDrag(c)} title={t('Drag to reorder')} className={`outline-row outline-chapter-row ${sel.type === 'chapter' && sel.id === chapter.id ? 'is-selected' : ''}`}>
              <button className="outline-label" onClick={() => onSelect({ type: 'chapter', id: chapter.id })}>
                <span className="outline-num">{c + 1}</span><span className="outline-text" dir="auto">{chapter.title}</span>
              </button>
              <span className="outline-tools">
                <button className="icon-btn icon-btn-sm" disabled={busy || c === 0} onClick={() => onMoveChapter(c, c - 1)} aria-label={t('Move {title} up', { title: chapter.title })}><ChevronUp size={14} /></button>
                <button className="icon-btn icon-btn-sm" disabled={busy || c === book.chapterList.length - 1} onClick={() => onMoveChapter(c, c + 1)} aria-label={t('Move {title} down', { title: chapter.title })}><ChevronDown size={14} /></button>
              </span>
            </div>
            <OutlineLessons chapter={chapter} sel={sel} onSelect={onSelect} onMoveLesson={onMoveLesson} onDeleteLesson={onDeleteLesson} onAddLesson={onAddLesson} busy={busy} />
          </li>
        ))}
      </ol>
      <button className="outline-add outline-add-chapter" disabled={busy} onClick={onAddChapter}><Plus size={14} /> {t('Add chapter')}</button>
      <button className="outline-add outline-add-chapter" disabled={busy} onClick={onImport}><FileUp size={14} /> {t('Add from a study or PGN')}</button>
      <button className={`outline-badge ${sel.type === 'badge' ? 'is-selected' : ''} ${book.badge ? 'has-badge' : ''}`} onClick={() => onSelect({ type: 'badge' })}>
        <Medal size={16} />
        <span><b>{book.badge ? book.badge.name : t('Add a completion badge')}</b><small>{book.badge ? t('Completion badge · end of the book') : t('Optional · awarded at the end of the book')}</small></span>
      </button>
      <footer className="outline-foot">
        <span><span className="state-dot state-ready" /> {t('Ready')}</span>
        <span><span className="state-dot state-incomplete" /> {t('Needs attention')}</span>
        <span><span className="state-dot state-empty" /> {t('Empty')}</span>
        <b>{t('{n} of {lessonCount} lessons ready', { n: r.lessonCount - r.needsWork.length, lessonCount: r.lessonCount })}</b>
      </footer>
    </aside>
  );
}

export default function Studio({ books: allOfThem, user, isAdmin, initialBookId = null, refreshBooks, patchBook, removeBook, openBookPage, openPractice, readAsStudent, notify, site }) {
  const [area, setArea] = useState('books');
  const [bookId, setBookId] = useState(initialBookId);
  const [sel, setSel] = useState({ type: 'book' });
  const [saveState, setSaveState] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sales, setSales] = useSales(!isAdmin, notify);
  const [profile, setProfile] = useProfile(!isAdmin);
  // the file they tried on the Teach page waits in the import
  const [startPgn, setStartPgn] = useState('');
  useEffect(() => { const waiting = pendingTeach(); if (!waiting) return; forgetTeach(); if (waiting.pgn) setStartPgn(waiting.pgn); if (waiting.pgn || !allOfThem.length) setDialog('new'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // the private copies of published books are not books of their own
  const books = useMemo(() => allOfThem.filter(item => !item.draftOf), [allOfThem]);
  const book = allOfThem.find(item => item.id === bookId);
  const live = book?.draftOf ? books.find(item => item.id === book.draftOf) : null; // this is its copy
  const copyOf = item => allOfThem.find(other => other.draftOf === item.id);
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

  const openNew = async (id, lessonId) => {
    await refreshBooks();
    setDialog(null); setStartPgn('');
    setArea('books');
    setBookId(id);
    setSel(lessonId ? { type: 'lesson', id: lessonId } : { type: 'book' });
    window.scrollTo({ top: 0 });
  };
  const addChapter = () => run(async () => {
    const row = await api(`/api/books/${enc(book.id)}/chapters`, { method: 'POST', body: { title: t('Chapter {n}', { n: (book.chapterList?.length || 0) + 1 }) } });
    await refreshBooks();
    await select({ type: 'chapter', id: row.id });
  });
  const addLesson = target => run(async () => {
    await flushPending();
    const row = await api(`/api/books/${enc(book.id)}/lessons`, { method: 'POST', body: { chapterId: target.id, title: t('Untitled lesson'), pages: [] } });
    await refreshBooks();
    setSaveState(null);
    setSel({ type: 'lesson', id: row.id });
    window.scrollTo({ top: 0 });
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
    if (!window.confirm(t('Delete the lesson “{title}”? Its content and student progress for it will be removed.', { title: item.title }))) return;
    run(async () => {
      await api(`/api/books/${enc(book.id)}/lessons/${enc(item.id)}`, { method: 'DELETE' });
      if (sel.id === item.id) { setSaveState(null); setSel({ type: 'book' }); }
      await refreshBooks();
    }, t('Lesson deleted'));
  };
  const deleteChapter = item => {
    if (!window.confirm(t('Delete “{title}” and its {n} lesson(s)?', { title: item.title, n: item.lessons?.length || 0 }))) return;
    run(async () => {
      await api(`/api/books/${enc(book.id)}/chapters/${enc(item.id)}`, { method: 'DELETE' });
      setSel({ type: 'book' });
      await refreshBooks();
    }, t('Chapter deleted'));
  };
  const renameChapter = (item, title) => run(async () => {
    await api(`/api/books/${enc(book.id)}/chapters/${enc(item.id)}`, { method: 'PATCH', body: { title } });
    patchBook(book.id, b => ({ ...b, chapterList: b.chapterList.map(c => (c.id === item.id ? { ...c, title } : c)) }));
  });
  // instructors: change a published book in its private copy
  const editCopy = versionId => run(async () => {
    const { id } = await api(`/api/books/${enc(book.id)}/copy`, { method: 'POST', body: versionId ? { versionId } : {} });
    await refreshBooks();
    setSaveState(null); setSel({ type: 'book' }); setBookId(id); window.scrollTo({ top: 0 });
  });
  // a step students get wrong: its lesson, in the private copy
  const fixLesson = (id, lessonId) => run(async () => {
    const copy = await api(`/api/books/${enc(id)}/copy`, { method: 'POST', body: { lessonId } });
    await refreshBooks();
    setSaveState(null); setArea('books'); setSel(copy.lessonId ? { type: 'lesson', id: copy.lessonId } : { type: 'book' }); setBookId(copy.id); window.scrollTo({ top: 0 });
  });
  const throwAway = async () => {
    if (!window.confirm(t('Delete your private copy and its changes? The published book stays as it is.'))) return;
    const back = live?.id || null;
    await run(async () => { await api(`/api/books/${enc(book.id)}`, { method: 'DELETE' }); setSaveState(null); setBookId(back); setSel({ type: 'book' }); await refreshBooks(); }, t('The private copy is deleted.'));
  };
  // instructors: send a draft to the admins to publish, or take it back
  const setReview = review => run(async () => {
    await flushPending();
    await api(`/api/books/${enc(book.id)}`, { method: 'PATCH', body: { review } });
    patchBook(book.id, b => ({ ...b, reviewRequested: review, reviewNote: review ? '' : b.reviewNote, lessonNotes: review ? [] : b.lessonNotes }));
    setDialog(null);
  }, review ? t('Sent for review. An admin will publish it.') : t('Review request taken back.'));
  const setStatus = status => run(async () => {
    await flushPending();
    await api(`/api/books/${enc(book.id)}`, { method: 'PATCH', body: { status } });
    patchBook(book.id, b => ({ ...b, status, reviewRequested: false, reviewNote: status === 'published' ? '' : b.reviewNote, lessonNotes: status === 'published' ? [] : b.lessonNotes }));
    setDialog(null);
  }, status === 'published' ? t('Your book is published.') : t('Book moved back to drafts.'));
  // admins: not ready; the instructor reads why in their Studio (and by email)
  const sendBack = (reviewNote, lessonNotes) => run(async () => {
    await api(`/api/books/${enc(book.id)}`, { method: 'PATCH', body: { review: false, reviewNote, lessonNotes } });
    patchBook(book.id, b => ({ ...b, reviewRequested: false, reviewNote, lessonNotes }));
    setDialog(null);
  }, t('Sent back to the instructor.'));
  // admins: the instructor's one-time fee for this book arrived
  const setFee = feePaid => run(async () => {
    await api(`/api/books/${enc(book.id)}`, { method: 'PATCH', body: { feePaid } });
    await refreshBooks();
  }, feePaid ? t('Marked as paid.') : t('Marked as not paid.'));
  const lessonSaved = saved => patchBook(book.id, b => {
    const swap = item => (item.id === saved.id ? { ...item, ...saved } : item);
    return { ...b, lessons: b.lessons.map(swap), chapterList: b.chapterList.map(c => ({ ...c, lessons: c.lessons.map(swap) })) };
  });

  if (!book && isAdmin && area === 'importer') {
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
            notify(edition ? t('The translation was added inside this book.') : t('Your book was imported as a draft.'));
          }}
        />
      </div>
    );
  }
  if (!book) {
    const tab = (key, label) => <button role="tab" aria-selected={area === key} className={area === key ? 'is-on' : ''} onClick={() => setArea(key)}>{t(label)}</button>;
    return (
      <div className="page studio-home">
        <header className="page-head">
          <div><h1>{t('Studio')}</h1><p className="lede">{isAdmin ? t('Write and publish interactive chess books.') : t('Write your chess books. An admin publishes each one after a review.')}</p></div>
          {area === 'books' && books.length > 0 && (
            <span className="inline-form">
              {isAdmin && <button className="btn" onClick={() => setArea('importer')}><FileUp size={16} /> {t('Import a book')}</button>}
              <button className="btn btn-primary" onClick={() => setDialog('new')}><Plus size={16} /> {t('New book')}</button>
            </span>
          )}
        </header>
        {(() => {
          // Admins have many pages: four groups on top, the chosen group's pages underneath.
          const groups = isAdmin ? STUDIO_GROUPS : instructorGroups(sales);
          const current = groups.find(g => g.items.some(([key]) => key === area)) || groups[0];
          return (
            <nav className="studio-nav" aria-label={t('Studio')}>
              {groups.length > 1 && (
                <div className="subnav studio-groups" role="tablist">
                  {groups.map(g => {
                    const Icon = g.icon;
                    const waiting = g.key === 'inbox' ? books.filter(b => b.reviewRequested || b.pendingChange).length : 0;
                    return <button key={g.key} role="tab" aria-selected={g === current} className={g === current ? 'is-on' : ''} onClick={() => setArea(g.items[0][0])}><Icon size={16} aria-hidden="true" /> {t(g.label)}{waiting > 0 && <span className="nav-count" aria-label={t('{n} waiting', { n: waiting })}>{waiting}</span>}</button>;
                  })}
                </div>
              )}
              {current.items.length > 1 && (
                <div className="studio-pages" role="tablist" aria-label={t(current.label)}>
                  {current.items.map(([key, label]) => tab(key, label))}
                </div>
              )}
            </nav>
          );
        })()}
        {area === 'books' && !isAdmin && <FirstSteps books={books} sales={sales} profile={profile} onNew={() => setDialog('new')} onOpen={id => { setBookId(id); setSel({ type: 'book' }); }} onArea={setArea} />}
        {area === 'profile' && !isAdmin && <ProfilePanel user={user} profile={profile} onProfile={setProfile} sales={sales} onSales={setSales} notify={notify} />}
        {area === 'books' && <Shelf isAdmin={isAdmin} copyOf={copyOf} books={studioBooks(books)} allBooks={books} onOpen={id => { setBookId(id); setSel({ type: 'book' }); }} onNew={() => setDialog('new')} onImport={() => setArea('importer')} />}
        {area === 'classes' && !isAdmin && <Classes books={books} onFix={fixLesson} onSales={() => api('/api/instructor/sales').then(setSales).catch(() => {})} notify={notify} />}
        {area === 'help' && !isAdmin && <InstructorHelp user={user} sales={sales} />}
        {area === 'queue' && isAdmin && <ReviewQueue books={books} refreshBooks={refreshBooks} notify={notify} onOpen={id => { setBookId(id); setSel({ type: 'book' }); window.scrollTo({ top: 0 }); }} />}
        {area === 'selling' && !isAdmin && <SellingPanel books={books} sales={sales} onSales={setSales} notify={notify} />}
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
        {dialog === 'new' && <NewBook user={user} startPgn={startPgn} notify={notify} onClose={() => { setDialog(null); setStartPgn(''); }} onCreated={openNew} onText={() => { setDialog(null); setArea('importer'); }} />}
      </div>
    );
  }

  if (!isAdmin && book.status === 'published') {
    return (
      <div className="page studio-home">
        <nav className="crumbs" aria-label={t('You are here')}><button className="link-quiet" onClick={() => setBookId(null)}><ArrowLeft size={14} className="flip-rtl" /> {t('Studio')}</button></nav>
        <PublishedBook key={book.id} book={book} copy={copyOf(book)} books={books} onEdit={editCopy} onView={() => openBookPage(book.id)} onOpenBook={setBookId} refreshBooks={refreshBooks} notify={notify} />
      </div>
    );
  }

  const readiness = bookReadiness(book);
  const lessonNotes = (book.lessonNotes || []).flatMap(row => { const found = (book.chapterList || []).flatMap(c => c.lessons || []).find(l => l.id === row.lessonId); return found ? [{ ...row, lesson: found }] : []; });
  const sold = soldByInstructor(book); // a paid book by an instructor: needs the fee, and a number to write to
  const chapterIndex = chapter ? book.chapterList.indexOf(chapter) : -1;
  const hasLessons = (book.chapterList || []).some(c => c.lessons?.length);
  return (
    <div className="workspace">
      <Outline book={book} sel={sel} busy={busy} onSelect={select} onAddChapter={addChapter} onImport={async () => { await flushPending(); setDialog('import'); }} onAddLesson={addLesson} onMoveChapter={moveChapter} onMoveLesson={moveLesson} onDeleteLesson={deleteLesson} />
      <div className="ws-main">
        <header className="ws-bar">
          <nav className="crumbs" aria-label={t('You are here')}>
            <button className="link-quiet" onClick={async () => { await flushPending(); setBookId(null); }}><ArrowLeft size={14} className="flip-rtl" /> {t('Studio')}</button>
            <span className="crumb-sep">/</span>
            <button className={sel.type === 'book' ? 'crumb-on' : 'link-quiet'} dir="auto" onClick={() => select({ type: 'book' })}>{book.title}</button>
            {chapter && <><span className="crumb-sep">/</span><button className={sel.type === 'chapter' ? 'crumb-on' : 'link-quiet'} onClick={() => select({ type: 'chapter', id: chapter.id })}>{t('Ch. {n} · {title}', { n: chapterIndex + 1, title: chapter.title })}</button></>}
            {lesson && <><span className="crumb-sep">/</span><span className="crumb-on" dir="auto">{lesson.title}</span></>}
            {sel.type === 'badge' && <><span className="crumb-sep">/</span><span className="crumb-on">{t('Completion badge')}</span></>}
          </nav>
          <span className="ws-bar-spacer" />
          <SaveIndicator state={saveState} />
          {live ? <span className="badge badge-review">{t('Private copy')}</span> : book.reviewRequested ? <ReviewBadge /> : <StatusBadge status={book.status} />}
          {readAsStudent && (
            <button className="btn btn-sm" disabled={!hasLessons} title={hasLessons ? t('Open the book in the reader, as a student sees it. Nothing is published.') : t('Add a lesson first.')}
              onClick={async () => { await flushPending(); markPreviewed(); readAsStudent(book.id); }}><BookOpen size={14} /> {t('Read as a student')}</button>
          )}
          {live
            ? <button className="btn btn-sm btn-primary" disabled={busy} onClick={async () => { await flushPending(); setDialog('update'); }}>{t('Update the book…')}</button>
            : book.status === 'published'
            ? <button className="btn btn-sm" onClick={() => openBookPage(book.id)}><Eye size={14} /> {t('View live')}</button>
            : !isAdmin && book.reviewRequested
              ? <button className="btn btn-sm" disabled={busy} onClick={() => setReview(false)}>{t('Take back')}</button>
              : <button className="btn btn-sm btn-primary" onClick={() => setDialog('publish')}>{isAdmin ? t('Publish…') : t('Send for review…')}</button>}
        </header>
        <div className="ws-content">
          {(book.reviewNote || lessonNotes.length > 0) && !book.reviewRequested && !(sel.type === 'lesson' && lessonNotes.some(row => row.lessonId === sel.id)) && (
            <div className="callout callout-hint review-note"><AlertCircle size={16} aria-hidden="true" /><div><b>{isAdmin ? t('You asked for changes') : t('An admin asks for some changes')}</b>{book.reviewNote && <p dir="auto">{book.reviewNote}</p>}{lessonNotes.length > 0 && <ul className="lesson-notes">{lessonNotes.map((row, i) => <li key={i}><button type="button" className="link" onClick={() => select({ type: 'lesson', id: row.lesson.id })}><bdi>{row.lesson.title}</bdi></button><span dir="auto">{row.note}</span></li>)}</ul>}</div></div>
          )}
          {live && sel.type !== 'book' && <div className="callout callout-turn copy-note"><div><b>{t('This is your private copy')}</b><span>{t('Students still read the published book. Press “Update the book” when your changes are ready.')}</span></div></div>}
          {!live && !isAdmin && copyOf(book) && <div className="callout callout-hint copy-note"><AlertCircle size={16} aria-hidden="true" /><div><b>{t('There is also a private copy of this book')}</b><p>{t('You made it while the book was published, and it has its own changes.')}</p><button type="button" className="btn btn-sm" onClick={async () => { await flushPending(); setBookId(copyOf(book).id); }}>{t('Open the copy')}</button></div></div>}
          {isAdmin && sel.type === 'book' && <PendingChange book={book} isAdmin onDone={refreshBooks} notify={notify} />}
          {sel.type === 'book' && (
            <BookSettings
              isCopy={Boolean(live)}
              sendBack={isAdmin && book.instructor && book.reviewRequested && <SendBack book={book} busy={busy} onSend={sendBack} />}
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
              onViewPage={() => openBookPage(live?.id || book.id)}
              onTryPractice={async () => { await flushPending(); openPractice?.(book.id); }}
              onPublish={() => setDialog(live ? 'update' : 'publish')}
              fee={!sold ? null : isAdmin ? <FeeCheck book={book} busy={busy} onChange={setFee} /> : book.status !== 'published' && <FeeNote book={book} sales={sales} />}
              onUnpublish={() => setStatus('draft')}
              onCancelReview={() => setReview(false)}
              onDelete={() => {
                if (live) { throwAway(); return; }
                const others = editionsOf(book, books).filter(item => item.id !== book.id);
                const isMain = mainEdition(book, books).id === book.id;
                const lang = item => (item.language === 'ar' ? 'Arabic' : 'English');
                const question = !others.length ? t('Delete “{title}” permanently?', { title: book.title })
                  : isMain ? t('Delete “{title}” and its {v} version permanently?', { title: book.title, v: others.map(item => t(lang(item))).join(` ${t('and')} `) })
                  : t('Delete only the {book} version of this book? “{title}” stays.', { book: t(lang(book)), title: mainEdition(book, books).title });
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
          {sel.type === 'lesson' && lesson && !book.reviewRequested && lessonNotes.filter(row => row.lessonId === lesson.id).map((row, i) => <div key={i} className="callout callout-hint review-note"><AlertCircle size={16} aria-hidden="true" /><div><b>{t('What to change in this lesson')}</b><p dir="auto">{row.note}</p></div></div>)}
          {sel.type === 'lesson' && lesson && (
            <LessonEditor key={lesson.id} book={book} chapter={chapter} lesson={lesson} onSaved={lessonSaved} onSaveState={reportSave} />
          )}
        </div>
      </div>
      {dialog === 'import' && (
        <Dialog wide title={t('Add from a Lichess study or PGN file')} onClose={() => setDialog(null)}>
          <div className="nb-pgn"><PgnImport bare book={book} notify={notify} onCreated={async () => { const before = new Set((book.chapterList || []).map(c => c.id)); const rows = await refreshBooks(); setDialog(null); setSaveState(null); const added = rows.find(b => b.id === book.id)?.chapterList?.find(c => !before.has(c.id)); if (added) setSel({ type: 'chapter', id: added.id }); }} /></div>
        </Dialog>
      )}
      {dialog === 'update' && live && <UpdateDialog copyId={book.id} notify={notify} onClose={() => setDialog(null)} onUpdated={async done => { setDialog(null); setSaveState(null); setSel({ type: 'book' }); setBookId(done.id); await refreshBooks(); }} />}
      {dialog === 'publish' && (
        <Dialog
          title={readiness.ready ? isAdmin ? t('Publish this book?') : t('Send this book for review?') : t('Not quite ready to publish')}
          onClose={() => setDialog(null)}
          footer={<><button className="btn btn-quiet" onClick={() => setDialog(null)}>{readiness.ready ? t('Cancel') : t('Keep writing')}</button>{isAdmin
            ? <button className="btn btn-primary" disabled={!readiness.ready || busy || (sold && !book.feePaid)} onClick={() => setStatus('published')}>{t('Publish')}</button>
            : <button className="btn btn-primary" disabled={!readiness.ready || busy || (sold && !sales?.whatsapp)} onClick={() => setReview(true)}>{t('Send for review')}</button>}</>}
        >
          <p className="muted">{!readiness.ready ? t('Students would meet empty or broken pages. Finish these first:') : isAdmin ? book.instructor ? t('Students will be able to find “{title}” in the catalogue. You can keep editing after publishing. It was written by the instructor {instructor}.', { title: book.title, instructor: book.instructor }) : t('Students will be able to find “{title}” in the catalogue. You can keep editing after publishing.', { title: book.title }) : t('An admin reads “{title}” and publishes it. You can keep editing while you wait.', { title: book.title })}</p>
          <ReadinessList book={book} onOpenLesson={id => { setDialog(null); select({ type: 'lesson', id }); }} />
          {readiness.ready && sold && (isAdmin ? <FeeCheck book={book} busy={busy} onChange={setFee} /> : (
            <div className="stack">
              {sales && !sales.whatsapp && <WhatsappForm sales={sales} onSaved={setSales} notify={notify} />}
              <FeeNote book={book} sales={sales} />
            </div>
          ))}
        </Dialog>
      )}
    </div>
  );
}
