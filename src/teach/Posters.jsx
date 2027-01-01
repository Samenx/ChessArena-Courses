import React from 'react';
import { P } from '../puzzles/Art.jsx';

/* The Teach page's own posters, drawn with the same flat pieces as the puzzles. Drawn for left to right;
 * `.tc-flip` turns the ones that have a direction around for Arabic. */
const IVORY = '#efe8d8', INK = '#171613', BRASS = '#d9a441', RED = '#8f3a2b', DEEP_RED = '#742b1f', DEEP_GREEN = '#244d39';

/** The coach and the class. The "!" is how chess books say "good move". */
export const Coach = () => (
  <svg className="tc-coach tc-flip" viewBox="0 0 900 690" aria-hidden="true">
    <circle cx="610" cy="360" r="300" fill={RED} />
    <P is="queen" x={610} y={690} s={5.7} fill={IVORY} />
    <path d="M150 168H372a26 26 0 0 1 26 26V236L452 262 398 290V334a26 26 0 0 1-26 26H150a26 26 0 0 1-26-26V194a26 26 0 0 1 26-26Z" fill={INK} />
    <path d="M243 200H281L274 283H250ZM245 300H279V331H245Z" fill={BRASS} />
    {[62, 198, 334].map((x, i) => <g key={x} className="tc-hop" style={{ animationDelay: `${i * 110}ms` }}><P is="pawn" x={x} y={690} s={2.05} fill={INK} /></g>)}
  </svg>
);

export const Write = () => (
  <svg viewBox="0 0 400 320" aria-hidden="true">
    {[0, 1, 2].flatMap(r => [0, 1, 2, 3].map(c => <rect key={`${r}${c}`} x={c * 100} y={20 + r * 100} width="100" height="100" fill={r === 0 && c === 2 ? BRASS : (r + c) % 2 ? DEEP_RED : IVORY} />))}
    <path d="M150 216V70H212" fill="none" stroke={BRASS} strokeWidth="15" /><path d="M204 44l42 26-42 26z" fill={INK} />
    <P is="knight" x={150} y={311} s={0.92} fill={INK} />
  </svg>
);

export const Send = () => (
  <svg className="tc-flip" viewBox="0 0 400 320" aria-hidden="true">
    <path d="M104 78C150 -6 290 -2 306 158" fill="none" stroke={BRASS} strokeWidth="13" strokeDasharray="1 27" strokeLinecap="round" />
    <path d="M280 168H334L307 206Z" fill={BRASS} />
    <P is="queen" x={84} y={320} s={2.5} fill={IVORY} />
    {[222, 292, 362].map(x => <P key={x} is="pawn" x={x} y={320} s={1.08} fill="#1c2b34" />)}
  </svg>
);

export const Follow = () => (
  <svg className="tc-flip" viewBox="0 0 400 320" aria-hidden="true">
    {[70, 200, 330].map((x, i) => (
      <g key={x}>
        <P is="pawn" x={x} y={320} s={1.9} fill={i < 2 ? IVORY : DEEP_GREEN} />
        <circle cx={x} cy="96" r="38" fill={i < 2 ? BRASS : 'none'} stroke={i < 2 ? BRASS : DEEP_GREEN} strokeWidth="9" />
        {i < 2 && <path className="tc-tick" d={`M${x - 17} 97l12 13 23-27`} fill="none" stroke={INK} strokeWidth="10" />}
      </g>
    ))}
  </svg>
);

/** The whole set, waiting; the pawn in front is the first lesson. */
export const Line = () => (
  <svg className="tc-line tc-flip" viewBox="0 0 1200 250" aria-hidden="true">
    {['rook', 'knight', 'bishop', 'queen', 'bishop', 'knight', 'rook'].map((name, i) => <P key={i} is={name} x={130 + i * 157} y={250} s={2.35} flip={i > 3} fill={DEEP_GREEN} />)}
    <P is="pawn" x={601} y={250} s={2} fill={IVORY} stroke="#2f6149" strokeWidth="4" paintOrder="stroke" />
  </svg>
);
