import React from 'react';
import { readPlacement } from '../lib/chess.js';
import { BishopSvg, KingSvg } from './pieces.jsx';

const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };

/** Lightweight static diagram for thumbnails (no drag-and-drop, no SVG piece sets). */
export default function MiniBoard({ fen, flipped = false }) {
  const board = readPlacement(fen);
  const cells = [];
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const file = flipped ? 7 - f : f;
      const rank = flipped ? r + 1 : 8 - r;
      const square = `${'abcdefgh'[file]}${rank}`;
      const piece = board[square];
      cells.push(
        <span key={square} className={(file + rank) % 2 === 0 ? 'mb-dark' : 'mb-light'}>
          {piece ? <i className={piece.color === 'w' ? 'mb-w' : 'mb-b'}>{piece.type === 'k' ? <KingSvg color={piece.color} size="1.15em" /> : piece.type === 'b' ? <BishopSvg color={piece.color} size="1.15em" /> : GLYPH[piece.type]}</i> : null}
        </span>,
      );
    }
  }
  return <span className="miniboard" aria-hidden="true" dir="ltr">{cells}</span>;
}
