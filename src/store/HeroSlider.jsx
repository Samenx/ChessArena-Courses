import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { inAppClick } from '../app/Nav.jsx';
import { pathFor } from '../app/routes.js';
import { t } from '../i18n.js';
import { InlineText } from '../ui/Prose.jsx';
import HeroAction from './HeroAction.jsx';
import puzzles from '../assets/hero/puzzles.webp';
import puzzlesSmall from '../assets/hero/puzzles-s.webp';
import elodle from '../assets/hero/elodle.webp';
import elodleSmall from '../assets/hero/elodle-s.webp';
import evaluate from '../assets/hero/evaluate.webp';
import evaluateSmall from '../assets/hero/evaluate-s.webp';
import bots from '../assets/hero/bots.webp';
import botsSmall from '../assets/hero/bots-s.webp';
import courses from '../assets/hero/courses.webp';
import coursesSmall from '../assets/hero/courses-s.webp';
import events from '../assets/hero/events.webp';
import eventsSmall from '../assets/hero/events-s.webp';
import teach from '../assets/hero/teach.webp';
import teachSmall from '../assets/hero/teach-s.webp';
import king from '../assets/hero/piece-king.webp';
import queen from '../assets/hero/piece-queen.webp';
import bishop from '../assets/hero/piece-bishop.webp';
import rook from '../assets/hero/piece-rook.webp';
import pawn from '../assets/hero/piece-pawn.webp';

/** The colours around each picture, taken from the picture itself: the whole hero becomes its room. */
const AIR = {
  puzzleHome: 'linear-gradient(180deg, #1c2036 0%, #262840 46%, #5c4a3e 78%, #3d322d 100%)',
  guess: 'radial-gradient(ellipse 90% 100% at 45% 40%, #5c1c0f 0%, #35100a 55%, #1c0907 100%)',
  evaluate: 'linear-gradient(180deg, #0c1424 0%, #1a2238 34%, #6a4134 52%, #2f2530 74%, #1b1720 100%)',
  bots: 'linear-gradient(100deg, #223128 0%, #1a2620 50%, #101713 100%)',
  store: 'radial-gradient(ellipse 80% 90% at 40% 35%, #1b3b3d 0%, #11282b 52%, #0d1516 100%)',
  events: 'linear-gradient(100deg, #4a2c66 0%, #37285c 48%, #1f2450 100%)',
  teach: 'radial-gradient(ellipse 80% 90% at 42% 25%, #8a4708 0%, #4d2506 48%, #1f0f05 100%)',
};

/**
 * Pieces that drift, barely visible, in the dark behind the picture: [picture, x %, y %, height px, turn, seconds, strength].
 * They are small ready-made pictures moved by CSS, so the browser spends next to nothing on them.
 */
const DRIFT = [
  [king, 79, 24, 330, -9, 34, 1], [queen, 63, 4, 190, 14, 27, 0.7], [rook, 92, 60, 210, 17, 31, 0.8], [bishop, 91, 5, 170, -16, 29, 0.75],
  [pawn, 69, 62, 130, 22, 23, 0.7], [pawn, 74, 10, 84, -24, 26, 0.45], [bishop, 60, 40, 96, 20, 33, 0.4],
];

/** `t` runs when drawn, so the words follow the language. The bots slide carries the site's own headline. */
const SLIDES = [
  { view: 'puzzleHome', name: 'Puzzles', line: 'From pawn to queen, one puzzle at a time.', action: 'Solve a puzzle', image: puzzles, small: puzzlesSmall },
  { view: 'guess', name: 'Elodle', line: 'How strong is this player, really?', action: 'Guess today’s Elo', image: elodle, small: elodleSmall },
  { view: 'evaluate', name: 'Evaluate', line: 'Find the quiet move a master would play.', action: 'Evaluate today’s position', image: evaluate, small: evaluateSmall },
  { view: 'bots', name: 'Bots', line: 'Play the player, not the engine.', action: 'Make a bot', image: bots, small: botsSmall },
  { view: 'store', name: 'Courses', line: 'Books you play, not just read.', action: 'Open a book', image: courses, small: coursesSmall },
  { view: 'events', name: 'Events', line: 'Take your seat at the next tournament.', action: 'Find a tournament', image: events, small: eventsSmall },
  { view: 'teach', name: 'Teach', line: 'Explain it once. Teach everyone.', action: 'Start teaching', image: teach, small: teachSmall },
];
const SECONDS = 7;
const COLS = 8;
const ROWS = 6;
const TILES = Array.from({ length: COLS * ROWS }, (_, i) => ({ x: i % COLS, y: Math.floor(i / COLS) }));
const TURN = 1150; // the last tile has landed (see .hsl-tile)

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
/** The phone gets the small file; the squares reuse whichever file the browser picked. */
const sources = slide => ({ src: slide.image, srcSet: `${slide.small} 720w, ${slide.image} 1280w`, sizes: '(max-width: 860px) 100vw, 60vw' });

/**
 * The home hero as one scene: the slider's picture melts into the hero, the hero takes its colours, and
 * faint pieces drift in the dark behind it.
 */
export default function HeroShow({ headline, follow, animate = true }) {
  const [index, setIndex] = useState(0);
  const air = useRef(null);
  const [asleep, setAsleep] = useState(false); // scrolled out of sight: nothing moves
  useEffect(() => {
    const io = new IntersectionObserver(([entry]) => setAsleep(!entry.isIntersecting));
    io.observe(air.current);
    return () => io.disconnect();
  }, []);
  return (
    <>
      <div ref={air} className={`show-air ${asleep || !animate ? 'is-still' : ''}`} aria-hidden="true">
        {SLIDES.map((slide, i) => <span key={slide.view} className={i === index ? 'is-on' : ''} style={{ background: AIR[slide.view] }} />)}
        {DRIFT.map(([image, x, y, size, turn, seconds, strength], i) => (
          <i key={i} style={{ left: `${x}%`, top: `${y}%`, width: size * 0.8, height: size, opacity: strength * 0.1, '--turn': `${turn}deg`, '--far': `${i % 2 ? -16 : 16}px`, animationDuration: `${seconds}s`, animationDelay: `${-i * 7}s`, backgroundImage: `url("${image}")` }} />
        ))}
      </div>
      <HeroSlider headline={headline} follow={follow} index={index} setIndex={setIndex} asleep={asleep} />
    </>
  );
}

/**
 * One picture per feature. A new picture arrives square by square, like a board being laid.
 * `headline` is the hero's own headline from Site settings.
 */
function HeroSlider({ headline, follow, index, setIndex, asleep }) {
  const [from, setFrom] = useState(null); // the slide being replaced, while the squares land
  const [laying, setLaying] = useState(false); // the new picture comes square by square
  const [near, setNear] = useState(false); // the next picture loads once this one is on screen
  const [stopped, setStopped] = useState(reducedMotion);
  const [used, setUsed] = useState(false); // someone is using the slider: fetch every picture
  const frame = useRef(null);
  const fit = useRef({});
  const pictures = useRef([]);
  const swipe = useRef(null);
  const tabs = useRef([]);
  const slide = SLIDES[index];
  const running = near && !stopped && !asleep;
  const next = (index + 1) % SLIDES.length;

  const arrived = i => pictures.current[i]?.complete && pictures.current[i].naturalWidth;
  const show = wanted => {
    const to = (wanted + SLIDES.length) % SLIDES.length;
    if (to === index) return;
    const ready = arrived(to);
    // the squares show the picture at exactly the size and place the <img> has (object-fit: cover, from the top)
    const { clientWidth: w, clientHeight: h } = frame.current;
    const scale = Math.max(w / 4, h / 3);
    fit.current = { w, h, size: `${scale * 4}px ${scale * 3}px`, left: (w - scale * 4) / 2 };
    setLaying(Boolean(ready) && !reducedMotion());
    setFrom(ready && reducedMotion() ? null : index); // a picture still on its way: the old one stays until it is here
    setIndex(to);
  };
  useEffect(() => {
    if (from === null || !laying) return undefined;
    const id = setTimeout(() => setFrom(null), TURN);
    return () => clearTimeout(id);
  }, [from, index, laying]);
  const onKey = event => {
    const rtl = document.documentElement.dir === 'rtl' ? -1 : 1;
    const step = { ArrowRight: rtl, ArrowLeft: -rtl }[event.key];
    if (!step) return;
    event.preventDefault();
    const to = (index + step + SLIDES.length) % SLIDES.length;
    show(to);
    tabs.current[to]?.focus();
  };
  const onUp = event => {
    const start = swipe.current;
    swipe.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(event.clientY - start.y)) return;
    swipe.done = true;
    show(index + (dx < 0 ? 1 : -1) * (document.documentElement.dir === 'rtl' ? -1 : 1));
  };
  const open = event => {
    if (swipe.done) { swipe.done = false; event.preventDefault(); return; } // the end of a swipe is not a click
    inAppClick(event, () => follow(slide.view));
  };
  const href = pathFor({ view: slide.view });
  const line = slide.view === 'bots' && headline ? headline : t(slide.line);

  return (
    <div
      className={`hero-copy hsl ${running ? '' : 'is-held'}`} role="group" aria-roledescription="carousel" aria-label={t('What you can do here')}
      onPointerEnter={() => setUsed(true)} onFocus={() => setUsed(true)}
    >
      <h1 className="sr-only">{headline || t('Play the player, not the engine.')}</h1>
      <div className="hsl-frame">
        <a
          ref={frame} className="hsl-pictures" href={href} tabIndex={-1} aria-hidden="true" draggable={false} onClick={open}
          onPointerDown={event => { swipe.done = false; swipe.current = { x: event.clientX, y: event.clientY }; }} onPointerUp={onUp} onPointerCancel={() => { swipe.current = null; }}
        >
          {SLIDES.map((item, i) => (i === index || i === from || (near && (i === next || used))) && (
            <img
              key={item.view} ref={node => { pictures.current[i] = node; }} {...sources(item)} alt="" width="1280" height="960" draggable={false} decoding="async" fetchpriority={i === 0 ? 'high' : 'low'}
              className={i === from ? 'is-from' : i === index ? (from === null ? 'is-on' : 'is-next') : ''} onLoad={() => { setNear(true); if (i === index) setFrom(null); }}
            />
          ))}
          {from !== null && laying && (
            <span className="hsl-tiles" key={index}>
              {TILES.map(({ x, y }) => (
                <span key={`${x}-${y}`} className="hsl-tile" style={{ '--x': x, '--y': y, '--late': (x + y) % 2, backgroundSize: fit.current.size, backgroundPosition: `${fit.current.left - (x * fit.current.w) / COLS}px ${-(y * fit.current.h) / ROWS}px`, backgroundImage: `url("${pictures.current[index]?.currentSrc || slide.image}")` }} />
              ))}
            </span>
          )}
        </a>
      </div>
      <div className="hsl-words" key={index} id="hsl-words" role="tabpanel" aria-labelledby={`hsl-tab-${index}`}>
        <h2 dir="auto"><InlineText text={line} /></h2>
        <HeroAction view={slide.view} label={t(slide.action)} href={href} onClick={event => inAppClick(event, () => follow(slide.view))} />
      </div>
      <div className={`hsl-tabs ${stopped ? 'is-stopped' : ''}`} role="tablist" aria-label={t('What you can do here')} onKeyDown={onKey} style={{ '--seconds': `${SECONDS}s` }}>
        {SLIDES.map((item, i) => (
          <button
            key={item.view} type="button" role="tab" id={`hsl-tab-${i}`} ref={node => { tabs.current[i] = node; }}
            onAnimationEnd={event => { if (i === index && event.animationName === 'hsl-fill') show(index + 1); }}
            aria-selected={i === index} aria-controls="hsl-words" tabIndex={i === index ? 0 : -1} onClick={() => show(i)}
          >{t(item.name)}</button>
        ))}
      </div>
      <button type="button" className="hsl-pause" onClick={() => setStopped(!stopped)} aria-label={stopped ? t('Play the slides') : t('Pause the slides')}>
        {stopped ? <Play size={15} /> : <Pause size={15} />}
      </button>
    </div>
  );
}
