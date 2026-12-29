import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, Check, Flag, List, Lock, NotebookPen, Sparkles, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { playCompleteSound, setSoundEnabled, soundEnabled } from '../ui/sound.js';
import { isGraded, stepsFromLesson } from '../courses/steps.js';
import { completedExerciseIds, completedLessonIds, lessonIsComplete } from '../progress/completion.js';
import { t, tn } from '../i18n.js';
import { formatHours } from '../courses/metadata.js';
import Prose from '../ui/Prose.jsx';
import { KingGlyph } from '../ui/pieces.jsx';
import StepView from './StepView.jsx';
import { useBookBot } from '../openingbot/identity.jsx';

function locate(book, lessonId) {
  const chapters = book.chapterList || [];
  for (let c = 0; c < chapters.length; c++) {
    const l = (chapters[c].lessons || []).findIndex(item => item.id === lessonId);
    if (l >= 0) return { chapter: chapters[c], chapterNumber: c + 1, lessonNumber: l + 1 };
  }
  return { chapter: null, chapterNumber: 1, lessonNumber: 1 };
}

/** The panel that slides over the lesson: Escape, the X or a click beside it closes it. */
function Drawer({ label, title, onClose, children }) {
  const panel = useRef(null), close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement;
    panel.current?.focus({ preventScroll: true });
    const onKey = event => { if (event.key === 'Escape') close.current(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); before?.focus?.({ preventScroll: true }); };
  }, []);
  return (
    <div className="drawer-layer" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={panel}>
        <header>
          <div><small>{label}</small><b>{title}</b></div>
          <button className="icon-btn" onClick={onClose} aria-label={t('Close')}><X size={18} /></button>
        </header>
        {children}
      </aside>
    </div>
  );
}

export function ContentsDrawer({ book, currentId, progress, onOpen, onClose, canOpen = () => true }) {
  const bot = useBookBot(book);
  return (
    <Drawer label={t('Contents')} title={book.title} onClose={onClose}>
        <div className="drawer-body">
          {(book.chapterList || []).map((chapter, c) => (
            <section key={chapter.id || c} className="toc-chapter">
              <h3><span>{c + 1}</span>{chapter.title}</h3>
              <ol>
                {(chapter.lessons || []).map(lesson => {
                  const index = book.lessons.findIndex(item => item.id === lesson.id);
                  const done = lessonIsComplete(progress, lesson.id);
                  const current = lesson.id === currentId;
                  const open = canOpen(lesson);
                  return (
                    <li key={lesson.id}>
                      <button className={`toc-lesson ${current ? 'is-current' : ''}`} aria-current={current ? 'step' : undefined} disabled={!open} onClick={() => onOpen(index)}>
                        <span className={`toc-state ${done ? 'is-done' : ''}`}>{done ? <Check size={12} strokeWidth={3} /> : open ? null : <Lock size={11} />}</span>
                        <span><bdi>{lesson.title}</bdi></span>
                        {bot?.line(lesson.id)?.mastered && <span className="toc-mastered" title={t('Line mastered')} aria-label={t('Line mastered')}>♞</span>}
                        {lesson.isPreview && !book.owned && <span className="tag tag-free">{t('Free preview')}</span>}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
    </Drawer>
  );
}

function NotesDrawer({ book, notes, lesson, stepIndex, stepTitle, onSave, onDelete, onOpenAt, onClose }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const lessonOf = id => book.lessons.findIndex(item => item.id === id);
  const sorted = notes.slice().sort((a, b) => lessonOf(a.lessonId) - lessonOf(b.lessonId) || a.stepIndex - b.stepIndex);
  const add = async event => {
    event.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    const ok = await onSave({ lessonId: lesson.id, stepIndex, stepTitle, kind: 'note', body: text.trim() });
    setBusy(false);
    if (ok) setText('');
  };
  return (
    <Drawer label={t('Notes and bookmarks')} title={book.title} onClose={onClose}>
        <div className="drawer-body">
          <form className="note-form" onSubmit={add}>
            <label className="field">
              <span className="field-label">{t('Note on this step')} <i>{lesson.title} · {t('Step {n}', { n: stepIndex + 1 })}</i></span>
              <textarea className="input textarea" rows={3} value={text} onChange={e => setText(e.target.value)} maxLength={5000} placeholder={t('What do you want to remember here?')} dir="auto" />
            </label>
            <button className="btn btn-primary btn-sm" disabled={busy || !text.trim()}>{t('Save note')}</button>
          </form>
          {sorted.length ? (
            <ul className="note-list">
              {sorted.map(note => {
                const index = lessonOf(note.lessonId);
                const target = book.lessons[index];
                return (
                  <li key={note.id} className={`note-item note-${note.kind}`}>
                    <button className="note-open" disabled={index < 0} onClick={() => onOpenAt(index, note.stepIndex)}>
                      {note.kind === 'bookmark' ? <BookmarkCheck size={15} /> : <NotebookPen size={15} />}
                      <span>
                        <small className="muted">{target?.title || t('Removed lesson')} · {t('Step {n}', { n: note.stepIndex + 1 })}{note.stepTitle ? ` · ${note.stepTitle}` : ''}</small>
                        {note.kind === 'note' ? <span className="note-body" dir="auto">{note.body}</span> : <span className="note-body">{t('Bookmark')}</span>}
                      </span>
                    </button>
                    <button className="icon-btn icon-btn-sm" onClick={() => onDelete(note.id)} aria-label={t('Delete')}><Trash2 size={13} /></button>
                  </li>
                );
              })}
            </ul>
          ) : <p className="muted small">{t('Bookmark a step or write a note and it will be listed here.')}</p>}
        </div>
    </Drawer>
  );
}

/**
 * The student's reading experience for one lesson: one step at a time, board on the left,
 * text and feedback on the right, a step track on top and a clear finish.
 */
/** Window keydown listener calling whatever handler `ref.current` holds at the time. */
function useKeys(ref) {
  useEffect(() => {
    const onKey = event => ref.current?.(event);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ref]);
}

export default function LessonReader({
  book, lessonIndex, initialStep = 0, progress, canSave, onExit, onOpenLesson, onOpenAt, onStepChange, onExerciseSolved, onFinishLesson,
  preview = false, notes = null, onSaveNote, onDeleteNote, onReport, onTrack, onEnroll, enrollLabel, practice = null, lineCard = null,
}) {
  const lesson = book.lessons?.[lessonIndex];
  const steps = useMemo(() => stepsFromLesson(lesson), [lesson]);
  const [stepIndex, setStepIndex] = useState(Math.min(initialStep, Math.max(0, steps.length - 1)));
  const [solved, setSolved] = useState(() => new Set());
  const [firstTry, setFirstTry] = useState(() => new Set());
  const [finished, setFinished] = useState(false);
  const [forced, setForced] = useState(false);
  const [panel, setPanel] = useState(null); // 'toc' | 'notes'
  const [sound, setSound] = useState(soundEnabled);

  useEffect(() => {
    setStepIndex(Math.min(initialStep, Math.max(0, steps.length - 1)));
    setSolved(new Set());
    setFirstTry(new Set());
    setFinished(false);
    setForced(false);
  }, [lesson?.id]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [stepIndex, finished, lesson?.id]);
  useEffect(() => { if (lesson?.id) onTrack?.(preview && !book.canManage ? 'preview_start' : 'lesson_start', { lessonId: lesson.id }); }, [lesson?.id]);

  const keyHandler = useRef(null);
  useKeys(keyHandler);

  if (!lesson) return null;
  const sampleOnly = preview && !book.owned && !book.canManage;
  const canOpen = item => !sampleOnly || item.isPreview === true;
  const where = locate(book, lesson.id);
  const savedExercises = completedExerciseIds(progress, lesson.id);
  const isSolved = id => solved.has(id) || savedExercises.includes(id);
  const exerciseSteps = steps.filter(isGraded);
  const openExercises = forced ? [] : exerciseSteps.filter(step => !isSolved(step.id));
  const step = steps[stepIndex];
  const isExercise = step && isGraded(step);
  const isLast = stepIndex >= steps.length - 1;
  const nextLesson = book.lessons[lessonIndex + 1];
  const nextOpenable = nextLesson && canOpen(nextLesson);
  const alreadyComplete = lessonIsComplete(progress, lesson.id);
  const bookNotes = Array.isArray(notes) ? notes : null;
  const bookmark = bookNotes?.find(note => note.kind === 'bookmark' && note.lessonId === lesson.id && note.stepIndex === stepIndex);

  const goStep = index => {
    const next = Math.max(0, Math.min(steps.length - 1, index));
    setStepIndex(next);
    onStepChange?.(next);
  };
  const solve = (id, clean) => {
    setSolved(old => new Set(old).add(id));
    if (clean) setFirstTry(old => new Set(old).add(id));
    onExerciseSolved?.(id);
  };
  const complete = () => { playCompleteSound(); onFinishLesson?.(); };
  const finish = () => {
    setFinished(true);
    if (!exerciseSteps.filter(item => !isSolved(item.id)).length) complete();
  };
  const finishAnyway = () => { setForced(true); complete(); };
  const toggleBookmark = () => {
    if (bookmark) onDeleteNote?.(bookmark.id);
    else onSaveNote?.({ lessonId: lesson.id, stepIndex, stepTitle: step?.title || '', kind: 'bookmark', body: '' });
  };

  const canAdvance = !(isExercise && !isSolved(step.id));
  // Keyboard: Enter continues, Shift+arrows change step, F flips the board. Plain arrows stay with the board's moves.
  keyHandler.current = event => {
    if (finished || panel || event.target.closest?.('input,textarea,select,button,a,[contenteditable]')) return;
    if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey && canAdvance) { event.preventDefault(); if (isLast) finish(); else goStep(stepIndex + 1); }
    else if (event.shiftKey && event.key === 'ArrowRight') { event.preventDefault(); goStep(stepIndex + (document.documentElement.dir === 'rtl' ? -1 : 1)); }
    else if (event.shiftKey && event.key === 'ArrowLeft') { event.preventDefault(); goStep(stepIndex + (document.documentElement.dir === 'rtl' ? 1 : -1)); }
    else if ((event.key === 'f' || event.key === 'F') && !event.ctrlKey && !event.metaKey && !event.altKey) window.dispatchEvent(new Event('chessarena:flip'));
  };

  const footer = (
    <nav className="step-nav" aria-label={t('Lesson navigation')}>
      <button className="btn btn-quiet" disabled={stepIndex === 0} onClick={() => goStep(stepIndex - 1)}><ArrowLeft size={16} className="flip-rtl" /> {t('Back')}</button>
      <span className="step-count">{t('Step {n} of {total}', { n: Math.min(stepIndex + 1, steps.length || 1), total: steps.length || 1 })}</span>
      {isExercise && !isSolved(step.id)
        ? <button className="btn btn-quiet" onClick={() => { onTrack?.('exercise_skip', { lessonId: lesson.id, stepId: step.id }); if (isLast) finish(); else goStep(stepIndex + 1); }}>{t('Skip for now')}</button>
        : <button className="btn btn-primary" onClick={() => (isLast ? finish() : goStep(stepIndex + 1))}>{isLast ? t('Finish lesson') : t('Continue')} <ArrowRight size={16} className="flip-rtl" /></button>}
      <p className="key-hints" aria-hidden="true"><kbd>Enter</kbd> {t('continue')} · <kbd>Shift</kbd>+<kbd>←</kbd><kbd>→</kbd> {t('steps')} · <kbd>F</kbd> {t('flip board')}</p>
    </nav>
  );

  const lead = stepIndex === 0 && lesson.text ? <Prose text={lesson.text} className="lesson-lead" /> : null;

  let body;
  if (finished) {
    const total = completedLessonIds(progress).length + (alreadyComplete || openExercises.length ? 0 : 1);
    const courseDone = !sampleOnly && !openExercises.length && total >= book.lessons.length;
    body = openExercises.length ? (
      <section className="finish">
        <span className="finish-mark is-open" aria-hidden="true">♙</span>
        <h1>{t('Almost there')}</h1>
        <p>{openExercises.length === 1 ? t('One exercise in this lesson is still open. Solve it to complete the lesson.') : t('{n} exercises in this lesson are still open. Solve them to complete the lesson.', { n: openExercises.length })}</p>
        <ul className="finish-open">
          {openExercises.map(item => (
            <li key={item.id}><button className="btn" onClick={() => { setFinished(false); goStep(steps.indexOf(item)); }}>{item.title || t('Step {n}', { n: steps.indexOf(item) + 1 })} <ArrowRight size={15} className="flip-rtl" /></button></li>
          ))}
        </ul>
        <button className="btn btn-quiet" onClick={finishAnyway}>{t('Finish the lesson anyway')}</button>
        {book.badge && <p className="muted small">{book.badge.requireFinal ? t('Open quizzes count against the badge “{name}”: you need {pct}% of the quizzes and the final quiz.', { name: book.badge.name, pct: book.badge.threshold }) : t('Open quizzes count against the badge “{name}”: you need {pct}% of the quizzes.', { name: book.badge.name, pct: book.badge.threshold })}</p>}
      </section>
    ) : sampleOnly ? (
      <section className="finish">
        <span className="finish-mark" aria-hidden="true"><Sparkles size={32} /></span>
        <h1>{t('That was a free sample')}</h1>
        <p className="finish-sub">{tn(book.lessons.length, 'Liked it? The whole course has {n} lesson.', 'Liked it? The whole course has {n} lessons.')}{book.expectedHours ? ` ${t('About {hours} to finish', { hours: formatHours(book.expectedHours) })}.` : ''}</p>
        <div className="finish-actions">
          {onEnroll && <button className="btn btn-primary btn-lg" onClick={onEnroll}>{enrollLabel || t('Get the full course')} <ArrowRight size={17} className="flip-rtl" /></button>}
          {nextOpenable && <button className="btn btn-lg" onClick={() => onOpenLesson(lessonIndex + 1)}>{t('Next free lesson')}: {nextLesson.title}</button>}
          <button className="btn btn-lg btn-quiet" onClick={onExit}>{t('Back to the book')}</button>
        </div>
        {lineCard?.(lesson)}
      </section>
    ) : (
      <section className="finish">
        <span className="finish-mark" aria-hidden="true">{courseDone ? <KingGlyph /> : <Check size={34} strokeWidth={2.5} />}</span>
        <h1>{courseDone ? t('Course complete') : t('Lesson complete')}</h1>
        <p className="finish-sub">{courseDone ? t('You have finished every lesson in {title}.', { title: book.title }) : lesson.title}</p>
        <dl className="finish-stats">
          <div><dt>{t('Steps')}</dt><dd>{steps.length}</dd></div>
          {exerciseSteps.length > 0 && <div><dt>{t('Exercises solved')}</dt><dd>{exerciseSteps.filter(item => isSolved(item.id)).length} / {exerciseSteps.length}</dd></div>}
          {exerciseSteps.length > 0 && solved.size > 0 && <div><dt>{t('First try')}</dt><dd>{firstTry.size} / {solved.size}</dd></div>}
          {!preview && <div><dt>{t('Course progress')}</dt><dd>{Math.round(Math.min(total, book.lessons.length) / book.lessons.length * 100)}%</dd></div>}
        </dl>
        {!canSave && !preview && <p className="muted small">{t('Progress is not saved for this book.')}</p>}
        {lineCard?.(lesson)}
        <div className="finish-actions">
          {nextLesson && !courseDone
            ? <button className="btn btn-primary btn-lg" onClick={() => onOpenLesson(lessonIndex + 1)}>{t('Next lesson')}: {nextLesson.title} <ArrowRight size={17} className="flip-rtl" /></button>
            : null}
          <button className="btn btn-lg" onClick={onExit}>{t('Back to the book')}</button>
        </div>
      </section>
    );
  } else {
    body = (
      <StepView
        step={step}
        lead={lead}
        footer={footer}
        solvedBefore={step ? savedExercises.includes(step.id) : false}
        onSolved={solve}
        onMistake={id => onTrack?.('exercise_wrong', { lessonId: lesson.id, stepId: id })}
        onHint={id => onTrack?.('hint_used', { lessonId: lesson.id, stepId: id })}
      />
    );
  }

  return (
    <div className="reader">
      {sampleOnly && (
        <div className="sample-strip">
          <span><Sparkles size={14} /> {t('Free sample lesson')} — {book.title}</span>
          {onEnroll && <button className="btn btn-sm btn-primary" onClick={onEnroll}>{enrollLabel || t('Get the full course')}</button>}
        </div>
      )}
      <header className="reader-bar">
        <button className="btn btn-quiet btn-sm" onClick={onExit} aria-label={book.title}><ArrowLeft size={16} className="flip-rtl" /> <span className="reader-book"><bdi>{book.title}</bdi></span></button>
        <div className="reader-where">
          <small>{where.chapter && !/^(chapter|الفصل) \d+$/i.test(where.chapter.title.trim()) ? `${t('Chapter {n}', { n: where.chapterNumber })} · ${where.chapter.title}` : t('Chapter {n}', { n: where.chapterNumber })}</small>
          <h1 dir="auto">{lesson.title}</h1>
        </div>
        <span className="reader-tools">
          {practice}
          {bookNotes && !finished && (
            <button className={`icon-btn ${bookmark ? 'is-on' : ''}`} onClick={toggleBookmark} title={bookmark ? t('Remove bookmark') : t('Bookmark this step')} aria-label={bookmark ? t('Remove bookmark') : t('Bookmark this step')} aria-pressed={Boolean(bookmark)}>{bookmark ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}</button>
          )}
          {bookNotes && <button className="icon-btn" onClick={() => setPanel('notes')} title={t('Notes and bookmarks')} aria-label={t('Notes and bookmarks')}><NotebookPen size={17} /></button>}
          {onReport && <button className="icon-btn" onClick={() => onReport({ lesson, stepIndex })} title={t('Report a problem')} aria-label={t('Report a problem')}><Flag size={16} /></button>}
          <button className="icon-btn" onClick={() => { setSoundEnabled(!sound); setSound(!sound); }} title={sound ? t('Sound on') : t('Sound off')} aria-label={sound ? t('Sound on') : t('Sound off')} aria-pressed={sound}>{sound ? <Volume2 size={17} /> : <VolumeX size={17} />}</button>
          <button className="btn btn-sm" onClick={() => setPanel('toc')}><List size={16} /> <span className="hide-sm">{t('Contents')}</span></button>
        </span>
      </header>
      {/* phones: the bar has no room for the title, so it stands above the steps */}
      <p className="reader-title" dir="auto" aria-hidden="true">{lesson.title}</p>
      {steps.length > 1 && !finished && (
        <div className="step-track" role="list" aria-label={t('Lesson steps')}>
          {steps.map((item, index) => {
            const exercise = isGraded(item);
            const done = exercise ? isSolved(item.id) : index < stepIndex;
            const marked = bookNotes?.some(note => note.kind === 'bookmark' && note.lessonId === lesson.id && note.stepIndex === index);
            return (
              <button
                key={item.id}
                role="listitem"
                className={`seg ${index === stepIndex ? 'is-current' : ''} ${done ? 'is-done' : ''} ${exercise ? 'is-exercise' : ''} ${marked ? 'is-marked' : ''}`}
                onClick={() => goStep(index)}
                title={`${t('Step {n}', { n: index + 1 })}${item.title ? ` · ${item.title}` : ''}`}
                aria-label={t('Step {n}', { n: index + 1 })}
              />
            );
          })}
        </div>
      )}
      <div className="reader-body">{body}</div>
      {panel === 'toc' && <ContentsDrawer book={book} currentId={lesson.id} progress={progress} canOpen={canOpen} onOpen={index => { setPanel(null); onOpenLesson(index); }} onClose={() => setPanel(null)} />}
      {panel === 'notes' && bookNotes && (
        <NotesDrawer
          book={book}
          notes={bookNotes}
          lesson={lesson}
          stepIndex={stepIndex}
          stepTitle={step?.title || ''}
          onSave={onSaveNote}
          onDelete={onDeleteNote}
          onOpenAt={(index, at) => { setPanel(null); if (index === lessonIndex) goStep(at); else onOpenAt?.(index, at); }}
          onClose={() => setPanel(null)}
        />
      )}
    </div>
  );
}
