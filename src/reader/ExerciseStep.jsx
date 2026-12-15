import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, Lightbulb, RotateCcw, X } from 'lucide-react';
import { createExerciseState, hintLevels, moveHint, playExerciseMove, resetExercise, stepBackExercise, validateExercise } from '../chess/exercise.js';
import { legacyPositionToExercise } from '../courses/steps.js';
import { moveLabel, safeGame } from '../lib/chess.js';
import { t } from '../i18n.js';
import Board from '../ui/Board.jsx';
import { playCorrectSound } from '../ui/sound.js';
import Prose from '../ui/Prose.jsx';
import { SideDot } from '../ui/common.jsx';

function loadExercise(step) {
  const exercise = step.type === 'position' ? legacyPositionToExercise(step) : step.exercise;
  try {
    validateExercise(exercise);
    return { exercise, error: '' };
  } catch (error) {
    return { exercise: null, error: error.message };
  }
}

/** The move with this id anywhere in the exercise, for the arrows and circles drawn when it is played. */
function nodeById(exercise, id) {
  const open = [...exercise.root.children];
  while (open.length) {
    const node = open.pop();
    if (node.id === id) return node;
    open.push(...(node.children || []));
  }
  return null;
}
/** Puzzles answer at once: the learner's piece lands (the board takes 180 ms), then the reply. A lesson takes its time. */
const BRISK = 220;
const hasDrawings = node => Boolean(node?.arrows?.length || node?.circles?.length);
function squaresOf(fen, san) {
  try { const move = safeGame(fen)?.move(san); return move ? [move.from, move.to] : null; } catch { return null; }
}

/**
 * "Your move" step. The student plays on the board and gets the author's response for that exact move:
 * a listed wrong move shows its own message, any other wrong move the general message, a correct move
 * its explanation — then the opponent's scripted reply plays and the next decision begins.
 *
 * Road to Queen plays the same step faster: `quick` leaves out hints, notes and the board's buttons,
 * `locked` stops the board, `reveal` draws the right move after a miss, and `streak` raises the bell.
 * The Puzzles page adds `hints={false}` (the learner called it) and `lookBack`: once solved, each move
 * in the list can be opened on the board again, with its arrows. Both reply at once (BRISK).
 */
export default function ExerciseStep({ step, solvedBefore = false, onSolved, onMistake, onHint, renderLayout, quick = false, locked = false, reveal = false, streak = 0, hints = true, lookBack = false }) {
  const brisk = quick || lookBack;
  const { exercise, error } = useMemo(() => loadExercise(step), [step]);
  const [state, setState] = useState(() => (exercise ? createExerciseState(exercise) : null));
  const [orientation, setOrientation] = useState(exercise?.userColor === 'b' ? 'black' : 'white');
  const [attempt, setAttempt] = useState(null); // last wrong attempt { san, message, squares }
  const [hintLevel, setHintLevel] = useState(0); // how many hint levels the learner has opened at this decision
  const [pending, setPending] = useState(null); // learner's move shown before the scripted reply lands
  useEffect(() => {
    if (!pending) return undefined;
    const id = setTimeout(() => setPending(null), pending.wait || 550);
    return () => clearTimeout(id);
  }, [pending]);
  // A puzzle can open with the opponent's last move: the board before it first, then the move itself.
  const [leading, setLeading] = useState(Boolean(step.leadIn));
  const [looking, setLooking] = useState(null); // index of the move looked back at
  useEffect(() => {
    if (!leading) return undefined;
    const id = setTimeout(() => setLeading(false), brisk ? 400 : 700);
    return () => clearTimeout(id);
  }, [leading]);

  useEffect(() => {
    const flip = () => setOrientation(o => (o === 'white' ? 'black' : 'white'));
    window.addEventListener('chessarena:flip', flip);
    return () => window.removeEventListener('chessarena:flip', flip);
  }, []);
  useEffect(() => {
    setState(exercise ? createExerciseState(exercise) : null);
    setOrientation(exercise?.userColor === 'b' ? 'black' : 'white');
    setAttempt(null);
    setHintLevel(0);
    setPending(null);
    setLooking(null);
    setLeading(Boolean(step.leadIn));
  }, [exercise]); // eslint-disable-line react-hooks/exhaustive-deps
  // Each new decision starts without hints.
  useEffect(() => { setHintLevel(0); }, [state?.nodeId]);

  if (!exercise || !state) {
    return renderLayout({
      board: null,
      prompt: null,
      feedback: null,
      text: <div className="callout callout-bad"><X size={16} /><div><b>{t('This exercise cannot be shown.')}</b><p>{t(error)}</p></div></div>,
    });
  }

  const sideName = exercise.userColor === 'w' ? t('White') : t('Black');
  const visibleHistory = pending ? state.history.slice(0, pending.count) : state.history;
  const looked = looking === null ? null : state.history[looking];
  const last = looked || visibleHistory.at(-1);
  const lastSquares = last ? squaresOf(last.fenBefore, last.san) : step.leadIn && !leading ? squaresOf(step.leadIn.fen, step.leadIn.san) : null;

  const play = (from, to, promotion) => {
    const result = playExerciseMove(exercise, state, { from, to, promotion });
    if (!result.playedMove && !result.accepted) return false; // illegal move: snap back silently
    setState(result.state);
    if (result.accepted) {
      setAttempt(null);
      const added = result.state.history.slice(state.history.length);
      // a move with arrows of its own stays a little longer before the reply
      if (added.length > 1) setPending({ fen: added[0].fenAfter, count: state.history.length + 1, squares: [from, to], wait: brisk ? BRISK : hasDrawings(nodeById(exercise, added[0].nodeId)) ? 1700 : 550 });
      if (result.state.complete && !state.complete) { playCorrectSound({ delay: added.length > 1 ? (brisk ? 0.36 : 0.7) : 0.12, streak }); onSolved?.(step.id, result.state.totalMistakes === 0); }
      return true;
    }
    const siblings = state.nodeId === 'root' ? exercise.root.children : nodeById(exercise, state.nodeId)?.children || [];
    setAttempt({ san: result.playedMove, message: result.error, squares: [from, to], authored: result.authoredMistake, drawn: siblings.find(node => node.san === result.playedMove) });
    onMistake?.(step.id);
    return false;
  };

  const levels = hintLevels(exercise);
  const shown = levels.slice(0, hintLevel);
  const hint = shown.length && !state.complete && !pending ? moveHint(exercise, state) : null;
  const marks = {};
  if (attempt?.squares) { marks[attempt.squares[0]] = 'bad'; marks[attempt.squares[1]] = 'bad'; }
  if (hint && shown.includes('piece')) marks[hint.from] = 'hint';
  if (hint && shown.includes('square')) marks[hint.to] = 'hint';
  const answer = reveal && !state.complete ? moveHint(exercise, state) : null;
  const shownMove = answer || (hint && shown.includes('move') ? hint : null);
  // Drawings belong to a moment: the start, the move just played, a wrong move, or the solved position.
  const lastNode = last ? nodeById(exercise, last.nodeId) : null;
  const drawings = looked ? [lastNode]
    : pending && brisk ? [] // no arrows that flash by; they can be looked back at
    : attempt && !state.complete ? [attempt.drawn]
      : state.complete && !pending ? [lastNode, { arrows: step.solutionArrows, circles: step.solutionCircles }]
        : last ? [lastNode] : leading ? [] : [step];
  const arrows = [...drawings.flatMap(item => item?.arrows || []), ...(shownMove ? [[shownMove.from, shownMove.to, 'rgba(210, 166, 83, 0.85)']] : [])];
  const circles = drawings.flatMap(item => item?.circles || []);

  const board = (
    <>
      <Board
        fen={looked ? looked.fenAfter : leading ? step.leadIn.fen : pending ? pending.fen : state.fen}
        orientation={orientation}
        movable={state.complete || pending || locked || leading ? false : exercise.userColor}
        onMove={play}
        lastMove={attempt ? null : lastSquares}
        marks={marks}
        arrows={arrows}
        circles={circles}
        label={t('Exercise board')}
      />
      {!quick && <div className="board-bar">
        <button className="icon-btn" disabled={!state.history.length || state.complete} onClick={() => { setState(stepBackExercise(state, exercise)); setAttempt(null); }} title={t('Take back')} aria-label={t('Take back')}><ChevronLeft size={18} /></button>
        <button className="icon-btn" disabled={!state.history.length && !attempt} onClick={() => { setState(resetExercise(exercise)); setAttempt(null); setHintLevel(0); setLooking(null); }} title={t('Start again')} aria-label={t('Start again')}><RotateCcw size={16} /></button>
        <span className="board-bar-spacer" />
        <button className="btn btn-quiet btn-sm" onClick={() => setOrientation(o => (o === 'white' ? 'black' : 'white'))}>{t('Flip board')}</button>
      </div>}
    </>
  );

  const startFen = exercise.startingFen;
  const solvedCleanly = state.complete && state.totalMistakes === 0;
  const prompt = (
    <>
      <div className="step-kicker"><SideDot color={exercise.userColor} /> {t('Your move')} · {exercise.userColor === 'w' ? t('White to play') : t('Black to play')}</div>
      <h2 className="step-title" dir="auto">{step.title || t('Find the best move')}</h2>
      <Prose text={step.explanation || (step.type === 'position' ? '' : (exercise.userColor === 'w' ? t('Find the best move for White.') : t('Find the best move for Black.')))} />
    </>
  );
  const feedback = (
    <>
      {visibleHistory.length > 0 && (
        <ol className="move-log" aria-label={t('Moves played')}>
          {visibleHistory.map((entry, index) => {
            const label = moveLabel(startFen, index, entry.san);
            const mine = index % 2 === 0;
            return (
              <li key={entry.nodeId} className={mine ? 'is-mine' : 'is-reply'}>
                {lookBack && state.complete
                  ? <button type="button" className={`move-san is-button ${(looking ?? state.history.length - 1) === index ? 'is-on' : ''}`} dir="ltr" aria-label={t('Show the position after {move}', { move: label.text })} onClick={() => setLooking(index === state.history.length - 1 ? null : index)}>{label.text}</button>
                  : <span className="move-san" dir="ltr">{label.text}</span>}
                {entry.explanation ? <Prose text={entry.explanation} className="move-note" /> : mine ? <span className="move-note muted">{t('Correct.')}</span> : null}
              </li>
            );
          })}
        </ol>
      )}

      <div aria-live="polite" className="feedback-slot">
        {attempt && !state.complete && (
          <div className="callout callout-bad">
            <X size={18} />
            <div>
              <b dir="auto"><span dir="ltr">{attempt.san}</span> — {attempt.authored ? t('not this time') : t('not the move')}</b>
              <Prose text={t(attempt.message)} />
              {state.expectedMove
                ? <p className="callout-extra">{t('The move here is')} <strong dir="ltr">{state.expectedMove}</strong>. {t('Play it to continue.')}</p>
                : /try again\.$/i.test(attempt.message || '') ? null : <p className="callout-extra">{t('Try again.')}</p>}
            </div>
          </div>
        )}
        {!pending && !attempt && !state.complete && state.history.length > 0 && (
          <div className="callout callout-turn"><SideDot color={exercise.userColor} /><p>{t('Your move again.')}</p></div>
        )}
        {!pending && state.complete && (
          <div className="callout callout-good callout-solved">
            <Check size={20} />
            <div>
              <b>{solvedCleanly ? t('Solved on the first try') : t('Solved')}</b>
              {step.solution ? <Prose text={step.solution} /> : <p>{t('Continue when you are ready.')}</p>}
            </div>
          </div>
        )}
        {!state.complete && !state.history.length && !attempt && solvedBefore && (
          <p className="muted small"><Check size={14} /> {t('You solved this before. Play it again or continue.')}</p>
        )}
      </div>

      {hints && !state.complete && !pending && (
        <div className="hint-ladder">
          {shown.includes('text') && <div className="callout callout-hint"><Lightbulb size={16} /><Prose text={exercise.hint} /></div>}
          {hint && shown.includes('piece') && (
            <p className="hint-line"><Lightbulb size={15} /> {t(`Move your ${hint.piece}.`)}{shown.includes('square') && <> {t('Take it to')} <strong dir="ltr">{hint.to}</strong>.</>}{shown.includes('move') && <> {t('The move is')} <strong dir="ltr">{hint.san}</strong>.</>}</p>
          )}
          {hintLevel < levels.length && (
            <button className="btn btn-quiet btn-sm hint-btn" onClick={() => { setHintLevel(level => level + 1); onHint?.(step.id); }}>
              <Lightbulb size={15} /> {hintLevel === 0 ? t('Show a hint') : levels[hintLevel] === 'move' ? t('Show the move') : t('More help')}
            </button>
          )}
        </div>
      )}
    </>
  );

  return renderLayout({ board, text: <>{prompt}{feedback}</>, prompt, feedback: quick ? null : feedback, answer, attempt, solved: state.complete && !pending });
}
