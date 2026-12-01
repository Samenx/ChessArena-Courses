import React, { useState } from 'react';
import { Eraser, Hand, RefreshCw } from 'lucide-react';
import { EMPTY_FEN, positionProblem, readPlacement, safeGame, sanitizeCastling, START_FEN, turnOf, withFenFields, writePlacement } from '../lib/chess.js';
import Board from '../ui/Board.jsx';
import { KingSvg } from '../ui/pieces.jsx';

const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };

/** Castling rights follow the placement: allowed whenever king and rook stand on their home squares. */
function normalize(fen) {
  return sanitizeCastling(withFenFields(fen, { castling: 'KQkq' }));
}

export default function PositionSetup({ fen, onChange, orientation = 'white', onFlip, turnLabel = 'to move', lockTurn = false }) {
  const [tool, setTool] = useState('move');
  const [fenDraft, setFenDraft] = useState('');
  const [fenError, setFenError] = useState('');
  const board = readPlacement(fen);
  const problem = positionProblem(fen);

  const commit = next => onChange(normalize(next));
  const place = square => {
    if (tool === 'move') return;
    const next = { ...board };
    if (tool === 'erase') delete next[square];
    else {
      const color = tool[0];
      const type = tool[1];
      if (next[square]?.color === color && next[square]?.type === type) delete next[square];
      else {
        if (type === 'k') for (const [sq, piece] of Object.entries(next)) if (piece.type === 'k' && piece.color === color) delete next[sq];
        next[square] = { color, type };
      }
    }
    commit(writePlacement(next, fen));
  };
  const move = (from, to) => {
    const next = { ...board };
    const piece = next[from];
    if (!piece) return false;
    delete next[from];
    next[to] = piece;
    commit(writePlacement(next, fen));
    return true;
  };
  const remove = square => {
    const next = { ...board };
    delete next[square];
    commit(writePlacement(next, fen));
  };
  const applyFen = () => {
    const value = fenDraft.trim();
    if (!safeGame(value)) { setFenError('That FEN could not be read.'); return; }
    setFenError('');
    setFenDraft('');
    commit(value);
  };

  const palette = color => (
    <div className="palette" role="toolbar" aria-label={`${color === 'w' ? 'White' : 'Black'} pieces`} dir="ltr">
      {color === 'w'
        ? <button className={`tool ${tool === 'move' ? 'is-on' : ''}`} onClick={() => setTool('move')} title="Move pieces" aria-label="Move pieces"><Hand size={17} /></button>
        : <button className={`tool ${tool === 'erase' ? 'is-on' : ''}`} onClick={() => setTool('erase')} title="Remove pieces" aria-label="Remove pieces"><Eraser size={17} /></button>}
      {['k', 'q', 'r', 'b', 'n', 'p'].map(type => {
        const code = `${color}${type}`;
        return (
          <button key={code} className={`tool piece-tool piece-${color} ${tool === code ? 'is-on' : ''}`} onClick={() => setTool(tool === code ? 'move' : code)} title={`Place ${color === 'w' ? 'white' : 'black'} ${NAMES[type]}`} aria-label={`Place ${color === 'w' ? 'white' : 'black'} ${NAMES[type]}`}>
            {type === 'k' ? <KingSvg color={color} size="1em" /> : GLYPH[type]}
          </button>
        );
      })}
    </div>
  );

  const turn = turnOf(fen);
  return (
    <div className="setup">
      {palette(orientation === 'white' ? 'b' : 'w')}
      <Board fen={fen} free orientation={orientation} onMove={move} onSquareClick={tool === 'move' ? undefined : place} onDropOff={remove} label="Position editor" />
      {palette(orientation === 'white' ? 'w' : 'b')}
      <p className="setup-help">{tool === 'move' ? 'Drag pieces to move them; drag off the board to remove. Pick a piece above to place it.' : tool === 'erase' ? 'Click pieces to remove them.' : 'Click squares to place the piece. Click it again to remove.'}</p>
      <div className="setup-row">
        {!lockTurn && (
          <div className="segmented" role="radiogroup" aria-label="Side to move">
            {['w', 'b'].map(color => (
              <button key={color} role="radio" aria-checked={turn === color} className={turn === color ? 'is-on' : ''} onClick={() => onChange(withFenFields(fen, { turn: color, enPassant: '-' }))}>
                {color === 'w' ? 'White' : 'Black'} {turnLabel}
              </button>
            ))}
          </div>
        )}
        <span className="setup-row-spacer" />
        <button className="btn btn-sm" onClick={() => commit(withFenFields(START_FEN, { turn }))}>Starting position</button>
        <button className="btn btn-sm" onClick={() => onChange(withFenFields(EMPTY_FEN, { turn }))}>Clear</button>
        {onFlip && <button className="icon-btn" onClick={onFlip} title="Flip board" aria-label="Flip board"><RefreshCw size={16} /></button>}
      </div>
      <details className="fen-box">
        <summary>Paste a FEN</summary>
        <div className="inline-form">
          <input className="input mono" value={fenDraft} onChange={e => setFenDraft(e.target.value)} placeholder={fen} aria-label="FEN" dir="ltr" />
          <button className="btn btn-sm" onClick={applyFen} disabled={!fenDraft.trim()}>Apply</button>
        </div>
        {fenError && <p className="field-error">{fenError}</p>}
      </details>
      {problem && <p className="warn-line" role="status">{problem}</p>}
    </div>
  );
}
