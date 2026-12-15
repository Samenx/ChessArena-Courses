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

/**
 * "Your move" step. The student plays on the board and gets the author's response for that exact move:
 * a listed wrong move shows its own message, any other wrong move the general message, a correct move
 * its explanation — then the opponent's scripted reply plays and the next decision begins.
 *
 * Road to Queen plays the same step faster: `quick` leaves out hints, notes and the board's buttons,
 * `locked` stops the board, `reveal` draws the right move after a miss, and `streak` raises the bell.
 */
export default function ExerciseStep({ step, solvedBefore = false, onSolved, onMistake, onHint, renderLayout, quick = false, locked = false, reveal = false, streak = 0 }) {
  const { exercise, error } = useMemo(() => loadExercise(step), [step]);
  const [state, setState] = useState(() => (exercise ? createExerciseState(exercise) : null));
  const [orientation, setOrientation] = useState(exercise?.userColor === 'b' ? 'black' : 'white');
  const [attempt, setAttempt] = useState(null); // last wrong attempt { san, message, squares }
  const [hintLevel, setHintLevel] = useState(0); // how many hint levels the learner has opened at this decision
  const [pending, setPending] = useState(null); // learner's move shown before the scripted reply lands
  useEffect(() => {
    if (!pending) return undefined;
    const id = setTimeout(() => setPending(null), 550);
    return () => clearTimeout(id);
  }, [pending]);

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
  }, [exercise]);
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
  const last = visibleHistory.at(-1);
  const lastSquares = (() => {
    if (!last) return null;
    const game = safeGame(last.fenBefore);
    try { const move = game?.move(last.san); return move ? [move.from, move.to] : null; } catch { return null; }
  })();

  const play = (from, to, promotion) => {
    const result = playExerciseMove(exercise, state, { from, to, promotion });
    if (!result.playedMove && !result.accepted) return false; // illegal move: snap back silently
    setState(result.state);
    if (result.accepted) {
      setAttempt(null);
      const added = result.state.history.slice(state.history.length);
      if (added.length > 1) setPending({ fen: added[0].fenAfter, count: state.history.length + 1, squares: [from, to] });
      if (result.state.complete && !state.complete) { playCorrectSound({ delay: added.length > 1 ? 0.7 : 0.12, streak }); onSolved?.(step.id, result.state.totalMistakes === 0); }
      return true;
    }
    setAttempt({ san: result.playedMove, message: result.error, squares: [from, to], authored: result.authoredMistake });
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
  const arrows = shownMove ? [[shownMove.from, shownMove.to, 'rgba(210, 166, 83, 0.85)']] : [];

  const board = (
    <>
      <Board
        fen={pending ? pending.fen : state.fen}
        orientation={orientation}
        movable={state.complete || pending || locked ? false : exercise.userColor}
        onMove={play}
        lastMove={attempt ? null : lastSquares}
        marks={marks}
        arrows={arrows}
        label={t('Exercise board')}
      />
      {!quick && <div className="board-bar">
        <button className="icon-btn" disabled={!state.history.length || state.complete} onClick={() => { setState(stepBackExercise(state, exercise)); setAttempt(null); }} title={t('Take back')} aria-label={t('Take back')}><ChevronLeft size={18} /></button>
        <button className="icon-btn" disabled={!state.history.length && !attempt} onClick={() => { setState(resetExercise(exercise)); setAttempt(null); setHintLevel(0); }} title={t('Start again')} aria-label={t('Start again')}><RotateCcw size={16} /></button>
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
                <span className="move-san" dir="ltr">{label.text}</span>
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
                : <p className="callout-extra">{t('Try again.')}</p>}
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

      {!state.complete && !pending && (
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
