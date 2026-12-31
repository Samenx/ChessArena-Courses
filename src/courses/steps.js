/*
 * A lesson is presented — to authors and students alike — as an ordered list of steps.
 * Storage stays the versioned `lesson_pages` model: each step is saved as one page holding one block,
 * so older multi-block pages and legacy JSONB content keep working.
 */
import { summarizeExercise, validateExercise } from '../chess/exercise.js';
import { fenAfter, isUuid, lineFromMoves, parseMoveText, positionProblem, START_FEN, turnOf, uuid } from '../lib/chess.js';
import { readerPagesForLesson } from './pages.js';
import { quizIssues } from './quiz.js';
import { youtubeId } from './youtube.js';

export const STEP_KINDS = {
  explain: { label: 'Explanation', verb: 'Explain an idea' },
  exercise: { label: 'Your move', verb: 'Ask for a move' },
  quiz: { label: 'Quiz', verb: 'Ask a question' },
  media: { label: 'Image or video', verb: 'Show an image or video' },
};

export function stepKind(block) {
  if (!block) return 'explain';
  if (block.type === 'exercise' || block.type === 'draft-exercise' || (block.type === 'position' && block.expectedMove)) return 'exercise';
  if (block.type === 'quiz') return 'quiz';
  if (['image', 'video', 'lichess', 'youtube'].includes(block.type)) return 'media';
  return 'explain';
}

/** Legacy "position + expected move" blocks become a one-move exercise. */
export function legacyPositionToExercise(block) {
  const userColor = turnOf(block.fen);
  return {
    version: 1,
    startingFen: block.fen,
    userColor,
    incorrectFeedback: 'Not quite. Look at the position again.',
    revealCorrectMove: false,
    revealAfter: 0,
    hint: '',
    root: { id: 'root', children: [{ id: `${block.id || 'legacy'}-answer`, san: block.expectedMove, automatic: false, accepted: true, explanation: block.explanation || '', feedback: '', children: [] }] },
  };
}

/** Steps for a lesson. Lessons stored only as a PGN line become one playable line step. */
export function stepsFromLesson(lesson) {
  const pages = readerPagesForLesson(lesson);
  const steps = [];
  for (const page of pages) {
    const blocks = Array.isArray(page.blocks) ? page.blocks : [];
    blocks.forEach((block, index) => {
      if (!block || typeof block !== 'object') return;
      steps.push({ ...block, id: block.id || uuid(), _pageId: index === 0 && isUuid(page.id) ? page.id : undefined });
    });
  }
  if (!steps.length && lesson?.moves) {
    try {
      const start = lesson.fen || START_FEN;
      const parsed = parseMoveText(lesson.moves, start);
      steps.push({
        id: `legacy-${lesson.id || 'line'}`,
        type: 'line',
        title: lesson.title || '',
        fen: parsed.startFen,
        moves: lineFromMoves(parsed.startFen, parsed.moves.map(m => m.san)),
        explanation: lesson.note || '',
        userColor: 'w',
        legacy: true,
      });
    } catch { /* unreadable legacy line: the lesson has no steps */ }
  }
  return steps;
}

/** Strip editor-only fields and wrap each step in its own page. */
export function pagesFromSteps(steps) {
  return steps.map((step, position) => {
    const { _pageId, legacy, ...block } = step;
    return {
      id: isUuid(_pageId) ? _pageId : uuid(),
      title: (block.title || '').slice(0, 180),
      position,
      schemaVersion: 1,
      blocks: [block],
    };
  });
}

/** Problems that keep a step from working for students. Empty list = ready. */
export function stepIssues(step) {
  const issues = [];
  const kind = stepKind(step);
  if (kind === 'quiz') {
    const problem = step.fen ? positionProblem(step.fen) : '';
    return [...(problem ? [problem] : []), ...quizIssues(step)];
  }
  if (kind === 'media') {
    if (!step.url) issues.push(step.type === 'lichess' ? 'Paste a Lichess study link.' : step.type === 'youtube' ? 'Paste a YouTube video link.' : `Upload the ${step.type === 'video' ? 'video' : 'image'}.`);
    else if (step.type === 'youtube' && !youtubeId(step.url)) issues.push('This is not a YouTube video link.');
    return issues;
  }
  if (kind === 'exercise') {
    if (step.type === 'position') return issues; // legacy single-answer position
    const summary = summarizeExercise(step.exercise);
    const problem = step.exercise?.startingFen ? positionProblem(step.exercise.startingFen) : 'Set up the exercise position.';
    if (problem) issues.push(problem);
    for (const issue of summary.issues) if (!issues.includes(issue) && !(problem && /FEN|position/i.test(issue))) issues.push(issue);
    return issues;
  }
  const hasBoard = Boolean(step.fen);
  if (hasBoard) {
    const problem = positionProblem(step.fen);
    if (problem) issues.push(problem);
  }
  if (!String(step.explanation || '').trim() && !(step.moves || []).some(m => m.explanation) && !(step.media || []).some(item => item?.url)) {
    issues.push(hasBoard ? 'Add a few words to go with the board.' : 'Write the text for this step.');
  }
  return issues;
}

export function lessonStatus(lesson) {
  const steps = stepsFromLesson(lesson);
  const withIssues = steps.filter(step => stepIssues(step).length);
  const exercises = steps.filter(isGraded).length;
  const state = !steps.length ? 'empty' : withIssues.length ? 'incomplete' : 'ready';
  return { state, steps: steps.length, exercises, problems: withIssues.length };
}

/** Publishing checklist: what a book still needs before students should see it. */
export function bookReadiness(book) {
  const lessons = (book?.chapterList || []).flatMap(chapter => (chapter.lessons || []).map(lesson => ({ ...lesson, chapterTitle: chapter.title })));
  const statuses = lessons.map(lesson => ({ lesson, status: lessonStatus(lesson) }));
  const needsWork = statuses.filter(item => item.status.state !== 'ready');
  const untitled = lessons.filter(lesson => !String(lesson.title || '').trim() || /^(untitled lesson|درس بلا عنوان)$/i.test(lesson.title.trim()));
  const items = [
    { key: 'title', label: 'Give the book a title', done: Boolean(book?.title?.trim()) },
    { key: 'description', label: 'Describe what students will learn', done: String(book?.description || '').trim().length >= 20 },
    { key: 'lessons', label: 'Write at least one lesson', done: lessons.length > 0 && statuses.some(item => item.status.state === 'ready') },
    { key: 'names', label: untitled.length ? `Name ${untitled.length} untitled lesson${untitled.length === 1 ? '' : 's'}` : 'Every lesson has a title', done: !untitled.length },
    { key: 'complete', label: needsWork.length ? `Finish ${needsWork.length} lesson${needsWork.length === 1 ? '' : 's'} that ${needsWork.length === 1 ? 'is' : 'are'} empty or incomplete` : 'Every lesson has working content', done: lessons.length > 0 && !needsWork.length },
  ];
  return {
    items,
    needsWork: needsWork.map(item => ({ id: item.lesson.id, title: item.lesson.title, chapterTitle: item.lesson.chapterTitle, state: item.status.state })),
    ready: items.every(item => item.done),
    lessonCount: lessons.length,
    stepCount: statuses.reduce((n, item) => n + item.status.steps, 0),
    exerciseCount: statuses.reduce((n, item) => n + item.status.exercises, 0),
  };
}

/** Exercise ids a student must solve before the lesson counts as finished. */
/** Steps the student has to solve: move exercises and quizzes. */
export function isGraded(step) {
  const kind = stepKind(step);
  return kind === 'exercise' || kind === 'quiz';
}

export function lessonExerciseIds(lesson) {
  return stepsFromLesson(lesson).filter(isGraded).map(step => step.id);
}

/**
 * Exercises that are still being built (no legal position yet, etc.) are stored as `draft-exercise`
 * so autosave never fails and students never receive a broken exercise.
 */
export function prepareStepsForSave(steps) {
  return steps.map(step => {
    if (step.type !== 'exercise' && step.type !== 'draft-exercise') return step;
    try {
      validateExercise(step.exercise);
      return { ...step, type: 'exercise' };
    } catch {
      return { ...step, type: 'draft-exercise' };
    }
  });
}

/** The position a step leaves the board in — new steps continue from here. */
export function endPositionOfStep(step) {
  if (!step) return null;
  if (stepKind(step) === 'quiz') return step.fen || null;
  if (stepKind(step) === 'exercise') {
    const exercise = step.exercise;
    if (!exercise?.startingFen) return step.fen || null;
    let node = exercise.root;
    const sans = [];
    while (node?.children?.length) {
      const next = node.children.find(child => child.accepted !== false);
      if (!next) break;
      sans.push({ san: next.san });
      node = next;
    }
    return fenAfter(exercise.startingFen, sans, sans.length);
  }
  if (step.fen) return fenAfter(step.fen, step.moves || [], (step.moves || []).length);
  return null;
}

/** Map a reader step to the stored page that holds it (progress is saved per page). */
export function stepToPage(lesson, stepIndex) {
  const pages = readerPagesForLesson(lesson);
  let seen = 0;
  for (let i = 0; i < pages.length; i++) {
    const count = Array.isArray(pages[i].blocks) ? pages[i].blocks.length : 0;
    if (stepIndex < seen + count) return { pageIndex: i, pageId: isUuid(pages[i].id) ? pages[i].id : null };
    seen += count;
  }
  const last = Math.max(0, pages.length - 1);
  return { pageIndex: last, pageId: isUuid(pages[last]?.id) ? pages[last].id : null };
}

/** First step of a saved page (by id when available, otherwise by index). */
export function pageToStep(lesson, pageIndex = 0, pageId = null) {
  const pages = readerPagesForLesson(lesson);
  let target = pageId ? pages.findIndex(page => page.id === pageId) : -1;
  if (target < 0) target = Math.max(0, Math.min(pageIndex || 0, pages.length - 1));
  let steps = 0;
  for (let i = 0; i < target; i++) steps += Array.isArray(pages[i].blocks) ? pages[i].blocks.length : 0;
  return steps;
}
