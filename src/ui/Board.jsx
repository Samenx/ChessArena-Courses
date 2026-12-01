import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { safeGame } from '../lib/chess.js';
import { playCaptureSound, playMoveSound } from './sound.js';
import { t } from '../i18n.js';
import { customPieces } from './pieces.jsx';

/** The legal move that turns `before` into `after`, if they are exactly one move apart. */
function singleMoveBetween(before, after) {
  const game = safeGame(before);
  if (!game || !after) return null;
  const target = after.split(' ')[0];
  for (const move of game.moves({ verbose: true })) {
    if (move.after?.split(' ')[0] === target) return move;
  }
  return null;
}

const LIGHT = { backgroundColor: 'var(--sq-light)' };
const DARK = { backgroundColor: 'var(--sq-dark)' };
const MARK = {
  last: { background: 'var(--sq-last)' },
  selected: { background: 'var(--sq-selected)' },
  good: { background: 'var(--sq-good)' },
  bad: { background: 'var(--sq-bad)' },
  hint: { boxShadow: 'inset 0 0 0 4px var(--sq-hint)' },
};
const dot = { background: 'radial-gradient(circle, var(--sq-dot) 22%, transparent 24%)' };
const ring = { background: 'radial-gradient(circle, transparent 66%, var(--sq-dot) 68%, var(--sq-dot) 80%, transparent 82%)' };

/**
 * The one chessboard used everywhere.
 * - `onMove(from, to, promotion)` returns true when the move is accepted.
 * - `movable`: 'w' | 'b' | 'both' | false — which pieces the viewer may move.
 * - `marks`: { [square]: 'last' | 'good' | 'bad' | 'hint' | 'selected' }.
 * - `free`: editor mode — pieces move anywhere without chess rules (onMove still called).
 * - `badges`: [{ square, text, className, label }] — small round marks on a square's corner (game review).
 */
export default function Board({
  fen, orientation = 'white', onMove, movable = false, lastMove = null, marks = {}, arrows = [],
  free = false, onSquareClick, onDropOff, id, label, size = 'md', coordinates = true, sound = true, animation = 180, badges = [],
}) {
  const [selected, setSelected] = useState(null);
  const previousFen = useRef(fen);
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => {
    const before = previousFen.current;
    previousFen.current = fen;
    if (free || before === fen) return;
    const move = singleMoveBetween(before, fen);
    if (!move) return;
    // Screen readers hear each move in algebraic notation, like a scoresheet.
    setAnnouncement(`${move.color === 'w' ? t('White') : t('Black')} ${move.san}`);
    if (sound) (move.captured ? playCaptureSound : playMoveSound)();
  }, [fen, free, sound]);
  const game = useMemo(() => (free ? null : safeGame(fen)), [fen, free]);
  useEffect(() => setSelected(null), [fen]);

  const canMove = color => movable === 'both' || movable === color;
  const targets = useMemo(() => {
    if (!selected || !game) return [];
    try { return game.moves({ square: selected, verbose: true }); } catch { return []; }
  }, [selected, game]);

  const attempt = (from, to, promotion) => {
    setSelected(null);
    if (!onMove) return false;
    return onMove(from, to, promotion) !== false;
  };

  const handleSquareClick = square => {
    if (onSquareClick) { onSquareClick(square); return; }
    if (free || !game || !movable) return;
    const target = targets.find(move => move.to === square);
    if (selected && target) { attempt(selected, square, target.promotion ? 'q' : undefined); return; }
    const piece = game.get(square);
    if (piece && piece.color === game.turn() && canMove(piece.color)) setSelected(square === selected ? null : square);
    else setSelected(null);
  };

  const squareStyles = {};
  if (lastMove) for (const sq of lastMove) squareStyles[sq] = MARK.last;
  for (const [sq, kind] of Object.entries(marks || {})) squareStyles[sq] = { ...(squareStyles[sq] || {}), ...MARK[kind] };
  if (selected) {
    squareStyles[selected] = MARK.selected;
    for (const move of targets) squareStyles[move.to] = { ...(squareStyles[move.to] || {}), ...(move.captured ? ring : dot) };
  }

  const draggable = Boolean(onMove) && (free || Boolean(movable));
  // react-chessboard decides whether each piece can be dragged once, and only looks again when the
  // position or the board id changes. A board that becomes movable without a move (a game starting, the
  // learner's turn coming back) would stay click-only, so the id carries who may move.
  const dndId = `${id ?? 'board'}-${free ? 'free' : draggable ? movable : 'locked'}`;
  return (
    <div className={`board board-${size}`} aria-label={label || t('Chessboard')} role="group" dir="ltr">
      <span className="sr-only" aria-live="polite">{announcement}</span>
      <Chessboard
        id={dndId}
        position={fen}
        boardOrientation={orientation}
        arePiecesDraggable={draggable}
        isDraggablePiece={({ piece }) => free || (game ? piece[0] === game.turn() && canMove(piece[0]) : false)}
        onPieceDragBegin={(piece, square) => { if (!free && game) setSelected(square); }}
        onPieceDrop={(from, to, piece) => {
          if (from === to) return false;
          if (free) return attempt(from, to);
          return attempt(from, to, piece?.[1] === 'P' && /[18]$/.test(to) ? piece[1].toLowerCase() : undefined);
        }}
        onPromotionPieceSelect={(piece, from, to) => (piece && from && to ? attempt(from, to, piece[1].toLowerCase()) : false)}
        onPromotionCheck={(from, to, piece) => !free && piece?.[1] === 'P' && ((piece[0] === 'w' && from[1] === '7' && to[1] === '8') || (piece[0] === 'b' && from[1] === '2' && to[1] === '1'))}
        onSquareClick={handleSquareClick}
        dropOffBoardAction={free && onDropOff ? 'trash' : 'snapback'}
        onPieceDropOffBoard={free && onDropOff ? square => onDropOff(square) : undefined}
        customSquareStyles={squareStyles}
        customArrows={arrows}
        customArrowColor="rgba(21,120,27,.75)"
        customLightSquareStyle={LIGHT}
        customDarkSquareStyle={DARK}
        customBoardStyle={{ borderRadius: '3px', boxShadow: 'var(--board-shadow)' }}
        customNotationStyle={{ fontSize: '11px', fontWeight: 600 }}
        showBoardNotation={coordinates}
        animationDuration={animation}
        areArrowsAllowed
        customPieces={customPieces}
      />
      {badges.map(badge => {
        const file = badge.square.charCodeAt(0) - 97, rank = Number(badge.square[1]) - 1;
        const col = orientation === 'white' ? file : 7 - file, row = orientation === 'white' ? 7 - rank : rank;
        return (
          <span key={badge.square} className={`board-badge ${badge.className || ''}`} role="img" aria-label={badge.label}
            style={{ left: `${((col + 1) / 8) * 100}%`, top: `${(row / 8) * 100}%` }}>{badge.text}</span>
        );
      })}
    </div>
  );
}
