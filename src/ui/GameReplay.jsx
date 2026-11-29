import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import Board from './Board.jsx';

/*
 * A classic game replaying itself on a real board: the one orchestrated motion on a page.
 * Before each move, faint arrows show a few candidate moves ("thinking"), then the chosen move
 * turns brass and the piece glides. A scoresheet line below fills in as the game goes.
 * Pauses off-screen and in background tabs; with reduced motion it shows one still position.
 */

export const GAMES = {
  opera: {
    white: 'Paul Morphy', black: 'Duke Karl & Count Isouard', place: 'Paris', year: 1858,
    moves: 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#',
    still: 26,
  },
  immortal: {
    white: 'Adolf Anderssen', black: 'Lionel Kieseritzky', place: 'London', year: 1851,
    moves: 'e4 e5 f4 exf4 Bc4 Qh4+ Kf1 b5 Bxb5 Nf6 Nf3 Qh6 d3 Nh5 Nh4 Qg5 Nf5 c6 g4 Nf6 Rg1 cxb5 h4 Qg6 h5 Qg5 Qf3 Ng8 Bxf4 Qf6 Nc3 Bc5 Nd5 Qxb2 Bd6 Bxg1 e5 Qxa1+ Ke2 Na6 Nxg7+ Kd8 Qf6+ Nxf6 Be7#',
    still: 36,
  },
};

const THINK_MS = 1100;
const SHOW_MS = 520;
const REST_MS = 900;
const END_MS = 4200;

function buildFrames(sans) {
  const chess = new Chess();
  const frames = [{ fen: chess.fen(), move: null, candidates: [] }];
  for (const san of sans.split(' ')) {
    const legal = chess.moves({ verbose: true });
    const move = chess.move(san);
    // two other moves a player might weigh: prefer captures and checks, then any piece move
    const others = legal.filter(m => m.san !== move.san)
      .sort((a, b) => (b.captured ? 2 : 0) + (b.san.includes('+') ? 1 : 0) - ((a.captured ? 2 : 0) + (a.san.includes('+') ? 1 : 0)))
      .filter((m, i, list) => list.findIndex(o => o.from === m.from && o.to === m.to) === i)
      .slice(0, 2);
    frames.push({ fen: chess.fen(), move: { from: move.from, to: move.to, san: move.san }, candidates: others.map(m => [m.from, m.to]) });
  }
  return frames;
}

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export default function GameReplay({ game = 'opera', label, className = '' }) {
  const data = GAMES[game] || GAMES.opera;
  const frames = useMemo(() => buildFrames(data.moves), [data.moves]);
  const [index, setIndex] = useState(() => (reduceMotion() ? data.still : 0));
  const [phase, setPhase] = useState('rest'); // think → show → rest
  const [visible, setVisible] = useState(true);
  const root = useRef(null);
  const sheet = useRef(null);

  useEffect(() => {
    if (!root.current || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting && !document.hidden), { threshold: 0.2 });
    io.observe(root.current);
    const onVis = () => setVisible(!document.hidden && root.current?.getBoundingClientRect().bottom > 0);
    document.addEventListener('visibilitychange', onVis);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  useEffect(() => {
    if (!visible || reduceMotion()) return undefined;
    let t;
    if (index >= frames.length - 1 && phase === 'rest') t = setTimeout(() => { setIndex(0); setPhase('rest'); }, END_MS);
    else if (phase === 'rest') t = setTimeout(() => setPhase('think'), index === 0 ? 700 : REST_MS);
    else if (phase === 'think') t = setTimeout(() => setPhase('show'), THINK_MS);
    else t = setTimeout(() => { setIndex(i => i + 1); setPhase('rest'); }, SHOW_MS);
    return () => clearTimeout(t);
  }, [index, phase, visible, frames.length]);

  useEffect(() => {
    const box = sheet.current;
    if (!box) return;
    const el = box.querySelector('.is-current');
    if (!el) { box.scrollTo({ left: 0 }); return; }
    const r = el.getBoundingClientRect(), p = box.getBoundingClientRect();
    box.scrollTo({ left: box.scrollLeft + (r.left - p.left) - p.width / 2 + r.width / 2, behavior: reduceMotion() ? 'auto' : 'smooth' });
  }, [index]);

  const current = frames[index];
  const next = frames[index + 1];
  const brass = 'rgba(214, 170, 74, 0.95)';
  const faint = 'rgba(232, 235, 228, 0.45)';
  const arrows = next && phase !== 'rest'
    ? [...(phase === 'think' ? next.candidates.map(([f, t]) => [f, t, faint]) : []), [next.move.from, next.move.to, phase === 'show' ? brass : faint]]
    : [];
  const lastMove = current.move ? [current.move.from, current.move.to] : null;
  const sans = frames.slice(1).map(f => f.move.san);

  return (
    <figure className={`replay ${className}`} ref={root}>
      <div className="replay-board">
        <Board fen={current.fen} lastMove={lastMove} arrows={arrows} movable={false} sound={false} animation={480} label={label || `${data.white} – ${data.black}, ${data.place} ${data.year}`} />
      </div>
      <figcaption className="replay-caption">
        <ol className="replay-sheet" ref={sheet} dir="ltr" aria-hidden="true">
          {sans.map((san, i) => (
            <li key={i} className={`${i < index ? 'is-played' : ''} ${i === index - 1 ? 'is-current' : ''}`}>
              {i % 2 === 0 && <span className="replay-n">{i / 2 + 1}.</span>}{san}
            </li>
          ))}
        </ol>
        <span className="replay-players" dir="ltr">{data.white} – {data.black}, {data.place} {data.year}</span>
      </figcaption>
    </figure>
  );
}
