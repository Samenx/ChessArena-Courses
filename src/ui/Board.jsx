import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { safeGame } from '../lib/chess.js';
import { premoveTargets } from '../lib/premove.js';
import { playCaptureSound, playMoveSound } from './sound.js';
import { t } from '../i18n.js';
import { customPieces } from './pieces.jsx';
import { colorForEvent, cssColor, normalizeArrows, normalizeCircles, SHAPE_COLORS, toggleArrow, toggleCircle } from '../lib/shapes.js';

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
  premove: { background: 'var(--sq-premove)' },
};
const dotIn = color => ({ background: `radial-gradient(circle, ${color} 22%, transparent 24%)` });
const ringIn = color => ({ background: `radial-gradient(circle, transparent 66%, ${color} 68%, ${color} 80%, transparent 82%)` });

/**
 * The one chessboard used everywhere.
 * - `onMove(from, to, promotion)` returns true when the move is accepted.
 * - `movable`: 'w' | 'b' | 'both' | false — which pieces the viewer may move.
 * - `marks`: { [square]: 'last' | 'good' | 'bad' | 'hint' | 'selected' }.
 * - `free`: editor mode — pieces move anywhere without chess rules (onMove still called).
 * - `badges`: [{ square, text, className, label }] — small round marks on a square's corner (game review).
 * - `arrows` / `circles`: shapes shown on the board ([{ from, to, color }] / [{ square, color }]; arrows also as
 *   [from, to, cssColor] tuples). Like Lichess, anyone can draw their own on top: right-click a square for a circle,
 *   right-drag for an arrow; Shift = red, Alt/Ctrl = blue, Shift+Alt = yellow; a left click clears them.
 * - `premove`: from usePremove() — while the board is not `movable`, the player may choose their next move:
 *   { color, move: { from, to } | null, onSet(from, to), onCancel() }. A click or a right-click takes it back.
 * - `onShapesChange({ arrows, circles })`: editor mode — drawing edits the given shapes instead.
 */
export default function Board({
  fen, orientation = 'white', onMove, movable = false, lastMove = null, marks = {}, arrows = [],
  free = false, onSquareClick, onDropOff, id, label, size = 'md', coordinates = true, sound = true, animation = 180, badges = [],
  circles = [], drawable = true, onShapesChange, premove = null,
}) {
  const wrapper = useRef(null);
  const markerId = useId().replace(/:/g, '');
  const [drawn, setDrawn] = useState({ arrows: [], circles: [] });
  const [drawing, setDrawing] = useState(null); // { from, to, color } while the right button is held
  useEffect(() => { setDrawn({ arrows: [], circles: [] }); setDrawing(null); }, [fen]);
  const [selected, setSelected] = useState(null);
  // Dragging a piece is ours, with pointer events, so it works the same with a finger, a mouse or a pen.
  const drag = useRef(null); // { from, x, y, pointerId, active }
  const ghost = useRef(null);
  const [lifted, setLifted] = useState(null);
  const justDropped = useRef(false);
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
  // a pawn move to the last row waits here while the player picks the piece: { from, to }
  const [promo, setPromo] = useState(null);
  useEffect(() => {
    // A piece picked up for a premove stays picked up when the opponent answers.
    setSelected(square => (square && premove && game?.get(square)?.color === premove.color ? square : null));
    setPromo(null);
  }, [fen]); // eslint-disable-line react-hooks/exhaustive-deps

  const canMove = color => movable === 'both' || movable === color;
  // The opponent is thinking: moves chosen now are premoves.
  const pre = Boolean(premove) && !movable && !free;
  const mine = piece => Boolean(piece) && (pre ? piece.color === premove.color : piece.color === game.turn() && canMove(piece.color));
  const targets = useMemo(() => {
    if (!selected || !game) return [];
    if (pre) return premoveTargets(fen, selected).map(to => ({ to, captured: Boolean(game.get(to)) }));
    try { return game.moves({ square: selected, verbose: true }); } catch { return []; }
  }, [selected, game, pre, fen]);

  const attempt = (from, to, promotion) => {
    setSelected(null);
    if (!onMove) return false;
    return onMove(from, to, promotion) !== false;
  };
  /** A legal move: a promotion first asks which piece (queen, rook, bishop or knight). */
  const play = (from, to, move) => {
    if (pre) { setSelected(null); premove.onSet(from, to); return true; }
    if (move.promotion) { setSelected(null); setPromo({ from, to }); return true; }
    return attempt(from, to);
  };

  const handleSquareClick = square => {
    if (justDropped.current) { justDropped.current = false; return; }
    if (onSquareClick) { onSquareClick(square); return; }
    if (premove?.move) premove.onCancel();
    if (free || !game || (!movable && !pre)) return;
    const target = targets.find(move => move.to === square);
    if (selected && target) { play(selected, square, target); return; }
    const piece = game.get(square);
    if (mine(piece)) setSelected(square === selected ? null : square);
    else setSelected(null);
  };

  const squareStyles = {};
  if (lastMove) for (const sq of lastMove) squareStyles[sq] = MARK.last;
  for (const [sq, kind] of Object.entries(marks || {})) squareStyles[sq] = { ...(squareStyles[sq] || {}), ...MARK[kind] };
  if (premove?.move) for (const sq of [premove.move.from, premove.move.to]) squareStyles[sq] = MARK.premove;
  if (selected) {
    const ink = pre ? 'var(--sq-premove)' : 'var(--sq-dot)';
    squareStyles[selected] = pre ? MARK.premove : MARK.selected;
    for (const move of targets) squareStyles[move.to] = { ...(squareStyles[move.to] || {}), ...(move.captured ? ringIn(ink) : dotIn(ink)) };
  }

  const squareAt = event => {
    const box = wrapper.current?.getBoundingClientRect();
    if (!box?.width) return null;
    const col = Math.floor(((event.clientX - box.left) / box.width) * 8);
    const row = Math.floor(((event.clientY - box.top) / box.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    const file = orientation === 'white' ? col : 7 - col;
    const rank = orientation === 'white' ? 7 - row : row;
    return `${String.fromCharCode(97 + file)}${rank + 1}`;
  };
  const stored = { arrows: normalizeArrows(arrows), circles: normalizeCircles(circles) };
  const finishDrawing = (shape, to) => {
    setDrawing(null);
    if (!shape || !to) return;
    const base = onShapesChange ? stored : drawn;
    const next = to === shape.from
      ? { ...base, circles: toggleCircle(base.circles, to, shape.color) }
      : { ...base, arrows: toggleArrow(base.arrows, shape.from, to, shape.color) };
    if (onShapesChange) onShapesChange(next); else setDrawn(next);
  };
  const drawHandlers = drawable ? {
    onPointerDownCapture: event => {
      if (event.pointerType !== 'mouse') return;
      if (event.button === 2) {
        if (premove?.move) { premove.onCancel(); return; }
        const from = squareAt(event);
        if (from) setDrawing({ from, to: from, color: colorForEvent(event) });
      } else if (event.button === 0 && !onShapesChange) {
        setDrawn(d => (d.arrows.length || d.circles.length ? { arrows: [], circles: [] } : d));
      }
    },
    onPointerMoveCapture: event => {
      if (!drawing || !(event.buttons & 2)) return;
      const to = squareAt(event);
      if (to && to !== drawing.to) setDrawing({ ...drawing, to });
    },
    onPointerUpCapture: event => { if (event.button === 2 && drawing) finishDrawing(drawing, squareAt(event)); },
    onPointerLeave: () => setDrawing(null),
    onContextMenu: event => event.preventDefault(),
  } : {};
  const ownDrag = !free && Boolean(onMove) && (Boolean(movable) || pre) && Boolean(game);
  const endDrag = () => {
    drag.current = null;
    if (ghost.current) { ghost.current.style.display = 'none'; ghost.current.replaceChildren(); }
    setLifted(null);
  };
  // The game ended while a piece was in the hand: put it down.
  useEffect(() => { if (!ownDrag && drag.current) { endDrag(); setSelected(null); } }, [ownDrag]);
  const dragHandlers = ownDrag ? {
    onPointerDown: event => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      justDropped.current = false;
      const from = squareAt(event);
      const piece = from && game.get(from);
      if (!mine(piece)) return;
      drag.current = { from, x: event.clientX, y: event.clientY, pointerId: event.pointerId, active: false };
    },
    onPointerMove: event => {
      const d = drag.current;
      if (!d || d.pointerId !== event.pointerId) return;
      const box = wrapper.current.getBoundingClientRect();
      const size = box.width / 8;
      if (!d.active) {
        if (Math.hypot(event.clientX - d.x, event.clientY - d.y) < (event.pointerType === 'mouse' ? 3 : 6)) return;
        const piece = wrapper.current.querySelector(`[data-square="${d.from}"] [data-piece]`);
        if (!piece || !ghost.current) { drag.current = null; return; }
        d.active = true;
        if (premove?.move) premove.onCancel(); // another premove takes its place
        try { wrapper.current.setPointerCapture(event.pointerId); } catch { /* the pointer is gone */ }
        ghost.current.replaceChildren(piece.cloneNode(true));
        ghost.current.style.width = ghost.current.style.height = `${size}px`;
        ghost.current.style.display = 'block';
        ghost.current.classList.toggle('is-touch', event.pointerType !== 'mouse');
        setLifted(d.from);
        setSelected(d.from);
      }
      ghost.current.style.transform = `translate(${event.clientX - box.left - size / 2}px, ${event.clientY - box.top - size / 2}px)`;
    },
    onPointerUp: event => {
      const d = drag.current;
      if (!d || d.pointerId !== event.pointerId) return;
      if (!d.active) { drag.current = null; return; } // a tap: the square click selects or moves
      const to = squareAt(event);
      endDrag();
      justDropped.current = true;
      setTimeout(() => { justDropped.current = false; }, 0);
      if (!to || to === d.from) return; // dropped back: the piece stays selected, as after a tap
      if (pre && !mine(game.get(d.from))) { setSelected(null); return; } // taken while it was in the hand
      let target = null;
      if (pre) target = premoveTargets(fen, d.from).includes(to) ? { to } : null;
      else try { target = game.moves({ square: d.from, verbose: true }).find(move => move.to === to); } catch { target = null; }
      if (target) play(d.from, to, target);
      else setSelected(null);
    },
    onPointerCancel: () => { if (drag.current) endDrag(); },
  } : {};
  const handlers = { ...dragHandlers };
  for (const [name, fn] of Object.entries(drawHandlers)) {
    const own = handlers[name];
    handlers[name] = own ? event => { fn(event); own(event); } : fn;
  }
  const shown = onShapesChange
    ? stored
    : { arrows: [...stored.arrows, ...drawn.arrows], circles: [...stored.circles, ...drawn.circles] };
  const center = square => {
    const file = square.charCodeAt(0) - 97, rank = Number(square[1]) - 1;
    return orientation === 'white' ? [file + 0.5, 7.5 - rank] : [7.5 - file, rank + 0.5];
  };
  const preview = drawing && drawing.to !== drawing.from ? drawing : null;
  const arrowLines = [...shown.arrows, ...(preview ? [{ ...preview, preview: true }] : [])];
  const named = color => Object.prototype.hasOwnProperty.call(SHAPE_COLORS, color);

  const draggable = Boolean(onMove) && (free || Boolean(movable));
  // react-chessboard decides whether each piece can be dragged once, and only looks again when the
  // position or the board id changes. A board that becomes movable without a move (a game starting, the
  // learner's turn coming back) would stay click-only, so the id carries who may move.
  const dndId = `${id ?? 'board'}-${free ? 'free' : draggable ? movable : 'locked'}`;
  return (
    <div ref={wrapper} id={`board-${markerId}`} className={`board board-${size} ${ownDrag ? 'can-drag' : ''}`} aria-label={label || t('Chessboard')} role="group" dir="ltr" {...handlers}>
      <span className="sr-only" aria-live="polite">{announcement}</span>
      {lifted && <style>{`#board-${markerId} [data-square="${lifted}"] [data-piece]{opacity:0 !important}`}</style>}
      <div ref={ghost} className="board-ghost" aria-hidden="true" />
      <Chessboard
        id={dndId}
        position={fen}
        boardOrientation={orientation}
        arePiecesDraggable={free && draggable}
        isDraggablePiece={({ piece }) => free || (game ? piece[0] === game.turn() && canMove(piece[0]) : false)}
        onPieceDragBegin={(piece, square) => { if (!free && game) setSelected(square); }}
        onPieceDrop={(from, to, piece) => {
          if (!from || from === to) return false;
          if (free) return attempt(from, to);
          return attempt(from, to, piece?.[1] === 'P' && /[18]$/.test(to) ? piece[1].toLowerCase() : undefined);
        }}
        onPromotionPieceSelect={(piece, from, to) => {
          const move = promo || (from && to ? { from, to } : null);
          setPromo(null);
          if (piece && move) attempt(move.from, move.to, piece[1].toLowerCase()); // no piece: cancelled
          return false; // the new position comes back through `fen`; the board must not move a piece itself
        }}
        showPromotionDialog={Boolean(promo)}
        promotionToSquare={promo?.to ?? null}
        promotionDialogVariant="vertical"
        onPromotionCheck={(from, to, piece) => !free && piece?.[1] === 'P' && ((piece[0] === 'w' && from[1] === '7' && to[1] === '8') || (piece[0] === 'b' && from[1] === '2' && to[1] === '1'))}
        onSquareClick={handleSquareClick}
        dropOffBoardAction={free && onDropOff ? 'trash' : 'snapback'}
        onPieceDropOffBoard={free && onDropOff ? square => onDropOff(square) : undefined}
        customSquareStyles={squareStyles}
        customLightSquareStyle={LIGHT}
        customDarkSquareStyle={DARK}
        customBoardStyle={{ borderRadius: '3px', boxShadow: 'var(--board-shadow)' }}
        customNotationStyle={{ fontSize: '11px', fontWeight: 600 }}
        showBoardNotation={coordinates}
        animationDuration={animation}
        areArrowsAllowed={false}
        customPieces={customPieces}
      />
      {(arrowLines.length > 0 || shown.circles.length > 0) && (
        <svg className="board-shapes" viewBox="0 0 8 8" aria-hidden="true">
          <defs>
            {[...new Set(arrowLines.map(a => cssColor(a.color)))].map((color, i) => (
              <marker key={color} id={`${markerId}-${i}`} orient="auto" markerWidth="4" markerHeight="8" refX="2.05" refY="2.01">
                <path d="M0,0 V4 L3,2 Z" fill={color} />
              </marker>
            ))}
          </defs>
          {shown.circles.map((c, i) => {
            const [x, y] = center(c.square);
            return <circle key={`c${i}-${c.square}`} cx={x} cy={y} r="0.45" fill="none" stroke={cssColor(c.color)} strokeWidth="0.0625" opacity={named(c.color) ? 0.85 : 1} />;
          })}
          {arrowLines.map((a, i) => {
            const colors = [...new Set(arrowLines.map(l => cssColor(l.color)))];
            const [x1, y1] = center(a.from);
            const [x2, y2] = center(a.to);
            const length = Math.hypot(x2 - x1, y2 - y1);
            const cut = 0.22 / length; // end before the centre so the head's tip lands on it
            return (
              <line key={`a${i}-${a.from}${a.to}`} x1={x1} y1={y1} x2={x2 - (x2 - x1) * cut} y2={y2 - (y2 - y1) * cut}
                stroke={cssColor(a.color)} strokeWidth="0.156" strokeLinecap="round" opacity={a.preview ? 0.6 : named(a.color) ? 0.8 : 1}
                markerEnd={`url(#${markerId}-${colors.indexOf(cssColor(a.color))})`} />
            );
          })}
        </svg>
      )}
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
