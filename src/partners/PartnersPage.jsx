import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, EyeOff } from 'lucide-react';
import { api } from '../app/api.js';
import { t } from '../i18n.js';
import { EmptyState } from '../ui/common.jsx';
import { boardFor, initials, knightPath, placeOf } from './core.js';

const HOP = 270; // one knight move, in ms
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function Knight() {
  return (
    <svg viewBox="0 0 45 45" aria-hidden="true">
      <g fill="none" stroke="#000" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18" fill="#fff" />
        <path d="M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10" fill="#fff" />
        <path d="M 9.5 25.5 A 0.5 0.5 0 1 1 8.5,25.5 A 0.5 0.5 0 1 1 9.5 25.5 z" fill="#000" />
        <path d="M 15 15.5 A 0.5 1.5 0 1 1 14,15.5 A 0.5 1.5 0 1 1 15 15.5 z" transform="matrix(0.866,0.5,-0.5,0.866,9.693,-5.173)" fill="#000" />
      </g>
    </svg>
  );
}

/** A partner's image, or their initials when there is none. */
function Plate({ partner, className = '' }) {
  return (
    <span className={`pt-plate ${partner.image ? '' : 'is-letters'} ${className}`} aria-hidden="true">
      {partner.image ? <img src={partner.image} alt="" draggable={false} /> : <b>{initials(partner.name)}</b>}
    </span>
  );
}

/**
 * The knight: where it stands, the square it last left, and `ride(to)`, which jumps there by legal
 * moves. A new ride starts from wherever the knight is.
 */
function useKnight(home, size) {
  const [stand, setStand] = useState({ at: home, from: null, hops: 0 });
  const at = useRef(home), timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const ride = useCallback(to => {
    clearTimeout(timer.current);
    const path = knightPath(at.current, to, size);
    const step = () => {
      if (!path.length) return;
      const from = at.current;
      at.current = calm() ? path.splice(0).at(-1) : path.shift();
      setStand(old => ({ at: at.current, from, hops: old.hops + 1 }));
      timer.current = setTimeout(step, HOP + 30);
    };
    step();
  }, [size]);
  return [stand, ride];
}

function Board({ partners, board, active, stand, onPick }) {
  const { size, squares } = board;
  const onSquare = new Map(squares.map((square, index) => [square, index]));
  const knight = placeOf(stand.at, size);
  return (
    <div className="pt-board" dir="ltr" style={{ '--n': size }}>
      <div className="pt-squares">
        {Array.from({ length: size * size }, (_, i) => {
          const col = i % size, row = Math.floor(i / size);
          const square = String.fromCharCode(97 + col) + (size - row);
          const index = onSquare.get(square);
          const marks = `pt-square ${(col + size - row) % 2 ? 'is-dark' : 'is-light'} ${square === stand.at || square === stand.from ? 'is-move' : ''}`;
          const labels = <>
            {col === 0 && <i className="pt-rank" aria-hidden="true">{size - row}</i>}
            {row === size - 1 && <i className="pt-file" aria-hidden="true">{square[0]}</i>}
          </>;
          if (index === undefined) return <span key={square} className={marks}>{labels}</span>;
          return (
            <button key={square} type="button" className={`${marks} is-taken ${square === stand.at ? 'is-under' : ''}`} aria-pressed={index === active}
              aria-label={`${partners[index].name}, ${square}`} title={partners[index].name} onClick={() => onPick(index)}>
              {labels}<Plate partner={partners[index]} />
            </button>
          );
        })}
      </div>
      <span className="pt-knight" style={{ transform: `translate(${knight.col * 100}%, ${knight.row * 100}%)`, transitionDuration: `${HOP}ms` }}>
        <span key={stand.hops} className={stand.hops ? 'is-hopping' : ''} style={{ animationDuration: `${HOP}ms` }}><Knight /></span>
      </span>
    </div>
  );
}

function Tour({ partners, language }) {
  const board = useMemo(() => boardFor(partners.length), [partners.length]);
  const [active, setActive] = useState(0);
  const [stand, ride] = useKnight(board.home, board.size);
  const stage = useRef(null), card = useRef(null), opening = useRef(0);
  const partner = partners[active];
  const about = (language === 'ar' && partner.infoAr) || partner.info || partner.infoAr;

  // The page opens with one move: the knight leaves the middle for the first partner.
  useEffect(() => {
    opening.current = setTimeout(() => ride(board.squares[0]), calm() ? 0 : 650);
    return () => clearTimeout(opening.current);
  }, [board, ride]);

  const pick = (index, from) => {
    clearTimeout(opening.current);
    setActive(index);
    ride(board.squares[index]);
    const behavior = calm() ? 'auto' : 'smooth';
    if (from === 'list') stage.current?.scrollIntoView({ block: 'start', behavior });
    else if (from === 'board') card.current?.scrollIntoView({ block: 'nearest', behavior });
  };
  const step = by => pick((active + by + partners.length) % partners.length);

  return (
    <>
      <div className="pt-stage" ref={stage}>
        <Board partners={partners} board={board} active={active} stand={stand} onPick={index => pick(index, 'board')} />
        <section className="pt-card" aria-label={partner.name}>
          <div key={partner.id} className="pt-card-body" aria-live="polite">
            <Plate partner={partner} className="is-large" />
            <h2 ref={card} dir="auto">{partner.name}</h2>
            {about && <p dir="auto">{about}</p>}
            {partner.link && (
              <a className="btn btn-primary btn-lg" href={partner.link} target="_blank" rel="noopener noreferrer">
                {t('Visit website')} <ArrowUpRight className="flip-rtl" size={17} aria-hidden="true" /><span className="sr-only">{t('(opens in a new tab)')}</span>
              </a>
            )}
          </div>
          {partners.length > 1 && (
            <div className="pt-steps">
              <button type="button" className="btn" onClick={() => step(-1)}><ChevronLeft className="flip-rtl" size={17} aria-hidden="true" /> {t('Previous partner')}</button>
              <button type="button" className="btn" onClick={() => step(1)}>{t('Next partner')} <ChevronRight className="flip-rtl" size={17} aria-hidden="true" /></button>
            </div>
          )}
        </section>
      </div>
      {partners.length > 1 && (
        <section className="pt-index">
          <h2>{t('Everyone on the board')}</h2>
          <ul>
            {partners.map((item, index) => (
              <li key={item.id}>
                <button type="button" className={index === active ? 'is-on' : ''} aria-pressed={index === active} onClick={() => pick(index, 'list')}>
                  <span className="pt-where" dir="ltr">{board.squares[index]}</span><span dir="auto">{item.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** Our partners: a knight's tour of a chessboard with one partner on each square. */
export default function PartnersPage({ language }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = () => { setError(''); api('/api/partners').then(setData).catch(e => setError(e.message)); };
  useEffect(load, []);
  if (error) return <div className="page"><EmptyState page glyph="♞" title={t('The partners could not be loaded')} action={<button className="btn" onClick={load}>{t('Try again')}</button>}>{error}</EmptyState></div>;
  if (!data) return <div className="page loading" aria-busy="true"><span className="spinner" /></div>;
  return (
    <div className="page pt-page">
      {!data.visible && <p className="callout callout-hint pt-hidden"><EyeOff size={16} aria-hidden="true" /> {t('Only admins can see this page. To show it to everyone, open Studio, then Site settings, then Partners.')}</p>}
      <header className="pt-head">
        <h1>{t('Our partners')}</h1>
        <p>{t('The people and organizations that work with Chess Arena. Pick a square and the knight will jump there.')}</p>
      </header>
      {data.items.length
        ? <Tour key={data.items.length} partners={data.items} language={language} />
        : <EmptyState glyph="♞" title={t('No partners on the board yet')}>{t('Partners will appear here as soon as they are added.')}</EmptyState>}
    </div>
  );
}
