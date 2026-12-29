import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Undo2 } from 'lucide-react';
import { fenAfter, lastMoveSquares, lineFromMoves, makeGame, moveLabel, parseMoveText, positionProblem, START_FEN, turnOf } from '../lib/chess.js';
import Board from '../ui/Board.jsx';
import PositionSetup from './PositionSetup.jsx';
import { AutoTextarea, BoardTabs } from './fields.jsx';
import StepTextEditor from './StepTextEditor.jsx';
import { withShapes } from '../lib/shapes.js';
import { t } from '../i18n.js';

/** Explanation step: text, optionally with a position and a sequence of moves to play through. */
export default function ExplainEditor({ step, onChange, previousFen }) {
  const moves = step.moves || [];
  const hasBoard = Boolean(step.fen);
  const [mode, setMode] = useState(moves.length ? 'moves' : 'setup');
  const [ply, setPly] = useState(moves.length);
  const [paste, setPaste] = useState(null);
  const [pasteError, setPasteError] = useState('');
  const orientation = step.userColor === 'b' ? 'black' : 'white';
  useEffect(() => { setPly(p => Math.min(p, moves.length)); }, [moves.length]);

  const update = patch => {
    const next = { ...step, ...patch };
    next.type = !next.fen ? 'text' : (next.moves || []).length ? 'line' : 'position';
    if (next.type !== 'line') delete next.moves;
    if (!next.fen) { delete next.userColor; delete next.arrows; delete next.circles; }
    delete next.expectedMove;
    onChange(next);
  };
  const setMoves = list => update({ moves: list });

  const playAt = (from, to, promotion) => {
    const base = fenAfter(step.fen, moves, ply);
    let played;
    try { played = makeGame(base).move({ from, to, promotion }); } catch { return false; }
    if (!played) return false;
    if (moves[ply]?.san === played.san) { setPly(ply + 1); return true; }
    const after = moves.length - ply;
    if (after > 0 && !window.confirm(after === 1 ? t('Replace the {after} move after this point with {san}?', { after, san: played.san }) : t('Replace the {after} moves after this point with {san}?', { after, san: played.san }))) return false;
    const kept = moves.slice(0, ply);
    setMoves([...kept, ...lineFromMoves(base, [played.san])]);
    setPly(ply + 1);
    return true;
  };

  const applyPaste = () => {
    try {
      const parsed = parseMoveText(paste, step.fen);
      const notes = moves.map(m => m.explanation);
      // Each move keeps its note and drawing by position, as before the paste.
      setMoves(lineFromMoves(step.fen, parsed.moves.map(m => m.san), notes).map((m, i) => withShapes(m, moves[i]?.arrows, moves[i]?.circles)));
      setPly(parsed.moves.length);
      setPaste(null);
      setPasteError('');
    } catch (error) { setPasteError(error.message); }
  };

  // Arrows and circles belong to the step at the start, then to each move.
  const drawing = { arrows: (ply > 0 ? moves[ply - 1] : step)?.arrows || [], circles: (ply > 0 ? moves[ply - 1] : step)?.circles || [] };
  const setDrawing = ({ arrows, circles }) => {
    if (ply > 0) setMoves(moves.map((m, i) => (i === ply - 1 ? withShapes(m, arrows, circles) : m)));
    else onChangeShapes(arrows, circles);
  };
  const onChangeShapes = (arrows, circles) => {
    const next = withShapes(step, arrows, circles);
    update({ arrows: next.arrows, circles: next.circles });
  };

  const changeSetup = fen => {
    if (moves.length) return; // guarded in UI
    update({ fen });
  };

  const boardArea = !hasBoard ? (
    <div className="board-placeholder">
      <span className="board-placeholder-glyph" aria-hidden="true">♙</span>
      <p>{t('This step is text only.')}</p>
      <div className="stack-sm">
        {previousFen && <button className="btn btn-primary" onClick={() => { update({ fen: previousFen, userColor: turnOf(previousFen) }); setMode('setup'); }}>{t('Add a board — continue from the previous step')}</button>}
        <button className={`btn ${previousFen ? '' : 'btn-primary'}`} onClick={() => { update({ fen: START_FEN, userColor: 'w' }); setMode('setup'); }}>{t('Add a board with the starting position')}</button>
      </div>
    </div>
  ) : (
    <div className="board-editor">
      <BoardTabs
        value={mode}
        onChange={setMode}
        tabs={[['setup', 'Position'], ['moves', moves.length ? t('Moves ({n})', { n: moves.length }) : 'Moves'], ['draw', 'Arrows & circles']]}
        aside={<button className="btn btn-quiet btn-sm danger-text" onClick={() => { if (!moves.length || window.confirm(t('Remove the board and its moves from this step?'))) { update({ fen: undefined, moves: [] }); } }}>{t('Remove board')}</button>}
      />
      {mode === 'setup' && (moves.length ? (
        <div className="locked">
          <Board fen={step.fen} orientation={orientation} label={t('Starting position')} />
          <p className="muted small">{t('The starting position is fixed while the step has moves.')} <button className="link" onClick={() => { if (window.confirm(t('Clear the moves so you can change the starting position?'))) { setMoves([]); setPly(0); } }}>{t('Clear moves to edit it')}</button></p>
        </div>
      ) : (
        <PositionSetup fen={step.fen} onChange={changeSetup} orientation={orientation} onFlip={() => update({ userColor: orientation === 'white' ? 'b' : 'w' })} />
      ))}
      {mode === 'moves' && (
        <>
          {positionProblem(step.fen)
            ? <p className="warn-line">{t('Fix the position first: {problem}', { problem: t(positionProblem(step.fen)) })}</p>
            : (
              <>
                <p className="instruction">{ply < moves.length ? t('Play a different move here to replace the rest of the line, or use the arrows.') : turnOf(fenAfter(step.fen, moves, ply)) === 'w' ? t('Play White\'s next move on the board.') : t('Play Black\'s next move on the board.')}</p>
                <Board fen={fenAfter(step.fen, moves, ply)} orientation={orientation} movable="both" onMove={playAt} lastMove={lastMoveSquares(step.fen, moves, ply)} label={t('Record moves')} />
                <div className="board-bar">
                  <button className="icon-btn" disabled={!ply} onClick={() => setPly(ply - 1)} aria-label={t('Previous move')}><ChevronLeft size={18} /></button>
                  <span className="ply-count" dir="ltr">{ply} / {moves.length}</span>
                  <button className="icon-btn" disabled={ply >= moves.length} onClick={() => setPly(ply + 1)} aria-label={t('Next move')}><ChevronRight size={18} /></button>
                  <span className="board-bar-spacer" />
                  <button className="btn btn-quiet btn-sm" disabled={!moves.length} onClick={() => { setMoves(moves.slice(0, -1)); setPly(Math.min(ply, moves.length - 1)); }}><Undo2 size={15} /> {t('Undo last')}</button>
                  <button className="btn btn-quiet btn-sm" onClick={() => setPaste(paste === null ? '' : null)}>{t('Paste PGN')}</button>
                </div>
                {paste !== null && (
                  <div className="paste-box">
                    <AutoTextarea value={paste} onChange={setPaste} placeholder={t('1. e4 e5 2. Nf3 Nc6 — or SAN / coordinates')} rows={2} dir="ltr" />
                    <div className="inline-form"><button className="btn btn-sm btn-primary" onClick={applyPaste} disabled={!paste.trim()}>{t('Use these moves')}</button><button className="btn btn-sm btn-quiet" onClick={() => { setPaste(null); setPasteError(''); }}>{t('Cancel')}</button></div>
                    {pasteError && <p className="field-error">{t(pasteError)}</p>}
                  </div>
                )}
              </>
            )}
        </>
      )}
      {mode === 'draw' && (positionProblem(step.fen)
        ? <p className="warn-line">{t('Fix the position first: {problem}', { problem: t(positionProblem(step.fen)) })}</p>
        : (
          <>
            <p className="instruction">{t('Right-click a square to circle it. Right-drag from one square to another for an arrow. Hold Shift for red, Alt for blue, Shift+Alt for yellow; green otherwise. Draw the same shape again to remove it.')}</p>
            <Board fen={fenAfter(step.fen, moves, ply)} orientation={orientation} lastMove={lastMoveSquares(step.fen, moves, ply)} arrows={drawing.arrows} circles={drawing.circles} onShapesChange={setDrawing} label={t('Draw arrows and circles')} sound={false} />
            <div className="board-bar">
              {moves.length > 0 && (
                <>
                  <button className="icon-btn" disabled={!ply} onClick={() => setPly(ply - 1)} aria-label={t('Previous move')}><ChevronLeft size={18} /></button>
                  <span className="ply-count" dir="ltr">{ply ? moveLabel(step.fen, ply - 1, moves[ply - 1].san).text : t('Start')}</span>
                  <button className="icon-btn" disabled={ply >= moves.length} onClick={() => setPly(ply + 1)} aria-label={t('Next move')}><ChevronRight size={18} /></button>
                </>
              )}
              <span className="board-bar-spacer" />
              <button className="btn btn-quiet btn-sm" disabled={!drawing.arrows.length && !drawing.circles.length} onClick={() => setDrawing({ arrows: [], circles: [] })}>{ply ? t('Clear after this move') : t('Clear this board')}</button>
            </div>
            {moves.length > 0 && <p className="field-hint">{ply ? t('These shapes appear when the student reaches this move. Move through the line to draw on other moves.') : t('These shapes appear before the first move. Move through the line to draw on other moves.')}</p>}
          </>
        ))}
      <label className="inline-select">{t('Student plays')}
        <select className="select select-sm" value={orientation} onChange={e => update({ userColor: e.target.value === 'black' ? 'b' : 'w' })}>
          <option value="white">{t('White')}</option><option value="black">{t('Black')}</option>
        </select>
        {moves.length > 0 && <span className="field-hint">{orientation === 'white' ? t('Black’s moves play automatically.') : t('White’s moves play automatically.')}</span>}
      </label>
    </div>
  );

  const current = ply > 0 ? moves[ply - 1] : null;
  return (
    <div className="editor-stage">
      <div className="editor-left">{boardArea}</div>
      <div className="editor-right">
        <label className="field">
          <span className="field-label">{t('Heading')} <i>{t('optional')}</i></span>
          <input className="input input-lg" value={step.title || ''} onChange={e => update({ title: e.target.value })} placeholder={t('e.g. Why the knight belongs on c3')} maxLength={180} />
        </label>
        <div className="field">
          <span className="field-label">{t('Text')}</span>
          <StepTextEditor
            text={step.explanation || ''}
            media={step.media || []}
            onChange={({ text, media }) => update({ explanation: text, media })}
            placeholder={hasBoard ? t('Explain what the student should see in this position.') : t('Write this part of the lesson.')}
          />
        </div>
        {hasBoard && moves.length > 0 && (
          <section className="move-notes">
            <h4>{t('Notes on the moves')}</h4>
            <p className="field-hint">{t('Students see a move\'s note when they reach it. Select a move to write about it.')}</p>
            <div className="movetext" dir="ltr">
              {moves.map((move, index) => {
                const label = moveLabel(step.fen, index, move.san);
                return (
                  <button key={index} className={`mv ${index === ply - 1 ? 'is-current' : ''} ${move.explanation ? 'has-note' : ''}`} onClick={() => { setPly(index + 1); setMode(m => (m === 'draw' ? 'draw' : 'moves')); }}>
                    {label.isWhite || index === 0 ? <span className="mv-num">{label.isWhite ? `${label.number}.` : `${label.number}…`}</span> : null}{move.san}
                  </button>
                );
              })}
            </div>
            {current ? (
              <label className="field">
                <span className="field-label">{t('Note after')} <b dir="ltr">{moveLabel(step.fen, ply - 1, current.san).text}</b></span>
                <AutoTextarea value={current.explanation || ''} onChange={value => setMoves(moves.map((m, i) => (i === ply - 1 ? { ...m, explanation: value } : m)))} placeholder={t('What should the student notice after this move?')} rows={3} />
              </label>
            ) : <p className="muted small"><Plus size={13} /> {t('Select a move to add a note.')}</p>}
          </section>
        )}
      </div>
    </div>
  );
}
