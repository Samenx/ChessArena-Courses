import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, List, Lock, Volume2, VolumeX, X } from 'lucide-react';
import { playCompleteSound, setSoundEnabled, soundEnabled } from '../ui/sound.js';
import { isGraded, stepsFromLesson } from '../courses/steps.js';
import { completedExerciseIds, completedLessonIds, lessonIsComplete } from '../progress/completion.js';
import { t } from '../i18n.js';
import Prose from '../ui/Prose.jsx';
import StepView from './StepView.jsx';

function locate(book, lessonId) {
  const chapters = book.chapterList || [];
  for (let c = 0; c < chapters.length; c++) {
    const l = (chapters[c].lessons || []).findIndex(item => item.id === lessonId);
    if (l >= 0) return { chapter: chapters[c], chapterNumber: c + 1, lessonNumber: l + 1 };
  }
  return { chapter: null, chapterNumber: 1, lessonNumber: 1 };
}

export function ContentsDrawer({ book, currentId, progress, onOpen, onClose, canOpen = () => true }) {
  return (
    <div className="drawer-layer" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <aside className="drawer" aria-label={t('Contents')}>
        <header>
          <div><small>{t('Contents')}</small><b>{book.title}</b></div>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <div className="drawer-body">
          {(book.chapterList || []).map((chapter, c) => (
            <section key={chapter.id || c} className="toc-chapter">
              <h3><span>{c + 1}</span>{chapter.title}</h3>
              <ol>
                {(chapter.lessons || []).map(lesson => {
                  const index = book.lessons.findIndex(item => item.id === lesson.id);
                  const done = lessonIsComplete(progress, lesson.id);
                  const current = lesson.id === currentId;
                  return (
                    <li key={lesson.id}>
                      <button className={`toc-lesson ${current ? 'is-current' : ''}`} aria-current={current ? 'step' : undefined} disabled={!canOpen(lesson)} onClick={() => onOpen(index)}>
                        <span className={`toc-state ${done ? 'is-done' : ''}`}>{done ? <Check size={12} strokeWidth={3} /> : canOpen(lesson) ? null : <Lock size={11} />}</span>
                        <span>{lesson.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      </aside>
    </div>
  );
}

/**
 * The student's reading experience for one lesson: one step at a time, board on the left,
 * text and feedback on the right, a step track on top and a clear finish.
 */
export default function LessonReader({ book, lessonIndex, initialStep = 0, progress, canSave, onExit, onOpenLesson, onStepChange, onExerciseSolved, onFinishLesson, preview = false }) {
  const lesson = book.lessons?.[lessonIndex];
  const steps = useMemo(() => stepsFromLesson(lesson), [lesson]);
  const [stepIndex, setStepIndex] = useState(Math.min(initialStep, Math.max(0, steps.length - 1)));
  const [solved, setSolved] = useState(() => new Set());
  const [firstTry, setFirstTry] = useState(() => new Set());
  const [finished, setFinished] = useState(false);
  const [toc, setToc] = useState(false);
  const [sound, setSound] = useState(soundEnabled);

  useEffect(() => {
    setStepIndex(Math.min(initialStep, Math.max(0, steps.length - 1)));
    setSolved(new Set());
    setFirstTry(new Set());
    setFinished(false);
  }, [lesson?.id]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [stepIndex, finished, lesson?.id]);

  if (!lesson) return null;
  const where = locate(book, lesson.id);
  const savedExercises = completedExerciseIds(progress, lesson.id);
  const isSolved = id => solved.has(id) || savedExercises.includes(id);
  const exerciseSteps = steps.filter(isGraded);
  const openExercises = exerciseSteps.filter(step => !isSolved(step.id));
  const step = steps[stepIndex];
  const isExercise = step && isGraded(step);
  const isLast = stepIndex >= steps.length - 1;
  const nextLesson = book.lessons[lessonIndex + 1];
  const alreadyComplete = lessonIsComplete(progress, lesson.id);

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
  const finish = () => {
    setFinished(true);
    if (!openExercises.length) { playCompleteSound(); onFinishLesson?.(); }
  };

  const footer = (
    <nav className="step-nav" aria-label={t('Lesson navigation')}>
      <button className="btn btn-quiet" disabled={stepIndex === 0} onClick={() => goStep(stepIndex - 1)}><ArrowLeft size={16} className="flip-rtl" /> {t('Back')}</button>
      <span className="step-count">{t('Step')} {Math.min(stepIndex + 1, steps.length || 1)} / {steps.length || 1}</span>
      {isExercise && !isSolved(step.id)
        ? <button className="btn btn-quiet" onClick={() => (isLast ? finish() : goStep(stepIndex + 1))}>{t('Skip for now')}</button>
        : <button className="btn btn-primary" onClick={() => (isLast ? finish() : goStep(stepIndex + 1))}>{isLast ? t('Finish lesson') : t('Continue')} <ArrowRight size={16} className="flip-rtl" /></button>}
    </nav>
  );

  const lead = stepIndex === 0 && lesson.text ? <Prose text={lesson.text} className="lesson-lead" /> : null;

  let body;
  if (finished) {
    const total = completedLessonIds(progress).length + (alreadyComplete || openExercises.length ? 0 : 1);
    const courseDone = !openExercises.length && total >= book.lessons.length;
    body = openExercises.length ? (
      <section className="finish">
        <span className="finish-mark is-open" aria-hidden="true">♙</span>
        <h1>{t('Almost there')}</h1>
        <p>{openExercises.length === 1 ? t('One exercise in this lesson is still open.') : `${openExercises.length} ${t('exercises in this lesson are still open.')}`} {t('Solve them to complete the lesson.')}</p>
        <ul className="finish-open">
          {openExercises.map(item => (
            <li key={item.id}><button className="btn" onClick={() => { setFinished(false); goStep(steps.indexOf(item)); }}>{item.title || `${t('Step')} ${steps.indexOf(item) + 1}`} <ArrowRight size={15} className="flip-rtl" /></button></li>
          ))}
        </ul>
      </section>
    ) : (
      <section className="finish">
        <span className="finish-mark" aria-hidden="true">{courseDone ? '♔' : <Check size={34} strokeWidth={2.5} />}</span>
        <h1>{courseDone ? t('Course complete') : t('Lesson complete')}</h1>
        <p className="finish-sub">{courseDone ? `${t('You have finished every lesson in')} ${book.title}.` : lesson.title}</p>
        <dl className="finish-stats">
          <div><dt>{t('Steps')}</dt><dd>{steps.length}</dd></div>
          {exerciseSteps.length > 0 && <div><dt>{t('Exercises solved')}</dt><dd>{exerciseSteps.length}</dd></div>}
          {exerciseSteps.length > 0 && solved.size > 0 && <div><dt>{t('First try')}</dt><dd>{firstTry.size} / {solved.size}</dd></div>}
          {!preview && <div><dt>{t('Course progress')}</dt><dd>{Math.round(Math.min(total, book.lessons.length) / book.lessons.length * 100)}%</dd></div>}
        </dl>
        {!canSave && !preview && <p className="muted small">{t('Progress is not saved for this book.')}</p>}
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
      />
    );
  }

  return (
    <div className="reader">
      <header className="reader-bar">
        <button className="btn btn-quiet btn-sm" onClick={onExit}><ArrowLeft size={16} className="flip-rtl" /> <span className="reader-book">{book.title}</span></button>
        <div className="reader-where">
          <small>{where.chapter && !/^chapter \d+$/i.test(where.chapter.title.trim()) ? `${t('Chapter')} ${where.chapterNumber} · ${where.chapter.title}` : `${t('Chapter')} ${where.chapterNumber}`}</small>
          <b>{lesson.title}</b>
        </div>
        <span className="reader-tools">
        <button className="icon-btn" onClick={() => { setSoundEnabled(!sound); setSound(!sound); }} title={sound ? t('Sound on') : t('Sound off')} aria-label={sound ? t('Sound on') : t('Sound off')} aria-pressed={sound}>{sound ? <Volume2 size={17} /> : <VolumeX size={17} />}</button>
        <button className="btn btn-sm" onClick={() => setToc(true)}><List size={16} /> <span className="hide-sm">{t('Contents')}</span></button>
        </span>
      </header>
      {steps.length > 1 && !finished && (
        <div className="step-track" role="list" aria-label={t('Lesson steps')}>
          {steps.map((item, index) => {
            const exercise = isGraded(item);
            const done = exercise ? isSolved(item.id) : index < stepIndex;
            return (
              <button
                key={item.id}
                role="listitem"
                className={`seg ${index === stepIndex ? 'is-current' : ''} ${done ? 'is-done' : ''} ${exercise ? 'is-exercise' : ''}`}
                onClick={() => goStep(index)}
                title={`${t('Step')} ${index + 1}${item.title ? ` · ${item.title}` : ''}`}
                aria-label={`${t('Step')} ${index + 1}`}
              />
            );
          })}
        </div>
      )}
      <div className="reader-body">{body}</div>
      {toc && <ContentsDrawer book={book} currentId={lesson.id} progress={progress} onOpen={index => { setToc(false); onOpenLesson(index); }} onClose={() => setToc(false)} />}
    </div>
  );
}
