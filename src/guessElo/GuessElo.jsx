import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Crown, Minus, Pause, Play, Plus, RefreshCw, Repeat2, Share2 } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { t } from '../i18n.js';
import Board from '../ui/Board.jsx';
import { playCompleteSound, playCorrectSound, playMissSound, playTickSound } from '../ui/sound.js';
import { goodMoment } from '../app/moments.js';
import { formatMoney } from '../commerce/money.js';
import { cheapestPass, playPriceLabel, usePlay } from '../commerce/playBilling.js';
import SubscribeDialog from '../bots/SubscribeDialog.jsx';
import { BANDS, GUESS_MAX, GUESS_MIN, GUESS_STEP, VERDICT_TEXT, clockOf, secondsToMidnight } from './core.js';

/*
 * Elodle, the daily Guess the Elo game. A real game replays on the board with both players hidden; the player steps through it,
 * sets a rating for each side on the rating ruler, then reveals. The answer's pin travels along the same
 * ruler from the guess to the true rating (the page's one orchestrated motion), with ticks as it goes.
 */

const START = 1500;
const MIN_WATCH = 10; // half-moves to watch before the reveal opens
const AUTOPLAY_MS = 850;
const REVEAL_MS = 1300;
const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const language = () => (document.documentElement.lang === 'ar' ? 'ar' : 'en');
const num = n => String(n); // Western digits, like the rest of the app and chess notation
const clamp = n => Math.min(GUESS_MAX, Math.max(GUESS_MIN, n));
const percent = n => ((clamp(n) - GUESS_MIN) / (GUESS_MAX - GUESS_MIN)) * 100;

const LEVEL_NAMES = { beginner: 'Beginner', novice: 'Novice', club: 'Club player', advanced: 'Advanced', expert: 'Expert', master: 'Master' };
const levelOf = rating => (BANDS.slice().reverse().find(b => rating >= b.min) || BANDS[0]).id;

function clockText(game) {
  const clock = clockOf(game.timeControl);
  const blitz = game.timeClass === 'blitz';
  if (!clock) return blitz ? t('Blitz') : t('Rapid');
  const value = `${num(clock.base)}+${num(clock.increment)}`;
  return blitz ? t('Blitz {clock}', { clock: value }) : t('Rapid {clock}', { clock: value });
}

function endingText(game) {
  const white = game.result === '1-0';
  switch (game.result === '1/2-1/2' ? game.termination : `${white ? 'w' : 'b'}:${game.termination}`) {
    case 'w:checkmated': return t('White won by checkmate');
    case 'b:checkmated': return t('Black won by checkmate');
    case 'w:resigned': return t('White won by resignation');
    case 'b:resigned': return t('Black won by resignation');
    case 'w:timeout': return t('White won on time');
    case 'b:timeout': return t('Black won on time');
    case 'agreed': return t('Draw by agreement');
    case 'repetition': return t('Draw by repetition');
    case 'stalemate': return t('Draw by stalemate');
    case 'insufficient': return t('Draw: not enough material to mate');
    case '50move': return t('Draw by the 50-move rule');
    case 'timevsinsufficient': return t('Draw: time ran out, but no mate was possible');
    default: return game.result === '1/2-1/2' ? t('Draw') : white ? t('White won') : t('Black won');
  }
}

/** Positions after each half-move: [{ fen, from, to }] with the start first. */
function framesOf(moves) {
  const chess = new Chess();
  const frames = [{ fen: chess.fen(), last: null }];
  for (const san of moves || []) {
    let move;
    try { move = chess.move(san); } catch { break; }
    frames.push({ fen: chess.fen(), last: [move.from, move.to], san: move.san });
  }
  return frames;
}

const square = miss => (miss <= 50 ? '🟩' : miss <= 150 ? '🟨' : miss <= 300 ? '🟧' : '🟥');
/** The result as text to paste anywhere, Wordle style: no spoilers, just how close each guess was. */
export function shareText(game, result, link) {
  const head = game.daily ? t('Elodle #{n}: {score}/200', { n: game.number, score: result.score }) : t('Elodle extra game: {score}/200', { score: result.score });
  const line = (mark, side) => `${mark} ${square(Math.abs(result.guess[side] - result.truth[side]))} ${t('{n} off', { n: Math.abs(result.guess[side] - result.truth[side]) })}`;
  return [`${head} ♟`, line('⬜', 'white'), line('⬛', 'black'), link].join('\n');
}

function useCountdown() {
  const [left, setLeft] = useState(() => secondsToMidnight());
  useEffect(() => {
    const id = setInterval(() => setLeft(secondsToMidnight()), 30_000);
    return () => clearInterval(id);
  }, []);
  const h = Math.floor(left / 3600), m = Math.max(1, Math.ceil((left % 3600) / 60));
  return h > 0 ? t('{h} h {m} min', { h: num(h), m: num(m === 60 ? 59 : m) }) : t('{m} min', { m: num(m) });
}

/** A rating set on the ruler: the big number, a −/+ step, and the slider with the level bands behind it. */
function RatingRuler({ side, value, onChange, reveal, shown, locked }) {
  const id = `gte-${side}`;
  const label = side === 'white' ? t('White') : t('Black');
  const level = t(LEVEL_NAMES[levelOf(locked ? (reveal?.truth ?? value) : value)]);
  const step = delta => onChange(clamp(value + delta));
  const miss = reveal ? Math.abs(reveal.guess - reveal.truth) : 0;
  const tone = reveal && shown === reveal.truth ? (miss <= 50 ? 'good' : miss <= 150 ? 'near' : miss <= 300 ? 'mid' : 'far') : '';
  const from = Math.min(percent(value), percent(shown ?? value)), to = Math.max(percent(value), percent(shown ?? value));
  return (
    <div className={`gte-ruler is-${side} ${locked ? 'is-locked' : ''} ${tone ? `is-${tone}` : ''}`}>
      <div className="gte-ruler-head">
        <label htmlFor={id} className="gte-side"><span className={`gte-swatch is-${side}`} aria-hidden="true" />{label}</label>
        <div className="gte-value" dir="ltr">
          {!locked && <button type="button" className="gte-step" onClick={() => step(-GUESS_STEP)} disabled={value <= GUESS_MIN} aria-label={t('Lower {side} by {n}', { side: label, n: GUESS_STEP })}><Minus size={18} /></button>}
          <output htmlFor={id} className="gte-number" aria-live="off"><bdi>{num(locked && shown != null ? shown : value)}</bdi></output>
          {!locked && <button type="button" className="gte-step" onClick={() => step(GUESS_STEP)} disabled={value >= GUESS_MAX} aria-label={t('Raise {side} by {n}', { side: label, n: GUESS_STEP })}><Plus size={18} /></button>}
        </div>
      </div>
      <div className="gte-track" dir="ltr">
        <div className="gte-bands" aria-hidden="true">
          {BANDS.map(b => <span key={b.id} style={{ left: `${percent(Math.max(b.min, GUESS_MIN))}%`, width: `${percent(Math.min(b.max + 1, GUESS_MAX)) - percent(Math.max(b.min, GUESS_MIN))}%` }} />)}
        </div>
        {locked && <span className="gte-gap" aria-hidden="true" style={{ left: `${from}%`, width: `${to - from}%` }} />}
        <input
          id={id} type="range" min={GUESS_MIN} max={GUESS_MAX} step={GUESS_STEP} value={value} disabled={locked}
          onChange={e => onChange(Number(e.target.value))}
          aria-valuetext={`${value}, ${t(LEVEL_NAMES[levelOf(value)])}`}
        />
        {locked && shown != null && <span className="gte-pin" aria-hidden="true" style={{ left: `${percent(shown)}%` }} />}
      </div>
      <div className="gte-ruler-foot">
        {locked && reveal
          ? <span>{t('You said {guess}', { guess: num(reveal.guess) })}{shown === reveal.truth && <b className="gte-miss">{miss === 0 ? t('exactly right') : t('{n} off', { n: num(miss) })}</b>}</span>
          : <span>{level}</span>}
        <span className="gte-scale" dir="ltr" aria-hidden="true"><bdi>{num(GUESS_MIN)}</bdi><bdi>{num(GUESS_MAX)}</bdi></span>
      </div>
    </div>
  );
}

// The heading's typeface, loaded only on this page: a tall scoreboard face (Arabic: Reem Kufi).
const FONT_URL = 'https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@700;800&family=Reem+Kufi:wght@700&display=swap';
function useHeadingFont() {
  useEffect(() => {
    if (document.querySelector('link[data-gte-font]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONT_URL;
    link.dataset.gteFont = '1';
    document.head.appendChild(link);
  }, []);
}

const RAIL = [3200, 2800, 2400, 2000, 1600, 1200, 800, 400];
/**
 * The page's backdrop, quiet on purpose: a chessboard that fades away down the page, a rating ladder
 * along the side like a club wallchart, and a few question marks drifting slowly. Decoration only.
 */
function Backdrop() {
  return (
    <div className="gte-bg" aria-hidden="true">
      <div className="gte-bg-board" />
      <div className="gte-bg-rail" dir="ltr">
        {RAIL.map(n => <span key={n}><b>{n}</b></span>)}
      </div>
      <span className="gte-bg-q is-a">?</span>
      <span className="gte-bg-q is-b">?</span>
    </div>
  );
}

export default function GuessElo({ user, go, notify, clientId }) {
  useHeadingFont();
  const [data, setData] = useState(null); // the daily response
  const [loadError, setLoadError] = useState('');
  const [game, setGame] = useState(null);
  const [ply, setPly] = useState(0);
  const [watched, setWatched] = useState(0); // furthest half-move seen
  const [playing, setPlaying] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [guess, setGuess] = useState({ white: START, black: START });
  const [result, setResult] = useState(null);
  const [shown, setShown] = useState(null); // the travelling pins: { white, black }
  const [busy, setBusy] = useState(false);
  const [access, setAccess] = useState(null);
  const [stats, setStats] = useState(null);
  const [nextError, setNextError] = useState('');
  const [settings, setSettings] = useState(null);
  const [subscribe, setSubscribe] = useState(false);
  const play = usePlay();
  const countdown = useCountdown();
  const sheet = useRef(null);
  const resultRef = useRef(null);

  const frames = useMemo(() => framesOf(game?.moves), [game]);
  const last = frames.length - 1;
  const canReveal = watched >= Math.min(MIN_WATCH, last);

  const startGame = useCallback((g, played = null) => {
    setGame(g);
    setResult(played);
    setShown(played ? played.truth : null);
    setGuess(played ? played.guess : { white: START, black: START });
    const end = g ? (g.moves?.length || 0) : 0;
    setPly(played ? end : 0);
    setWatched(played ? end : 0);
    setPlaying(false);
    setNextError('');
  }, []);

  const load = useCallback(() => {
    setLoadError('');
    api(`/api/guess-elo/daily?clientId=${enc(clientId || '')}`)
      .then(d => { setData(d); setAccess(d.access); setStats(d.stats); startGame(d.game, d.played); })
      .catch(e => setLoadError(e.message));
  }, [clientId, startGame]);
  useEffect(load, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // still being prepared: look again shortly
  useEffect(() => {
    if (!data?.preparing) return undefined;
    const id = setTimeout(load, 20_000);
    return () => clearTimeout(id);
  }, [data, load]);

  const goTo = useCallback(n => {
    const next = Math.max(0, Math.min(last, n));
    setPly(next);
    setWatched(w => Math.max(w, next));
  }, [last]);

  // autoplay, one half-move at a time, stopping at the end
  useEffect(() => {
    if (!playing) return undefined;
    if (ply >= last) { setPlaying(false); return undefined; }
    const id = setTimeout(() => goTo(ply + 1), AUTOPLAY_MS);
    return () => clearTimeout(id);
  }, [playing, ply, last, goTo]);

  // keyboard: arrows step, Home/End jump, space plays (not while a slider or button has focus)
  useEffect(() => {
    const onKey = e => {
      if (!game || e.altKey || e.ctrlKey || e.metaKey) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      const rtl = document.documentElement.dir === 'rtl';
      if (e.key === 'ArrowRight') { e.preventDefault(); setPlaying(false); goTo(ply + (rtl ? -1 : 1)); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); setPlaying(false); goTo(ply + (rtl ? 1 : -1)); }
      else if (e.key === 'Home') { e.preventDefault(); setPlaying(false); goTo(0); }
      else if (e.key === 'End') { e.preventDefault(); setPlaying(false); goTo(last); }
      else if (e.key === ' ' && tag !== 'BUTTON') { e.preventDefault(); setPlaying(p => !p); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [game, ply, last, goTo]);

  // keep the current move in view on the scoresheet strip
  useEffect(() => {
    const box = sheet.current;
    const el = box?.querySelector('.is-current');
    if (!box) return;
    if (!el) { box.scrollTo({ left: 0 }); return; }
    const r = el.getBoundingClientRect(), p = box.getBoundingClientRect();
    box.scrollTo({ left: box.scrollLeft + (r.left - p.left) - p.width / 2 + r.width / 2, behavior: reduceMotion() ? 'auto' : 'smooth' });
  }, [ply]);

  /** The reveal: both pins travel from the guess to the truth, ticking, then the verdict lands. */
  const runReveal = answer => {
    const finish = () => {
      setShown(answer.truth);
      if (answer.score >= 180) playCompleteSound();
      else if (answer.verdict === 'spot_on' || answer.verdict === 'close') playCorrectSound({ delay: 0.02 });
      else if (answer.verdict === 'far_off') playMissSound();
      if (answer.verdict === 'spot_on' || answer.verdict === 'close') goodMoment('guess');
      requestAnimationFrame(() => resultRef.current?.focus({ preventScroll: true }));
      resultRef.current?.scrollIntoView?.({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' });
    };
    if (reduceMotion()) { finish(); return; }
    const begin = performance.now();
    let lastTick = 0;
    const frame = now => {
      const p = Math.min(1, (now - begin) / REVEAL_MS);
      const e = 1 - Math.pow(1 - p, 4); // ease-out quart
      const at = (from, to) => Math.round(from + (to - from) * e);
      setShown({ white: at(answer.guess.white, answer.truth.white), black: at(answer.guess.black, answer.truth.black) });
      // ticks slow down with the pins, like a counter settling
      if (now - lastTick > 55 + 140 * e && p < 1) { lastTick = now; playTickSound({ pitch: e }); }
      if (p < 1) requestAnimationFrame(frame);
      else finish();
    };
    requestAnimationFrame(frame);
  };

  const submit = async () => {
    if (!game || busy || !canReveal) return;
    setBusy(true);
    setPlaying(false);
    try {
      const answer = await api(`/api/guess-elo/${enc(game.id)}/guess`, { method: 'POST', body: { white: guess.white, black: guess.black, clientId } });
      setResult(answer);
      setGuess(answer.guess);
      if (answer.access) setAccess(answer.access);
      if (answer.stats !== undefined) setStats(answer.stats);
      setPly(last);
      setWatched(last);
      setShown(answer.guess);
      runReveal(answer);
    } catch (e) {
      if (e.status === 402) openSubscribe();
      else notify(e.message);
    } finally {
      setBusy(false);
    }
  };

  const next = async () => {
    setBusy(true);
    setNextError('');
    try {
      const d = await api('/api/guess-elo/next', { method: 'POST' });
      if (d.access) setAccess(d.access);
      startGame(d.game);
      window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' });
    } catch (e) {
      if (e.data?.access) setAccess(e.data.access);
      if (e.status === 402) openSubscribe();
      else setNextError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    const text = shareText(game, result, `${window.location.origin}/elodle`);
    try { fetch('/api/events', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'elodle_share', clientId }), keepalive: true }).catch(() => {}); } catch { /* counting is optional */ }
    if (navigator.share) {
      try { await navigator.share({ text }); return; } catch (e) { if (e?.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(text); notify(t('Copied. Paste it in any chat.')); } catch { notify(t('Could not copy the result.')); }
  };

  const openSubscribe = () => {
    if (!user) { go('signin'); return; }
    if (settings) { setSubscribe(true); return; }
    api('/api/bot-settings').then(s => { setSettings(s); setSubscribe(true); }).catch(e => notify(e.message));
  };
  // the price on the offer: from Google Play in the app, else the shortest Pro plan
  useEffect(() => {
    if (result && access && !access.pro && !settings) api('/api/bot-settings').then(setSettings).catch(() => {});
  }, [result, access, settings]);
  const proPrice = (() => {
    if (play.inApp) { const p = cheapestPass('pro', play); return p ? playPriceLabel(p, language()) : ''; }
    const plans = settings?.plans || [];
    const plan = plans.slice().sort((a, b) => a.days - b.days)[0];
    return plan ? formatMoney(plan.price, settings.currency) : '';
  })();

  if (loadError) {
    return (
      <div className="page gte">
        <Backdrop />
        <header className="gte-head"><h1>{t('Elodle')}</h1></header>
        <div className="panel gte-state" role="alert">
          <p>{loadError}</p>
          <button className="btn" onClick={load}><RefreshCw size={16} /> {t('Try again')}</button>
        </div>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="page gte" aria-busy="true">
        <Backdrop />
        {/* the same lines as the loaded page, so nothing moves when the game arrives */}
        <header className="gte-head"><div><h1>{t('Elodle')}</h1><p className="gte-tagline">{t('Guess the Elo of today’s game')}</p><p className="gte-sub"><span>&nbsp;</span><span className="gte-chip">&nbsp;</span></p></div></header>
        <div className="gte-stage"><div className="gte-board-col"><div className="gte-skeleton" /></div><div className="gte-panel-col"><div className="gte-skeleton is-panel" /></div></div>
      </div>
    );
  }
  if (!game) {
    return (
      <div className="page gte">
        <Backdrop />
        <header className="gte-head"><h1>{t('Elodle')}</h1></header>
        <div className="panel gte-state" role="status">
          <p>{t('Today’s game is being picked. It will be here in a minute.')}</p>
          <button className="btn" onClick={load}><RefreshCw size={16} /> {t('Check again')}</button>
        </div>
      </div>
    );
  }

  const frame = frames[ply] || frames[0];
  const sans = frames.slice(1).map(f => f.san);
  const locked = Boolean(result);
  const truth = locked && shown ? shown : null;
  const settled = locked && shown && shown.white === result.truth.white && shown.black === result.truth.black;
  const orientation = flipped ? 'black' : 'white';
  const strip = side => (
    <div className={`gte-player is-${side} ${(ply % 2 === 0 ? 'white' : 'black') === side && ply < last ? 'is-to-move' : ''}`}>
      <span className={`gte-avatar is-${side}`} aria-hidden="true">?</span>
      <span className="gte-player-name">{side === 'white' ? t('White') : t('Black')}</span>
      <span className="gte-player-rating" aria-label={truth ? t('Rating {n}', { n: truth[side] }) : t('Rating hidden')}>
        {truth ? <bdi>{num(truth[side])}</bdi> : <span className="gte-hidden">????</span>}
      </span>
    </div>
  );
  const top = orientation === 'white' ? 'black' : 'white';
  const bottom = orientation === 'white' ? 'white' : 'black';
  const isDaily = game.daily;
  const verdict = result ? t(VERDICT_TEXT[result.verdict]) : '';

  return (
    <div className="page gte">
      <Backdrop />
      <header className="gte-head">
        <div>
          <h1>{t('Elodle')}</h1>
          <p className="gte-tagline">{isDaily ? t('Guess the Elo of today’s game') : t('Guess the Elo of a real game')}</p>
          <p className="gte-sub">
            <span>{isDaily ? t('Daily game {n}', { n: num(game.number || data.number) }) : t('Extra game')}</span>
            <span className="gte-chip">{clockText(game)}</span>
          </p>
        </div>
        {stats?.streak > 0 && <span className="daily-streak is-done">{t('{n}-day streak', { n: num(stats.streak) })}</span>}
      </header>

      <div className="gte-stage">
        <div className="gte-board-col">
          {strip(top)}
          <div className="gte-board">
            <Board fen={frame.fen} lastMove={frame.last} orientation={orientation} movable={false} animation={160} drawable={false}
              label={t('Game position after move {n} of {total}', { n: ply, total: last })} />
          </div>
          {strip(bottom)}

          <div className="gte-controls" dir="ltr">
            <button type="button" className="gte-ctl" onClick={() => { setPlaying(false); goTo(0); }} disabled={ply === 0} aria-label={t('First move')}><ChevronFirst size={20} /></button>
            <button type="button" className="gte-ctl" onClick={() => { setPlaying(false); goTo(ply - 1); }} disabled={ply === 0} aria-label={t('Previous move')}><ChevronLeft size={22} /></button>
            <button type="button" className="gte-ctl is-play" onClick={() => { if (playing) { setPlaying(false); return; } if (ply >= last) goTo(0); setPlaying(true); }} aria-label={playing ? t('Pause') : t('Play the moves')} aria-pressed={playing}>
              {playing ? <Pause size={22} /> : <Play size={22} />}
            </button>
            <button type="button" className="gte-ctl" onClick={() => { setPlaying(false); goTo(ply + 1); }} disabled={ply >= last} aria-label={t('Next move')}><ChevronRight size={22} /></button>
            <button type="button" className="gte-ctl" onClick={() => { setPlaying(false); goTo(last); }} disabled={ply >= last} aria-label={t('Last move')}><ChevronLast size={20} /></button>
            <button type="button" className="gte-ctl is-flip" onClick={() => setFlipped(f => !f)} aria-label={t('Flip the board')} aria-pressed={flipped}><Repeat2 size={18} /></button>
          </div>
          <div className="gte-scrub" dir="ltr">
            <input type="range" min={0} max={last} step={1} value={ply} onChange={e => { setPlaying(false); goTo(Number(e.target.value)); }}
              aria-label={t('Move')} aria-valuetext={t('Move {n} of {total}', { n: ply, total: last })} />
            <span className="gte-count"><bdi>{num(Math.ceil(ply / 2))}</bdi> / <bdi>{num(Math.ceil(last / 2))}</bdi></span>
          </div>
          <ol className="gte-sheet" ref={sheet} dir="ltr" aria-label={t('Moves')}>
            {sans.map((san, i) => (
              <li key={i} className={i === ply - 1 ? 'is-current' : i < ply ? 'is-played' : ''}>
                <button type="button" onClick={() => { setPlaying(false); goTo(i + 1); }} aria-current={i === ply - 1 ? 'step' : undefined}>
                  {i % 2 === 0 && <span className="gte-n">{i / 2 + 1}.</span>}{san}
                </button>
              </li>
            ))}
          </ol>
          {ply === last && <p className="gte-ending" role="status">{endingText(game)}</p>}
        </div>

        <div className="gte-panel-col">
          <section className={`panel gte-guess ${locked ? 'is-locked' : ''}`} aria-labelledby="gte-guess-title">
            <h2 id="gte-guess-title">{locked ? t('The ratings') : t('How strong are they?')}</h2>
            {!locked && <p className="muted small">{t('Watch the game, then set a rating for each player.')}</p>}
            <RatingRuler side="white" value={guess.white} onChange={v => setGuess(g => ({ ...g, white: v }))} locked={locked}
              shown={truth?.white} reveal={result ? { guess: result.guess.white, truth: result.truth.white } : null} />
            <RatingRuler side="black" value={guess.black} onChange={v => setGuess(g => ({ ...g, black: v }))} locked={locked}
              shown={truth?.black} reveal={result ? { guess: result.guess.black, truth: result.truth.black } : null} />
            {!locked && (
              <div className="gte-submit">
                <button className="btn btn-primary btn-lg btn-block" onClick={submit} disabled={busy || !canReveal}>{busy ? t('Checking…') : t('Reveal the ratings')}</button>
                <p className="muted small" aria-live="polite">
                  {canReveal
                    ? (watched < last ? t('Tip: the whole game tells you more.') : t('You have seen the whole game.'))
                    : t('Watch {n} more moves to reveal.', { n: num(Math.min(MIN_WATCH, last) - watched) })}
                </p>
              </div>
            )}
          </section>

          {locked && (
            <section className={`panel gte-result is-${result.verdict} ${settled ? 'is-settled' : ''}`} ref={resultRef} tabIndex={-1} aria-live="polite">
              {settled ? <>
                <p className="gte-verdict"><b>{verdict}</b> <span className="gte-score"><bdi>{num(result.score)}</bdi><small> / {num(200)}</small></span></p>
                <p className="gte-level">{t('Their level: {level}', { level: t(LEVEL_NAMES[result.band] || 'Club player') })}</p>
                {result.crowd?.players > 1 && (
                  <p className="muted small">{t('{n} players guessed this game. On average they said White {white}, Black {black}.', { n: num(result.crowd.players), white: num(result.crowd.white), black: num(result.crowd.black) })}</p>
                )}
                {stats && <p className="muted small">{t('Your games: {played}. Average score: {average}.', { played: num(stats.played), average: num(stats.average) })}</p>}
              </> : <p className="gte-verdict is-pending">{t('Checking the ratings…')}</p>}
            </section>
          )}

          {locked && settled && (
            <section className="gte-after">
              <button className="btn btn-lg btn-block gte-share" onClick={share}><Share2 size={17} aria-hidden="true" /> {t('Share your result')}</button>
              {access?.pro ? (
                <>
                  <button className="btn btn-primary btn-lg btn-block" onClick={next} disabled={busy || access.extraLeft <= 0}>{busy ? t('Finding a game…') : t('Next game')}</button>
                  {nextError ? <p className="callout small" role="alert">{nextError}</p>
                    : <p className="muted small">{access.extraLeft > 0 ? t('Any level, from beginners to grandmasters.') : t('That is 60 games in a day. More open in a few hours.')}</p>}
                </>
              ) : (
                <div className="panel gte-offer">
                  <h3><Crown size={18} aria-hidden="true" /> {t('Want another game?')}</h3>
                  <p>{t('Your free game for today is done. Pro gives you as many games as you like, at every level from beginner to grandmaster.')}</p>
                  <button className="btn btn-primary btn-block" onClick={openSubscribe}>
                    {!user ? t('Sign in to get Pro') : proPrice ? t('Get Pro, from {price}', { price: proPrice }) : t('Get Pro')}
                  </button>
                  {!user && <p className="muted small">{t('Signing in also keeps your score and streak.')}</p>}
                </div>
              )}
              {isDaily && <p className="gte-countdown muted small">{t('The next daily game opens in {time}.', { time: countdown })}</p>}
            </section>
          )}
        </div>
      </div>

      {subscribe && settings && (
        <SubscribeDialog settings={settings} initialTier="pro" notify={notify} onClose={() => setSubscribe(false)}
          onSent={d => { setSubscribe(false); notify(d?.activated ? t('Pro is active. Enjoy the games.') : t('Thanks. We will unlock it as soon as the payment is confirmed.')); load(); }} />
      )}
    </div>
  );
}
