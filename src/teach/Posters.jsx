import React from 'react';
import { P } from '../puzzles/Art.jsx';

/* The Teach page's own drawings, with the same flat pieces as the puzzles. Colours come from the page
 * (`--tc-*` in teach.css), so they follow the light and the dark theme. Gold marks one thing in each.
 * Drawn for left to right; `.tc-flip` turns the ones that have a direction around for Arabic. */
const IVORY = 'var(--tc-ivory)', GOLD = 'var(--tc-gold)', GREEN = 'var(--tc-piece)', SOFT = 'var(--tc-soft)', DEEP = 'var(--tc-deep)';

/** The coach and the class. The "!" is how chess books say "good move". */
export const Coach = () => (
  <svg className="tc-coach tc-flip" viewBox="0 0 900 690" aria-hidden="true">
    <circle cx="610" cy="360" r="300" fill={DEEP} />
    <P is="queen" x={610} y={690} s={5.7} fill={IVORY} />
    <path d="M150 168H372a26 26 0 0 1 26 26V236L452 262 398 290V334a26 26 0 0 1-26 26H150a26 26 0 0 1-26-26V194a26 26 0 0 1 26-26Z" fill={IVORY} />
    <path d="M243 200H281L274 283H250ZM245 300H279V331H245Z" fill="var(--tc-field)" />
    {[62, 198, 334].map((x, i) => <g key={x} className="tc-hop" style={{ animationDelay: `${i * 110}ms` }}><P is="pawn" x={x} y={690} s={2.05} fill={DEEP} /></g>)}
  </svg>
);

export const Write = () => (
  <svg viewBox="0 0 400 320" aria-hidden="true">
    {[0, 1, 2].flatMap(r => [0, 1, 2, 3].filter(c => (r + c) % 2).map(c => <rect key={`${r}${c}`} x={c * 100} y={20 + r * 100} width="100" height="100" fill={SOFT} />))}
    <path d="M150 216V70H212" fill="none" stroke={GOLD} strokeWidth="13" /><path d="M204 44l42 26-42 26z" fill={GOLD} />
    <P is="knight" x={150} y={311} s={0.92} fill={GREEN} />
  </svg>
);

export const Send = () => (
  <svg className="tc-flip" viewBox="0 0 400 320" aria-hidden="true">
    <path d="M104 78C150 -6 290 -2 306 158" fill="none" stroke={GOLD} strokeWidth="11" strokeDasharray="1 27" strokeLinecap="round" />
    <path d="M282 168H332L307 204Z" fill={GOLD} />
    <P is="queen" x={84} y={320} s={2.5} fill={GREEN} />
    {[222, 292, 362].map(x => <P key={x} is="pawn" x={x} y={320} s={1.08} fill={SOFT} />)}
  </svg>
);

export const Follow = () => (
  <svg className="tc-flip" viewBox="0 0 400 320" aria-hidden="true">
    {[70, 200, 330].map((x, i) => (
      <g key={x}>
        <P is="pawn" x={x} y={320} s={1.9} fill={i < 2 ? GREEN : SOFT} />
        {i < 2 ? <path className="tc-tick" d={`M${x - 24} 97l17 18 32-38`} fill="none" stroke={GOLD} strokeWidth="13" /> : <circle cx={x} cy="96" r="8" fill={SOFT} />}
      </g>
    ))}
  </svg>
);

/** The whole set, waiting; the pawn in front is the first lesson. */
export const Line = () => (
  <svg className="tc-line tc-flip" viewBox="0 0 1200 250" aria-hidden="true">
    {['rook', 'knight', 'bishop', 'queen', 'bishop', 'knight', 'rook'].map((name, i) => <P key={i} is={name} x={130 + i * 157} y={250} s={2.35} flip={i > 3} fill={DEEP} />)}
    <P is="pawn" x={601} y={250} s={2} fill={IVORY} stroke="var(--tc-field)" strokeWidth="4" paintOrder="stroke" />
  </svg>
);
