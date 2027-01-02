import { moveItem, useDragReorder } from './dragReorder.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, Copy, Eye, FileText, Image as ImageIcon, ListChecks, Plus, Target, Trash2 } from 'lucide-react';
import { createEmptyQuiz } from '../courses/quiz.js';
import QuizEditor from './QuizEditor.jsx';
import { api, enc } from '../app/api.js';
import { legacyPositionToExercise, endPositionOfStep, pagesFromSteps, prepareStepsForSave, stepIssues, stepKind, stepsFromLesson, STEP_KINDS } from '../courses/steps.js';
import { flattenLessonPages } from '../courses/pages.js';
import { createEmptyExercise } from '../chess/exercise.js';
import { positionProblem, START_FEN, turnOf, uuid } from '../lib/chess.js';
import MiniBoard from '../ui/MiniBoard.jsx';
import LessonReader from '../reader/LessonReader.jsx';
import { AutoTextarea } from './fields.jsx';
import { useAutosave } from './useAutosave.js';
import ExplainEditor from './ExplainEditor.jsx';
import ExerciseEditor from './ExerciseEditor.jsx';
import MediaEditor from './MediaEditor.jsx';
import { t } from '../i18n.js';

const KIND_ICON = { explain: FileText, exercise: Target, quiz: ListChecks, media: ImageIcon };
const KIND_HELP = {
  explain: 'Text, with an optional position and moves the student plays through.',
  exercise: 'The student finds a move. You decide what to say for each answer.',
  quiz: 'A multiple-choice question, optionally with a board.',
  media: 'A diagram, photo, YouTube video or Lichess study.',
};

/** Normalize stored steps into the shapes the editors work with. */
function editableSteps(lesson) {
  return stepsFromLesson(lesson).map(step => {
    let next = { ...step, _pageId: step._pageId || uuid() };
    if (next.legacy) { next.id = uuid(); delete next.legacy; }
    if (next.type === 'position' && next.expectedMove) {
      const { fen, expectedMove, setupNotation, ...rest } = next;
      next = { ...rest, type: 'exercise', exercise: legacyPositionToExercise(step) };
    }
    if (next.type === 'draft-exercise') next.type = 'exercise';
    return next;
  });
}

function orientationOf(step) {
  if (!step) return 'w';
  return stepKind(step) === 'exercise' ? step.exercise?.userColor || 'w' : step.userColor || 'w';
}

function newStep(kind, previousFen, previousStep) {
  const base = { id: uuid(), _pageId: uuid(), title: '', explanation: '' };
  if (kind === 'exercise') {
    const fen = previousFen && !positionProblem(previousFen) ? previousFen : START_FEN;
    return { ...base, type: 'exercise', exercise: createEmptyExercise(fen, turnOf(fen)) };
  }
  if (kind === 'quiz') return { ...createEmptyQuiz(base.id), _pageId: base._pageId };
  if (kind === 'media') return { ...base, type: 'image', url: '' };
  return previousFen ? { ...base, type: 'position', fen: previousFen, userColor: orientationOf(previousStep) } : { ...base, type: 'text' };
}

function thumbFen(step) {
  if (stepKind(step) === 'exercise') return step.exercise?.startingFen;
  if (stepKind(step) === 'quiz') return step.fen;
  return step.fen;
}

export function AddStepChooser({ onPick, large = false }) {
  return (
    <div className={`kind-picker ${large ? 'kind-picker-lg' : ''}`}>
      {Object.entries(STEP_KINDS).map(([kind, info]) => {
        const Icon = KIND_ICON[kind];
        return (
          <button key={kind} className="kind-option" onClick={() => onPick(kind)}>
            <Icon size={large ? 24 : 18} />
            <span><b>{t(info.verb)}</b><small>{t(KIND_HELP[kind])}</small></span>
          </button>
        );
      })}
    </div>
  );
}

export default function LessonEditor({ book, chapter, lesson, onSaved, onSaveState }) {
  const [title, setTitle] = useState(lesson.title || '');
  const [text, setText] = useState(lesson.text || '');
  const [steps, setSteps] = useState(() => editableSteps(lesson));
  const [selected, setSelected] = useState(0);
  const [adding, setAdding] = useState(false);
  const [preview, setPreview] = useState(false);
  const stripRef = useRef(null);

  const draft = useMemo(() => {
    const pages = pagesFromSteps(prepareStepsForSave(steps));
    return { ...lesson, title: title.trim() || t('Untitled lesson'), text, pages, content: flattenLessonPages(pages), moves: '', note: '', fen: null };
  }, [lesson, title, text, steps]);

  const autosave = useAutosave(draft, async value => {
    await api(`/api/books/${enc(book.id)}/lessons/${enc(lesson.id)}`, {
      method: 'PATCH',
      body: { chapterId: chapter.id, title: value.title, text: value.text, pages: value.pages, fen: null, pgn: '', note: '' },
    });
    onSaved(value);
  });
  const { markDirty } = autosave;
  useEffect(() => { onSaveState?.(autosave.status, autosave.error, autosave.flush); }, [autosave.status, autosave.error]);

  const change = fn => { fn(); markDirty(); };
  const setStep = (index, next) => change(() => setSteps(list => list.map((s, i) => (i === index ? next : s))));
  const insertStep = kind => {
    const at = steps.length ? Math.min(selected + 1, steps.length) : 0;
    const previous = steps[at - 1];
    const step = newStep(kind, endPositionOfStep(previous), previous);
    change(() => setSteps(list => [...list.slice(0, at), step, ...list.slice(at)]));
    setSelected(at);
    setAdding(false);
  };
  const moveStep = (index, dir) => {
    const target = index + dir;
    if (target < 0 || target >= steps.length) return;
    change(() => setSteps(list => { const next = list.slice(); [next[index], next[target]] = [next[target], next[index]]; return next; }));
    setSelected(target);
  };
  const moveStepTo = (from, to) => {
    change(() => setSteps(list => moveItem(list, from, to)));
    setSelected(to);
  };
  const stepDrag = useDragReorder('steps', moveStepTo);
  const duplicateStep = index => {
    const copy = JSON.parse(JSON.stringify(steps[index]));
    copy.id = uuid();
    copy._pageId = uuid();
    change(() => setSteps(list => [...list.slice(0, index + 1), copy, ...list.slice(index + 1)]));
    setSelected(index + 1);
  };
  const deleteStep = index => {
    const step = steps[index];
    const empty = !step.explanation && !step.title && !step.url && !(step.moves || []).length && !(step.exercise?.root?.children || []).length;
    if (!empty && !window.confirm(t('Delete step {n}? This cannot be undone.', { n: index + 1 }))) return;
    change(() => setSteps(list => list.filter((_, i) => i !== index)));
    setSelected(Math.max(0, Math.min(index, steps.length - 2)));
  };

  useEffect(() => {
    stripRef.current?.querySelector('.frame.is-selected')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selected]);

  // on a phone the choices would open below the edge of the screen
  const addRef = useRef(null);
  useEffect(() => { if (adding) addRef.current?.scrollIntoView({ block: 'nearest' }); }, [adding]);

  const step = steps[selected];
  const kind = step ? stepKind(step) : null;
  const issues = step ? stepIssues(step) : [];
  const previousFen = selected > 0 ? endPositionOfStep(steps[selected - 1]) : null;
  const lessonIndex = book.lessons.findIndex(item => item.id === lesson.id);
  const previewBook = {
    ...book,
    lessons: book.lessons.map(item => (item.id === lesson.id ? draft : item)),
    chapterList: book.chapterList.map(ch => ({ ...ch, lessons: ch.lessons.map(item => (item.id === lesson.id ? draft : item)) })),
  };

  return (
    <div className="lesson-editor">
      <div className="lesson-head">
        <div className="lesson-head-text">
          <input className="title-input" value={title} onChange={e => change(() => setTitle(e.target.value))} placeholder={t('Lesson title')} aria-label={t('Lesson title')} maxLength={180} />
          <AutoTextarea value={text} onChange={value => change(() => setText(value))} placeholder={t('Introduction (optional) — a sentence or two shown before the first step.')} rows={1} />
        </div>
        <div className="lesson-head-tools">
          <button className="btn" onClick={async () => { await autosave.flush(); setPreview(true); }} disabled={!steps.length}><Eye size={16} /> {t('Preview as student')}</button>
          {lesson.isPreview && <span className="tag tag-free" title={t('The first 3 lessons of every book are open to everyone, before enrolling or paying.')}>{t('Free trial lesson')}</span>}
        </div>
      </div>

      {steps.length > 0 && (
        <div className="filmstrip" ref={stripRef} role="tablist" aria-label={t('Lesson steps')}>
          {steps.map((item, index) => {
            const k = stepKind(item);
            const drag = stepDrag(index);
            const Icon = KIND_ICON[k];
            const fen = thumbFen(item);
            const problems = stepIssues(item);
            return (
              <button key={item.id} {...drag} role="tab" aria-selected={index === selected} className={`frame frame-${k} ${index === selected ? 'is-selected' : ''}`} onClick={() => { setSelected(index); setAdding(false); }} title={problems.length ? problems.map(text => t(text)).join(' ') : item.title || t(STEP_KINDS[k].label)}>
                <span className="frame-thumb">{fen ? <MiniBoard fen={fen} flipped={k === 'exercise' ? item.exercise?.userColor === 'b' : item.userColor === 'b'} /> : <Icon size={22} />}</span>
                <span className="frame-meta">
                  <span className="frame-num">{index + 1}</span>
                  <span className="frame-kind">{t(STEP_KINDS[k].label)}</span>
                  {problems.length > 0 && <AlertCircle size={13} className="frame-issue" aria-label={t('Needs attention')} />}
                </span>
              </button>
            );
          })}
          <button className={`frame frame-add ${adding ? 'is-selected' : ''}`} onClick={() => setAdding(a => !a)} aria-expanded={adding}>
            <span className="frame-thumb"><Plus size={22} /></span>
            <span className="frame-meta"><span className="frame-kind">{t('Add step')}</span></span>
          </button>
        </div>
      )}

      {adding && steps.length > 0 && (
        <div className="add-panel" ref={addRef}>
          <p>{t('Add a step after step {n}:', { n: selected + 1 })}</p>
          <AddStepChooser onPick={insertStep} />
        </div>
      )}

      {!steps.length ? (
        <div className="lesson-empty">
          <h3>{t('This lesson is empty. How should it begin?')}</h3>
          <p className="muted">{t('A lesson is a sequence of steps. Students go through them one at a time, like turning pages.')}</p>
          <AddStepChooser onPick={insertStep} large />
        </div>
      ) : step && (
        <section className="step-editor" aria-label={t('Step {n}', { n: selected + 1 })}>
          <header className="step-editor-head">
            <div className="step-editor-title">
              <span className={`kind-tag kind-${kind}`}>{React.createElement(KIND_ICON[kind], { size: 14 })} {t(STEP_KINDS[kind].label)}</span>
              <b>{t('Step {n} of {n2}', { n: selected + 1, n2: steps.length })}</b>
            </div>
            <div className="step-editor-actions">
              <button className="icon-btn" onClick={() => moveStep(selected, -1)} disabled={selected === 0} title={t('Move earlier')} aria-label={t('Move step earlier')}><ArrowLeft size={16} className="flip-rtl" /></button>
              <button className="icon-btn" onClick={() => moveStep(selected, 1)} disabled={selected === steps.length - 1} title={t('Move later')} aria-label={t('Move step later')}><ArrowRight size={16} className="flip-rtl" /></button>
              <button className="icon-btn" onClick={() => duplicateStep(selected)} title={t('Duplicate')} aria-label={t('Duplicate step')}><Copy size={15} /></button>
              <button className="icon-btn danger-text" onClick={() => deleteStep(selected)} title={t('Delete step')} aria-label={t('Delete step')}><Trash2 size={15} /></button>
            </div>
          </header>
          {issues.length > 0 && (
            <ul className="issues" role="status">
              {issues.map(issue => <li key={issue}><AlertCircle size={14} /> {t(issue)}</li>)}
            </ul>
          )}
          {kind === 'explain' && <ExplainEditor key={step.id} step={step} previousFen={previousFen} onChange={next => setStep(selected, next)} />}
          {kind === 'exercise' && <ExerciseEditor key={step.id} step={step} onChange={next => setStep(selected, next)} />}
          {kind === 'quiz' && <QuizEditor key={step.id} step={step} previousFen={previousFen} onChange={next => setStep(selected, next)} />}
          {kind === 'media' && <MediaEditor key={step.id} step={step} onChange={next => setStep(selected, next)} />}
          <footer className="step-editor-foot">
            {selected > 0 ? <button className="btn btn-quiet" onClick={() => setSelected(selected - 1)}><ArrowLeft size={15} className="flip-rtl" /> {t('Step {selected}', { selected })}</button> : <span />}
            {selected < steps.length - 1
              ? <button className="btn btn-quiet" onClick={() => setSelected(selected + 1)}>{t('Step {n}', { n: selected + 2 })} <ArrowRight size={15} className="flip-rtl" /></button>
              : <button className="btn" onClick={() => { setAdding(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><Plus size={15} /> {t('Add the next step')}</button>}
          </footer>
        </section>
      )}

      {preview && (
        <div className="preview-layer" role="dialog" aria-modal="true" aria-label={t('Student preview')}>
          <div className="preview-strip">
            <span><Eye size={15} /> {t('Student preview — nothing is saved while you try it.')}</span>
            <button className="btn btn-sm" onClick={() => setPreview(false)}>{t('Back to editing')}</button>
          </div>
          <LessonReader
            book={previewBook}
            lessonIndex={lessonIndex}
            initialStep={selected}
            progress={{}}
            canSave={false}
            preview
            onExit={() => setPreview(false)}
            onOpenLesson={() => setPreview(false)}
            onStepChange={index => setSelected(index)}
          />
        </div>
      )}
    </div>
  );
}
