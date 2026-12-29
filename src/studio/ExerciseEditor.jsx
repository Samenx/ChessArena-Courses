import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, RefreshCw, Trash2, X } from 'lucide-react';
import { createEmptyExercise, revealThreshold } from '../chess/exercise.js';
import { legacyPositionToExercise } from '../courses/steps.js';
import { isFinished, isTrainingPosition, makeGame, moveLabel, positionProblem, safeGame, turnOf, uuid } from '../lib/chess.js';
import Board from '../ui/Board.jsx';
import { SideDot } from '../ui/common.jsx';
import PositionSetup from './PositionSetup.jsx';
import { AutoTextarea, BoardTabs } from './fields.jsx';
import { t } from '../i18n.js';

const sideName = color => t(color === 'w' ? 'White' : 'Black');

function updateNode(node, id, fn) {
  if (node.id === id) return fn(node);
  return { ...node, children: (node.children || []).map(child => updateNode(child, id, fn)) };
}
function removeNode(node, id) {
  return { ...node, children: (node.children || []).filter(child => child.id !== id).map(child => removeNode(child, id)) };
}
function findNode(node, id) {
  if (node.id === id) return node;
  for (const child of node.children || []) { const hit = findNode(child, id); if (hit) return hit; }
  return null;
}
/** Follow a correct move through its scripted reply and the first correct answer after it. */
function extendFrom(node) {
  const ids = [node.id];
  let current = node;
  while (current && current.accepted !== false) {
    const reply = current.children?.[0];
    if (!reply?.automatic) break;
    ids.push(reply.id);
    const next = reply.children?.find(child => child.accepted !== false);
    if (!next) break;
    ids.push(next.id);
    current = next;
  }
  return ids;
}
function squaresOf(fen, san) {
  try { const move = makeGame(fen).move(san); return move ? [move.from, move.to] : null; } catch { return null; }
}

export function exerciseFromStep(step, fallbackFen) {
  if (step.type === 'position') return legacyPositionToExercise(step);
  if (step.exercise) return { revealAfter: 0, hint: '', ...step.exercise };
  const fen = fallbackFen || undefined;
  return createEmptyExercise(fen || undefined, fen ? turnOf(fen) : 'w');
}

/**
 * "Your move" step builder. The author sets the position, then plays moves on the board:
 * correct answers (each with its own message), wrong answers (each with its own message),
 * the opponent's replies, and further decisions — all shown as a readable script.
 */
export default function ExerciseEditor({ step, onChange }) {
  const exercise = step.exercise;
  const root = exercise.root;
  const hasMoves = root.children.length > 0;
  const [tab, setTab] = useState(hasMoves ? 'moves' : 'position');
  const [path, setPath] = useState(() => (root.children.find(c => c.accepted !== false) ? extendFrom(root.children.find(c => c.accepted !== false)) : []));
  const [cursor, setCursor] = useState(-1);
  const [mode, setMode] = useState('correct');
  const [focusId, setFocusId] = useState(null);
  const [flipped, setFlipped] = useState(false);
  const scriptRef = useRef(null);

  // Resolve the visible line; drop ids that no longer exist.
  const pathNodes = useMemo(() => {
    const nodes = [];
    let parent = root;
    for (const id of path) {
      const node = parent.children?.find(child => child.id === id);
      if (!node) break;
      nodes.push(node);
      parent = node;
    }
    return nodes;
  }, [path, root]);
  const at = Math.min(cursor, pathNodes.length - 1);
  useEffect(() => {
    if (path.length !== pathNodes.length) setPath(pathNodes.map(n => n.id));
  }, [pathNodes.length]);
  useEffect(() => {
    if (!focusId) return;
    const el = scriptRef.current?.querySelector(`[data-node="${focusId}"] textarea`);
    el?.focus();
    setFocusId(null);
  }, [focusId]);

  const fenAt = index => {
    const game = safeGame(exercise.startingFen);
    if (!game) return exercise.startingFen;
    for (const node of pathNodes.slice(0, index + 1)) { try { game.move(node.san); } catch { break; } }
    return game.fen();
  };
  const cursorNode = at < 0 ? root : pathNodes[at];
  const fen = fenAt(at);
  const game = safeGame(fen);
  const studentTurn = turnOf(fen) === exercise.userColor;
  const gameOver = game ? isFinished(game) : false;

  const setExercise = patch => onChange({ ...step, exercise: { ...exercise, ...patch } });
  const setRoot = nextRoot => setExercise({ root: nextRoot });
  const setNode = (id, patch) => setRoot(updateNode(root, id, node => ({ ...node, ...patch })));

  const goTo = index => { setCursor(index); };
  const selectCandidate = (decisionIndex, node) => {
    if (node.accepted === false) { setCursor(decisionIndex); setFocusId(node.id); return; }
    const ids = [...pathNodes.slice(0, decisionIndex + 1).map(n => n.id), ...extendFrom(node)];
    setPath(ids);
    setCursor(decisionIndex + 1);
  };

  const onBoardMove = (from, to, promotion) => {
    if (!game) return false;
    let played;
    try { played = makeGame(fen).move({ from, to, promotion }); } catch { return false; }
    if (!played) return false;
    const base = pathNodes.slice(0, at + 1).map(n => n.id);

    if (studentTurn) {
      const existing = cursorNode.children?.find(child => child.san === played.san);
      if (existing) { selectCandidate(at, existing); return existing.accepted !== false; }
      const correct = mode === 'correct';
      const node = { id: uuid(), san: played.san, automatic: false, accepted: correct, explanation: '', feedback: '', children: [] };
      setRoot(updateNode(root, cursorNode.id, parent => ({ ...parent, children: [...(parent.children || []), node] })));
      if (correct) { setPath([...base, node.id]); setCursor(at + 1); }
      setFocusId(node.id);
      return correct;
    }
    // Opponent's turn: the scripted reply after a correct move.
    const existing = cursorNode.children?.[0];
    if (existing?.san === played.san) { setPath([...base, ...extendFrom(existing).slice(0)]); setCursor(at + 1); return true; }
    if (existing && !window.confirm(t('Replace the reply {san} and everything after it with {san2}?', { san: existing.san, san2: played.san }))) return false;
    const reply = { id: uuid(), san: played.san, automatic: true, accepted: true, explanation: '', feedback: '', children: [] };
    setRoot(updateNode(root, cursorNode.id, parent => ({ ...parent, children: [reply] })));
    setPath([...base, reply.id]);
    setCursor(at + 1);
    setMode('correct');
    return true;
  };

  const deleteNode = node => {
    const hasMore = node.children?.length;
    if (hasMore && !window.confirm(t('Delete {san} and the moves after it?', { san: node.san }))) return;
    const index = pathNodes.findIndex(n => n.id === node.id);
    setRoot(removeNode(root, node.id));
    if (index >= 0) { setPath(pathNodes.slice(0, index).map(n => n.id)); setCursor(Math.min(cursor, index - 1)); }
  };
  const toggleCorrect = node => {
    if (node.accepted !== false && node.children?.length && !window.confirm(t('Mark {san} as wrong? The moves after it will be removed.', { san: node.san }))) return;
    setRoot(updateNode(root, node.id, n => (n.accepted === false
      ? { ...n, accepted: true, explanation: n.explanation || n.feedback || '', feedback: '' }
      : { ...n, accepted: false, feedback: n.feedback || n.explanation || '', explanation: '', children: [] })));
  };

  const changePosition = fen => setExercise({ startingFen: fen, userColor: turnOf(fen) });
  const positionError = positionProblem(exercise.startingFen);
  const orientation = (exercise.userColor === 'b') !== flipped ? 'black' : 'white';

  // ---- Board instruction (always says what playing a move will do) ----
  const correctHere = studentTurn ? (cursorNode.children || []).filter(c => c.accepted !== false) : [];
  let instruction;
  if (gameOver) instruction = game.isCheckmate() ? t('Checkmate — the exercise ends here.') : isTrainingPosition(fen) ? t('The side to move has no legal moves here — the exercise ends.') : t('The game is over in this position.');
  else if (studentTurn) {
    instruction = mode === 'wrong'
      ? t('Play a wrong move {userColor} might try. You will write what to tell the student.', { userColor: sideName(exercise.userColor) })
      : correctHere.length ? t('Play another correct move for {userColor} — or switch to “Wrong move”.', { userColor: sideName(exercise.userColor) }) : t('Play the correct move for {userColor}.', { userColor: sideName(exercise.userColor) });
  } else instruction = t('Play {side}\'s reply to continue the exercise — or stop here to end it after {san}.', { side: sideName(turnOf(fen)), san: cursorNode.san });

  const arrows = studentTurn && !gameOver
    ? (cursorNode.children || []).map(child => { const sq = squaresOf(fen, child.san); return sq ? [sq[0], sq[1], child.accepted === false ? 'rgba(190,50,40,.75)' : 'rgba(40,130,40,.8)'] : null; }).filter(Boolean)
    : [];
  const lastSquares = at >= 0 ? squaresOf(fenAt(at - 1), pathNodes[at].san) : null;

  // ---- Script (the readable tree along the selected line) ----
  const script = [];
  let decision = root;
  let decisionIndex = -1;
  let guard = 0;
  while (decision && guard++ < 200) {
    const dFen = fenAt(decisionIndex);
    const label = moveLabel(exercise.startingFen, decisionIndex + 1, '');
    const isCursor = at === decisionIndex;
    const isFirst = decisionIndex === -1;
    const candidates = decision.children || [];
    const chosen = pathNodes[decisionIndex + 1];
    script.push(
      <section key={`d-${decision.id}`} className={`decision ${isCursor ? 'is-cursor' : ''}`}>
        <header>
          <button className="decision-title" onClick={() => goTo(decisionIndex)}>
            <SideDot color={exercise.userColor} /> {isFirst ? t('The answer · {userColor} to play', { userColor: sideName(exercise.userColor) }) : t('Move {number} · {userColor} to play', { number: label.number, userColor: sideName(exercise.userColor) })}
          </button>
          <div className="decision-add">
            <button className={`chip chip-good ${isCursor && mode === 'correct' ? 'is-on' : ''}`} onClick={() => { goTo(decisionIndex); setMode('correct'); }}><Check size={13} /> {t('Correct move')}</button>
            <button className={`chip chip-bad ${isCursor && mode === 'wrong' ? 'is-on' : ''}`} onClick={() => { goTo(decisionIndex); setMode('wrong'); }}><X size={13} /> {t('Wrong move')}</button>
          </div>
        </header>
        {!candidates.length && <p className="decision-empty">{isCursor ? t('Play the correct move on the board.') : t('No answers yet — select this position and play a move.')}</p>}
        {candidates.map(node => {
          const correct = node.accepted !== false;
          const onPath = chosen?.id === node.id;
          return (
            <div key={node.id} data-node={node.id} className={`answer ${correct ? 'is-correct' : 'is-wrong'} ${onPath ? 'is-on-path' : ''}`}>
              <div className="answer-head">
                <button className="answer-verdict" onClick={() => toggleCorrect(node)} title={correct ? t('Marked correct — click to mark wrong') : t('Marked wrong — click to mark correct')}>
                  {correct ? <Check size={14} strokeWidth={3} /> : <X size={14} strokeWidth={3} />}
                </button>
                <button className="answer-move" dir="ltr" onClick={() => selectCandidate(decisionIndex, node)}>{node.san}</button>
                <span className="answer-kind">{correct ? t('Correct') : t('Wrong')}{correct && candidates.filter(c => c.accepted !== false).length > 1 ? ` ${t('· also accepted')}` : ''}</span>
                <button className="icon-btn icon-btn-sm" onClick={() => deleteNode(node)} aria-label={t('Delete {san}', { san: node.san })}><Trash2 size={14} /></button>
              </div>
              <AutoTextarea
                value={correct ? node.explanation || '' : node.feedback || ''}
                onChange={value => setNode(node.id, correct ? { explanation: value } : { feedback: value })}
                placeholder={correct ? t('Message when the student plays this — e.g. “Excellent! You found the defensive resource. Now let’s see why it works.”') : t('Message for this mistake — e.g. “This weakens your kingside. Look for a way to protect your king first.”')}
                rows={2}
              />
            </div>
          );
        })}
        {isFirst && (
          <div className="answer is-other">
            <div className="answer-head"><span className="answer-verdict is-neutral">?</span><span className="answer-move">{t('Any other move')}</span><span className="answer-kind">{t('used at every position')}</span></div>
            <AutoTextarea value={exercise.incorrectFeedback || ''} onChange={value => setExercise({ incorrectFeedback: value })} placeholder={t('e.g. That is not the move we are looking for. Try again.')} rows={1} />
          </div>
        )}
      </section>,
    );
    if (!chosen || chosen.accepted === false) break;
    const reply = chosen.children?.[0];
    const chosenIndex = decisionIndex + 1;
    if (!reply) {
      const over = isFinished(safeGame(fenAt(chosenIndex)));
      script.push(
        <div key={`end-${chosen.id}`} className={`line-end ${at === chosenIndex ? 'is-cursor' : ''}`}>
          {over ? <p>{t('The game ends after')} <b dir="ltr">{chosen.san}</b>{t('. Solving this completes the exercise.')}</p> : (
            <>
              <p>{t('The exercise ends after')} <b dir="ltr">{chosen.san}</b>.</p>
              {at === chosenIndex
                ? <p className="muted small">{t('To keep going, play {side}\'s reply on the board.', { side: sideName(turnOf(fenAt(chosenIndex))) })}</p>
                : <button className="btn btn-sm" onClick={() => goTo(chosenIndex)}>{t('Continue the line')} <ArrowRight size={14} className="flip-rtl" /></button>}
            </>
          )}
        </div>,
      );
      break;
    }
    const replyColor = turnOf(fenAt(chosenIndex));
    script.push(
      <div key={`r-${reply.id}`} data-node={reply.id} className="reply">
        <div className="answer-head">
          <SideDot color={replyColor} />
          <span className="reply-label">{t('{replyColor} replies', { replyColor: sideName(replyColor) })}</span>
          <button className="answer-move" dir="ltr" onClick={() => goTo(chosenIndex + 1)}>{reply.san}</button>
          <span className="answer-kind">{t('played automatically')}</span>
          <button className="icon-btn icon-btn-sm" onClick={() => deleteNode(reply)} aria-label={t('Delete {san}', { san: reply.san })}><Trash2 size={14} /></button>
        </div>
        <AutoTextarea value={reply.explanation || ''} onChange={value => setNode(reply.id, { explanation: value })} placeholder={t('Optional comment shown with this reply')} rows={1} />
      </div>,
    );
    decision = reply;
    decisionIndex = chosenIndex + 1;
  }

  const threshold = revealThreshold(exercise);
  return (
    <div className="editor-stage">
      <div className="editor-left">
        <div className="board-editor">
          <BoardTabs value={tab} onChange={setTab} tabs={[['position', 'Position'], ['moves', 'Answers']]} />
          {tab === 'position' && (hasMoves ? (
            <div className="locked">
              <Board fen={exercise.startingFen} orientation={orientation} label={t('Exercise position')} />
              <p className="muted small">{t('The position is fixed once answers exist.')} <button className="link" onClick={() => { if (window.confirm(t('Remove all answers so you can change the position?'))) { setRoot({ ...root, children: [] }); setPath([]); setCursor(-1); } }}>{t('Remove answers to edit it')}</button></p>
            </div>
          ) : (
            <>
              <PositionSetup fen={exercise.startingFen} onChange={changePosition} orientation={orientation} onFlip={() => setFlipped(f => !f)} turnLabel="to play" />
              <div className="setup-next">
                <p className="muted small">{t('The side to play is the student’s side.')}</p>
                <button className="btn btn-primary" disabled={Boolean(positionError)} onClick={() => setTab('moves')}>{t('Next: play the answer')} <ArrowRight size={15} className="flip-rtl" /></button>
              </div>
            </>
          ))}
          {tab === 'moves' && (positionError ? <p className="warn-line">{t('Set up a legal position first: {positionError}', { positionError: t(positionError) })}</p> : (
            <>
              <div className={`instruction ${studentTurn && mode === 'wrong' ? 'is-wrong' : ''}`}>
                <span>{instruction}</span>
                {studentTurn && !gameOver && (
                  <div className="segmented segmented-sm">
                    <button className={mode === 'correct' ? 'is-on is-good' : ''} onClick={() => setMode('correct')}><Check size={13} /> {t('Correct')}</button>
                    <button className={mode === 'wrong' ? 'is-on is-bad' : ''} onClick={() => setMode('wrong')}><X size={13} /> {t('Wrong')}</button>
                  </div>
                )}
              </div>
              <Board fen={fen} orientation={orientation} movable={gameOver ? false : 'both'} onMove={onBoardMove} arrows={arrows} lastMove={lastSquares} label={t('Exercise answers')} />
              <div className="board-bar">
                <button className="btn btn-quiet btn-sm" disabled={at < 0} onClick={() => goTo(-1)}>{t('Back to start')}</button>
                <span className="board-bar-spacer" />
                <button className="icon-btn" onClick={() => setFlipped(f => !f)} title={t('Flip board')} aria-label={t('Flip board')}><RefreshCw size={16} /></button>
              </div>
              <p className="legend"><span className="legend-good" /> {t('correct answers')} <span className="legend-bad" /> {t('wrong answers with their own message')}</p>
            </>
          ))}
        </div>
      </div>
      <div className="editor-right">
        <label className="field">
          <span className="field-label">{t('Heading')} <i>{t('optional')}</i></span>
          <input className="input input-lg" value={step.title || ''} onChange={e => onChange({ ...step, title: e.target.value })} placeholder={t('e.g. Find the defensive resource')} maxLength={180} />
        </label>
        <label className="field">
          <span className="field-label">{t('Question for the student')}</span>
          <AutoTextarea value={step.explanation || ''} onChange={value => onChange({ ...step, explanation: value })} placeholder={t('e.g. {userColor} to play. Your king looks exposed — how do you defend?', { userColor: sideName(exercise.userColor) })} rows={3} serif />
        </label>
        <div className="script" ref={scriptRef}>
          <h4>{t('What happens after each move')}</h4>
          {script}
        </div>
        <label className="field">
          <span className="field-label">{t('Shown after solving')} <i>{t('optional')}</i></span>
          <AutoTextarea value={step.solution || ''} onChange={value => onChange({ ...step, solution: value })} rows={2} placeholder={t('Sum up the idea once the student has found it.')} />
        </label>
        <details className="settings-box" open={Boolean(exercise.hint) || threshold > 0}>
          <summary>{t('If the student gets stuck')}</summary>
          <label className="field">
            <span className="field-label">{t('Show the answer')}</span>
            <select className="select" value={threshold} onChange={e => setExercise({ revealAfter: Number(e.target.value), revealCorrectMove: false })}>
              <option value={0}>{t('Never — let them keep trying')}</option>
              <option value={1}>{t('After 1 wrong try')}</option>
              <option value={2}>{t('After 2 wrong tries')}</option>
              <option value={3}>{t('After 3 wrong tries')}</option>
              <option value={5}>{t('After 5 wrong tries')}</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">{t('Hint')} <i>{t('optional')}</i></span>
            <AutoTextarea value={exercise.hint || ''} onChange={value => setExercise({ hint: value })} placeholder={t('Offered behind a “Show a hint” button — e.g. “Look at the back rank.”')} rows={2} />
          </label>
        </details>
      </div>
    </div>
  );
}
