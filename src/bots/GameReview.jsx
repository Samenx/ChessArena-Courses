import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { ArrowLeft, Award, BookOpen, ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, ClipboardCopy, Cpu, Download, Equal, Fish, FlipVertical2, Minus, Play, Plus, RotateCcw, Timer } from 'lucide-react';
import Avatar from '../ui/Avatar.jsx';
import { BotCrest } from '../openingbot/identity.jsx';
import { api, enc } from '../app/api.js';
import Board from '../ui/Board.jsx';
import { EmptyState } from '../ui/common.jsx';
import { t, tn } from '../i18n.js';
import { dateLabel } from './format.js';
import { classifyMoves, formatEval, isMate, lineToSan, markInfo, summary, winChance } from './review.js';
import { analyseMoves } from '../botcore/gameAnalysis.js';
import { downloadEngine, engineDownloaded, isMobileDevice, REVIEW_ENGINES, reviewPool } from '../engine/pool.js';
import { loadOpenings, material, openingOf, pgnOf, PlayerBar, resultLine, TIME_ICON, TIME_LABEL, useBoardSize } from './BotGame.jsx';

const ENDED = { line: 'Line complete', checkmate: 'Checkmate', resigned: 'Resignation', stalemate: 'Stalemate', repetition: 'Repetition', insufficient: 'Insufficient material', fifty: '50-move rule' };
const RESULT_ICON = { win: Plus, loss: Minus, draw: Equal };

const statusLabel = g => (g.status === 'active' ? t('In progress') : g.result === 'win' ? t('Win') : g.result === 'loss' ? t('Loss') : t('Draw'));
const statusKey = g => (g.status === 'active' ? 'active' : g.result);

function downloadPgn(game, bot, user) {
  const blob = new Blob([pgnOf(game, bot, user?.name || t('You'))], { type: 'application/x-chess-pgn' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${bot.name.replace(/[^\w-]+/g, '_')}-${String(game.createdAt).slice(0, 10)}.pgn`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/**
 * A list of games with a move-by-move review of any of them. By default the Games tab of one bot (the
 * viewer's games against it). With `source`, any list whose games carry their own `opponent` (a bot, or a
 * book's opening computer) and, for admins, their `player`.
 */
export default function BotGames({ bot = null, user, notify, onContinue, initialOpenId = null, source = null, title = null, empty = null, label = null, filter = null }) {
  const [loaded, setGames] = useState(null);
  const [openings, setOpenings] = useState(null);
  const [openId, setOpenId] = useState(initialOpenId);
  const url = source || `/api/bots/${enc(bot.id)}/games`;
  useEffect(() => { setGames(null); api(url).then(setGames).catch(() => setGames([])); }, [url]);
  const opponentOf = g => g.opponent || bot;
  const playerOf = g => g.player || user;
  useEffect(() => { loadOpenings().then(setOpenings); }, []);

  if (!loaded) return null;
  const opened = loaded.find(g => g.id === openId);
  if (opened) return <Review key={opened.id} othersGame={Boolean(opened.player)} game={opened} bot={opponentOf(opened)} user={playerOf(opened)} opening={openingOf(opened.moves, openings)} openings={openings} notify={notify} onBack={() => setOpenId(null)} />;
  const games = filter ? loaded.filter(filter) : loaded;
  if (!loaded.length && empty) return empty;
  if (!games.length) {
    if (source) return <p className="muted games-none">{t('No games here yet.')}</p>;
    return (
      <EmptyState title={t('No games yet')} action={<button className="btn btn-primary" onClick={onContinue}><Play size={15} /> {t('Play your first game')}</button>}>
        {t('Your games against this bot will appear here. Open any of them to replay it move by move.')}
      </EmptyState>
    );
  }
  const done = games.filter(g => g.status === 'finished');
  const count = r => done.filter(g => g.result === r).length;
  return (
    <section className="games">
      <header className="games-head">
        <h2>{title || tn(games.length, '{n} game', '{n} games')}</h2>
        {done.length > 0 && (
          <p className="games-score">
            <span className="is-win">{t('{n} won', { n: count('win') })}</span>
            <span className="is-draw">{t('{n} drawn', { n: count('draw') })}</span>
            <span className="is-loss">{t('{n} lost', { n: count('loss') })}</span>
          </p>
        )}
      </header>
      <div className="games-table" role="table" aria-label={label || t('Your games against {name}', { name: bot?.name })}>
        <div className="games-cols" role="row">
          <span role="columnheader" className="gc-tc"><span className="sr-only">{t('Game type')}</span></span>
          <span role="columnheader">{t('Players')}</span>
          <span role="columnheader" className="gc-score">{t('Result')}</span>
          <span role="columnheader" className="gc-open">{t('Opening')}</span>
          <span role="columnheader" className="gc-moves">{t('Moves')}</span>
          <span role="columnheader" className="gc-date">{t('Date')}</span>
          <span role="columnheader" className="gc-act"><span className="sr-only">{t('Actions')}</span></span>
        </div>
        {games.map(g => {
          const active = g.status === 'active';
          const key = statusKey(g);
          const Icon = TIME_ICON[g.timeClass] || Timer;
          const ResultIcon = RESULT_ICON[g.result];
          const name = openingOf(g.moves, openings);
          const userScore = active ? '' : g.result === 'win' ? '1' : g.result === 'loss' ? '0' : '½';
          const botScore = active ? '' : g.result === 'win' ? '0' : g.result === 'loss' ? '1' : '½';
          const opp = opponentOf(g), player = playerOf(g);
          const botRating = opp.rating ?? opp.active?.summary?.ratings?.[g.timeClass]?.latest;
          const you = { avatar: player?.avatar, seed: player?.id, name: player?.name || t('You'), rating: null, score: userScore, won: g.result === 'win' };
          const them = { avatar: opp.avatar, seed: opp.id, name: opp.name, rating: botRating, score: botScore, won: g.result === 'loss', crest: opp.kind === 'book' };
          const [white, black] = g.userColor === 'w' ? [you, them] : [them, you];
          const open = () => (active ? onContinue?.(g) : setOpenId(g.id));
          return (
            <div key={g.id} role="row" className={`games-row is-${key}`} tabIndex={0} onClick={open} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } }}
              aria-label={`${statusLabel(g)} · ${name || ''} · ${dateLabel(g.createdAt)}`}>
              <span role="cell" className="gc-tc" title={g.timeClass ? t(`${TIME_LABEL[g.timeClass] || g.timeClass} games`) : undefined}>
                <Icon size={20} aria-hidden="true" />
                <small>{g.timeClass ? t(TIME_LABEL[g.timeClass] || g.timeClass) : ''}</small>
              </span>
              <span role="cell" className="gc-players">
                {[['w', white], ['b', black]].map(([side, p]) => (
                  <span key={side} className={`gc-player ${p.won ? 'is-winner' : ''}`}>
                    {p.crest ? <BotCrest size={22} seal={false} /> : <Avatar avatar={p.avatar} seed={p.seed} size={22} />}
                    <i className={`gc-side is-${side}`} aria-label={side === 'w' ? t('White') : t('Black')} />
                    <b dir="auto">{p.name}</b>
                    {p.rating ? <span className="gc-rating">{p.rating}</span> : null}
                  </span>
                ))}
              </span>
              <span role="cell" className="gc-score">
                <span className="gc-points" aria-hidden={active}><b>{white.score}</b><b>{black.score}</b></span>
                {active
                  ? <span className="gc-badge is-active" title={t('In progress')}><i /></span>
                  : <span className={`gc-badge is-${g.result}`} title={statusLabel(g)} aria-label={statusLabel(g)}>{ResultIcon && <ResultIcon size={13} strokeWidth={3} />}</span>}
              </span>
              <span role="cell" className="gc-open">
                {opp.line ? <b dir="auto">{opp.line}{g.practice?.mastered ? <Award size={13} className="gc-mastered" aria-label={t('Line mastered')} /> : null}</b> : <b dir="ltr">{name || (g.moves.length ? t('Opening') : t('Starting position'))}</b>}
                <small>{active ? t('In progress') : g.ending ? t(ENDED[g.ending] || g.ending) : statusLabel(g)}{g.tier ? <em className={`tier-chip is-${g.tier}`}>{t(TIER_LABEL[g.tier] || 'Fast')}</em> : null}</small>
              </span>
              <span role="cell" className="gc-moves">{Math.ceil(g.moves.length / 2)}</span>
              <span role="cell" className="gc-date">{dateLabel(g.createdAt)}</span>
              <span role="cell" className="gc-act">
                <span className="gc-go">{active ? t('Continue') : t('Review')}<ChevronRight size={15} aria-hidden="true" /></span>
                {g.moves.length > 0 && (
                  <button type="button" className="games-dl" onClick={e => { e.stopPropagation(); downloadPgn(g, opp, player); }} onKeyDown={e => e.stopPropagation()} title={t('Download PGN')} aria-label={t('Download PGN')}><Download size={16} /></button>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

const TIER_LABEL = { fast: 'Fast', deep: 'In-depth', master: 'Master' };
const ENGINE_KEY = 'chessarena-review-engine';
const ENGINE_ORDER = ['sf19-lite', 'sf19'];
const rememberedEngine = () => { try { return localStorage.getItem(ENGINE_KEY) === 'sf19' ? 'sf19' : 'sf19-lite'; } catch { return 'sf19-lite'; } };
/** True when a review made with `next` would be stronger than `saved` (bigger engine, or deeper). */
const strongerThan = (next, saved) => {
  if (!saved) return true;
  const a = ENGINE_ORDER.indexOf(next), b = ENGINE_ORDER.indexOf(saved.engine || 'sf19-lite');
  return a !== b ? a > b : REVIEW_ENGINES[next].depth > saved.depth;
};

/**
 * The engine analysis of a finished game. A saved one opens instantly; otherwise this device analyses
 * the game (all its engines in parallel) with the engine the player chose, and saves the result for
 * next time and other devices. Choosing a stronger engine analyses the game again.
 */
function useAnalysis(game) {
  const [state, setState] = useState({ status: 'loading', progress: 0 });
  const [engine, setEngine] = useState(rememberedEngine);
  const [request, setRequest] = useState(0);
  useEffect(() => {
    if (game.status !== 'finished') { setState({ status: 'unavailable', progress: 0 }); return undefined; }
    const controller = new AbortController();
    const url = `/api/bot-games/${enc(game.id)}/analysis`;
    (async () => {
      const saved = await api(url).catch(() => null);
      if (controller.signal.aborted) return;
      if (saved?.status === 'done' && !strongerThan(engine, saved.analysis)) { setState(saved); return; }
      const spec = REVIEW_ENGINES[engine];
      if (!engineDownloaded(engine)) {
        setState({ status: 'downloading', progress: 0, loaded: 0, total: spec.megabytes * 1048576 });
        await downloadEngine(engine, { signal: controller.signal, onProgress: ({ loaded, total }) => setState({ status: 'downloading', progress: Math.floor((loaded / total) * 100), loaded, total }) });
      }
      setState({ status: 'running', progress: 0, engine });
      const analysis = await analyseMoves(reviewPool(engine), game.moves, { depth: spec.depth, engine, signal: controller.signal, onProgress: progress => setState({ status: 'running', progress, engine }) });
      if (controller.signal.aborted) return;
      setState({ status: 'done', analysis });
      api(url, { method: 'POST', body: { analysis } }).catch(() => { /* shown anyway; saved next time */ });
    })().catch(() => { if (!controller.signal.aborted) setState({ status: 'failed', progress: 0 }); });
    return () => controller.abort();
  }, [game.id, game.status, engine, request]);
  const choose = next => {
    try { localStorage.setItem(ENGINE_KEY, next); } catch { /* private mode */ }
    setEngine(next);
  };
  return { state, engine, choose, retry: () => { setState({ status: 'running', progress: 0 }); setRequest(n => n + 1); } };
}

const megabytes = bytes => Math.round(bytes / 1048576);

/** Which Stockfish reviews the game: quick and light, or the full engine (downloaded once). */
function EnginePicker({ engine, onChoose, state }) {
  const busy = state.status === 'running' || state.status === 'downloading';
  const mobile = isMobileDevice();
  return (
    <div className="engine-pick" role="radiogroup" aria-label={t('Analysis engine')}>
      {Object.entries(REVIEW_ENGINES).map(([key, spec]) => {
        const on = key === engine;
        const hint = key === 'sf19' && !engineDownloaded(key)
          ? (mobile ? t('Downloads {n} MB once · better on Wi-Fi', { n: spec.megabytes }) : t('Downloads {n} MB once', { n: spec.megabytes }))
          : t('Depth {n}', { n: spec.depth });
        return (
          <button key={key} type="button" role="radio" aria-checked={on} className={`engine-pick-option ${on ? 'is-on' : ''}`} disabled={busy && !on} onClick={() => !on && onChoose(key)}>
            <Fish size={15} className="engine-fish" aria-hidden="true" />
            <span className="engine-pick-text"><b dir="ltr">{spec.label}</b><small>{t(spec.note)} · {hint}</small></span>
          </button>
        );
      })}
    </div>
  );
}

const VERDICT = { brilliant: 'is brilliant', great: 'is a great move', best: 'is the best move', excellent: 'is excellent', good: 'is good', book: 'is a book move', inaccuracy: 'is an inaccuracy', mistake: 'is a mistake', blunder: 'is a blunder' };

/** Evaluation bar and Stockfish's two best lines for the position on the board. */
function EngineLines({ state, position, fen, onRetry, verdict, place = 'top' }) {
  if (state.status === 'unavailable') return null;
  if (state.status !== 'done') {
    const failed = state.status === 'failed';
    return (
      <div className={`engine is-waiting is-${place}`} role="status">
        <Cpu size={15} aria-hidden="true" />
        <span>{failed ? t('The analysis could not be made.') : state.status === 'loading' ? t('Loading the analysis…')
          : state.status === 'downloading' ? t('Getting Stockfish 19 · {a} of {b} MB', { a: megabytes(state.loaded || 0), b: megabytes(state.total || 0) })
            : t('Analysing the game… {n}%', { n: state.progress || 0 })}</span>
        {failed ? <button type="button" className="engine-retry" onClick={onRetry}><RotateCcw size={14} /> {t('Try again')}</button>
          : <span className="engine-progress" aria-hidden="true"><i style={{ width: `${state.progress || 0}%` }} /></span>}
      </div>
    );
  }
  return (
    <div className={`engine is-${place}`}>
      {verdict && (
        <p className={`engine-verdict mk-${verdict.mark}`} dir="auto">
          <span className={`engine-score ${(position?.cp ?? 0) >= 0 ? 'is-white' : 'is-black'}`} dir="ltr">{formatEval(position?.cp ?? 0)}</span>
          {verdict.glyph ? <span className={`mv-badge bd-${verdict.mark}`} aria-hidden="true">{verdict.glyph}</span> : verdict.mark === 'book' ? <BookOpen size={15} className="mk-book" aria-hidden="true" /> : null}
          <span><b dir="ltr">{verdict.san}</b> {t(VERDICT[verdict.mark])}</span>
          {verdict.bestSan && <span className="engine-verdict-best">{t('Best was')} <b dir="ltr">{verdict.bestSan}</b></span>}
        </p>
      )}
      {position?.lines?.length > 0 ? (
        <ol className="engine-lines" dir="ltr" aria-label={t('Best engine lines')}>
          {position.lines.map((line, i) => (
            <li key={i}>
              <span className={`engine-score ${line.cp >= 0 ? 'is-white' : 'is-black'}`}>{formatEval(line.cp)}</span>
              <span className="engine-moves">{lineToSan(fen, line.pv).map((m, j) => <span key={j}>{m.prefix && <em>{m.prefix}</em>}{m.san}</span>)}</span>
            </li>
          ))}
        </ol>
      ) : <p className="engine-final">{t('The game is over in this position.')}</p>}
    </div>
  );
}

/**
 * Vertical evaluation bar beside the board: White's share fills from White's side of the board
 * (the bottom unless the board is flipped), with the score written at the leading end.
 */
function EvalBar({ state, cp = 0, whiteAtBottom = true, layout = 'vertical' }) {
  const ready = state.status === 'done';
  const white = ready ? winChance(cp) : 50;
  const text = formatEval(cp);
  // One decimal fits the narrow bar: 0.5, 7.1, M3.
  const short = isMate(cp) ? text.replace(/[−+]/, '') : (Math.abs(cp) / 100).toFixed(1);
  const ahead = cp >= 0 ? 'white' : 'black';
  // The score sits at the end of the side that is ahead, inside its own colour.
  const atBottom = (ahead === 'white') === whiteAtBottom;
  if (layout === 'horizontal') {
    // Above the engine lines on small screens: White fills from the left.
    return (
      <div className={`eval-bar-h ${ready ? '' : 'is-waiting'}`} role="img" aria-label={ready ? t('Evaluation {score}', { score: text }) : t('Loading the analysis…')}>
        <i style={{ width: `${white}%` }} />
        {ready && <b className={`is-${ahead}`} dir="ltr">{text}</b>}
      </div>
    );
  }
  return (
    <div className={`eval-bar ${whiteAtBottom ? '' : 'is-flipped'} ${ready ? '' : 'is-waiting'}`} role="img" aria-label={ready ? t('Evaluation {score}', { score: text }) : t('Loading the analysis…')}>
      <i style={{ height: `${white}%` }} />
      {ready && <b className={`is-${ahead} ${atBottom ? 'at-bottom' : 'at-top'}`} dir="ltr">{short}</b>}
    </div>
  );
}

/** White's winning chances over the game. Click or tap to jump to a move. */
function EvalGraph({ positions, classified, ply, onPick }) {
  const n = positions.length - 1;
  if (n < 1) return null;
  const points = positions.map((p, i) => `${(i / n) * 100},${100 - winChance(p.cp)}`).join(' ');
  const pick = e => {
    const box = e.currentTarget.getBoundingClientRect();
    onPick(Math.round(((e.clientX - box.left) / box.width) * n));
  };
  const flagged = classified.filter(m => m.mark === 'blunder' || m.mark === 'mistake');
  return (
    <div className="eval-graph" onClick={pick} role="img" aria-label={t('Evaluation graph')} dir="ltr">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <polygon points={`0,100 ${points} 100,100`} className="eval-graph-white" />
        <line x1="0" y1="50" x2="100" y2="50" className="eval-graph-mid" />
      </svg>
      {flagged.map(m => <i key={m.ply} className={`eval-dot mk-${m.mark}`} style={{ left: `${(m.ply / n) * 100}%`, top: `${100 - winChance(positions[m.ply].cp)}%` }} />)}
      <span className="eval-now" style={{ left: `${(ply / n) * 100}%` }} />
    </div>
  );
}

function Accuracy({ classified, userColor, botName, userName }) {
  const rows = [[userName, summary(classified, userColor)], [botName, summary(classified, userColor === 'w' ? 'b' : 'w')]];
  if (rows.every(([, s]) => s.accuracy === null)) return null;
  return (
    <div className="accuracy">
      {rows.map(([name, s]) => (
        <div key={name} className="accuracy-row">
          <span className="accuracy-name" dir="auto">{name}</span>
          <b className="accuracy-score">{s.accuracy === null ? '–' : s.accuracy.toFixed(1)}</b>
          <span className="accuracy-marks">
            <span className="mk-inaccuracy" title={t('Inaccuracies')}>?! {s.inaccuracy}</span>
            <span className="mk-mistake" title={t('Mistakes')}>? {s.mistake}</span>
            <span className="mk-blunder" title={t('Blunders')}>?? {s.blunder}</span>
          </span>
        </div>
      ))}
      <span className="accuracy-label">{t('Accuracy')}</span>
    </div>
  );
}

/** Steps through the game when the board is swiped sideways on a touch screen. */
function useSwipe(onStep) {
  const start = useRef(null);
  return {
    onTouchStart: e => { const p = e.touches[0]; start.current = { x: p.clientX, y: p.clientY }; },
    onTouchEnd: e => {
      const s = start.current; start.current = null;
      if (!s) return;
      const p = e.changedTouches[0];
      const dx = p.clientX - s.x, dy = p.clientY - s.y;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) onStep(dx < 0 ? 1 : -1);
    },
  };
}

/** Replay one game with Stockfish's view: engine lines, move marks, accuracy and the evaluation graph. */
export function Review({ game, bot, user, opening, openings, notify, onBack, othersGame = false }) {
  const positions = useMemo(() => {
    const chess = new Chess();
    const list = [{ fen: chess.fen(), last: null, san: '' }];
    for (const u of game.moves) {
      let m = null;
      try { m = chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; }
      list.push({ fen: chess.fen(), last: [m.from, m.to], san: m.san });
    }
    return list;
  }, [game]);
  const total = positions.length - 1;
  const [ply, setPly] = useState(total);
  const [flipped, setFlipped] = useState(false);
  const { state: analysis, retry, engine, choose } = useAnalysis(game);
  const board = useBoardSize();
  const go = n => setPly(Math.max(0, Math.min(total, n)));
  const swipe = useSwipe(step => setPly(p => Math.max(0, Math.min(total, p + step))));

  useEffect(() => {
    const onKey = e => {
      if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); setPly(p => Math.max(0, p - 1)); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); setPly(p => Math.min(total, p + 1)); }
      else if (e.key === 'Home') { e.preventDefault(); setPly(0); }
      else if (e.key === 'End') { e.preventDefault(); setPly(total); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [total]);

  const done = analysis.status === 'done' && analysis.analysis?.positions?.length;
  const evals = done ? analysis.analysis.positions : null;
  const classified = useMemo(() => (evals ? classifyMoves({ positions: evals }, game.moves, openings) : []), [evals, game.moves, openings]);

  const pos = positions[ply];
  const m = material(pos.fen);
  const userColor = game.userColor;
  const botColor = userColor === 'w' ? 'b' : 'w';
  const finished = game.status === 'finished';
  const atEnd = ply === total;
  const flippedView = flipped !== (userColor === 'b');
  const rating = bot.rating ?? bot.active?.summary?.ratings?.[game.timeClass]?.latest;
  const best = evals?.[ply]?.lines?.[0]?.pv?.[0];
  const arrows = best ? [[best.slice(0, 2), best.slice(2, 4), 'rgba(95, 156, 124, 0.85)']] : [];
  const userName = user?.name || t('You');
  const shown = ply > 0 ? classified[ply - 1] : null;
  const shownInfo = shown && markInfo(shown.mark);
  // What the move on the board was worth, and the engine's choice when the move was not the best.
  const verdict = shown ? (() => {
    const bestUci = evals?.[ply - 1]?.lines?.[0]?.pv?.[0];
    const weaker = ['inaccuracy', 'mistake', 'blunder'].includes(shown.mark);
    const bestSan = weaker && bestUci ? lineToSan(positions[ply - 1].fen, [bestUci])[0]?.san : '';
    return { mark: shown.mark, glyph: shownInfo?.badge ? shownInfo.glyph : '', san: pos.san, bestSan };
  })() : null;
  const badges = shownInfo?.badge && pos.last ? [{ square: pos.last[1], text: shownInfo.glyph, className: `bd-${shown.mark}`, label: t(shownInfo.label) }] : [];

  const botBar = <PlayerBar avatar={bot.avatar} seed={bot.id} name={bot.name} rating={rating} captured={botColor === 'w' ? m.byWhite : m.byBlack} plus={botColor === 'w' ? m.balance : -m.balance} active={false} status={atEnd && finished && game.result === 'loss' ? t('Winner') : null} />;
  const userBar = <PlayerBar avatar={user?.avatar} seed={user?.id} name={userName} captured={userColor === 'w' ? m.byWhite : m.byBlack} plus={userColor === 'w' ? m.balance : -m.balance} active={atEnd && finished && game.result === 'win'} status={atEnd && finished && game.result === 'win' ? t('Winner') : null} />;
  const copy = async () => {
    try { await navigator.clipboard.writeText(pgnOf(game, bot, userName)); notify?.(t('PGN copied.')); } catch { notify?.(t('Could not copy. Use Download instead.')); }
  };
  const nav = (
    <div className="review-nav" dir="ltr" role="group" aria-label={t('Move through the game')}>
      <button type="button" className="review-flip" onClick={() => setFlipped(!flipped)} title={t('Flip board')} aria-label={t('Flip board')}><FlipVertical2 size={18} /></button>
      <button type="button" onClick={() => go(0)} disabled={ply === 0} title={t('First move')} aria-label={t('First move')}><ChevronFirst size={19} /></button>
      <button type="button" onClick={() => go(ply - 1)} disabled={ply === 0} title={t('Previous move')} aria-label={t('Previous move')}><ChevronLeft size={22} /></button>
      <button type="button" onClick={() => go(ply + 1)} disabled={atEnd} title={t('Next move')} aria-label={t('Next move')}><ChevronRight size={22} /></button>
      <button type="button" onClick={() => go(total)} disabled={atEnd} title={t('Last move')} aria-label={t('Last move')}><ChevronLast size={19} /></button>
    </div>
  );

  return (
    <div className="play review" ref={board.layout} style={board.width ? { '--board-w': `${board.width}px` } : undefined}>
      <div className={`play-board-col ${board.dragging ? 'is-resizing' : ''}`} style={board.width ? { width: `${board.width}px` } : undefined}>
        <div className="review-top">
          <button type="button" className="review-back" onClick={onBack} aria-label={t('All games')}><ArrowLeft size={18} aria-hidden="true" /></button>
          {verdict ? (
            <span className={`review-top-verdict mk-${verdict.mark}`} dir="auto">
              {verdict.glyph ? <span className={`mv-badge bd-${verdict.mark}`} aria-hidden="true">{verdict.glyph}</span> : verdict.mark === 'book' ? <BookOpen size={14} className="mk-book" aria-hidden="true" /> : null}
              <span><b dir="ltr">{verdict.san}</b> {t(VERDICT[verdict.mark])}</span>
              {verdict.bestSan && <small>{t('Best was')} <b dir="ltr">{verdict.bestSan}</b></small>}
            </span>
          ) : <span dir="auto">{finished ? resultLine(game, othersGame ? user?.name : null) : t('Game in progress')}</span>}
        </div>
        {analysis.status !== 'unavailable' && <div className="review-hbar"><EvalBar state={analysis} cp={evals?.[ply]?.cp} layout="horizontal" /></div>}
        <EngineLines state={analysis} position={evals?.[ply]} fen={pos.fen} onRetry={retry} verdict={verdict} place="top" />
        {flippedView ? userBar : botBar}
        <div className="review-board-row">
          <EvalBar state={analysis} cp={evals?.[ply]?.cp} whiteAtBottom={!flippedView} />
        <div className="play-board" {...swipe}>
          {board.handle}
          <Board fen={pos.fen} orientation={flippedView ? 'black' : 'white'} movable={false} lastMove={pos.last} arrows={arrows} badges={badges} label={t('Review of the game against {name}', { name: bot.name })} size="lg" sound={false} />
        </div>
        </div>
        {flippedView ? botBar : userBar}
      </div>

      <aside className="play-panel is-playing review-panel">
        <div className="review-bar">
          <button type="button" className="review-back is-text" onClick={onBack}><ArrowLeft size={15} aria-hidden="true" />{t('All games')}</button>
          <span className="review-bar-title"><Cpu size={16} aria-hidden="true" /> {t('Analysis')}</span>
          {evals && <span className="review-bar-meta" dir="ltr"><Fish size={13} className="engine-fish" aria-hidden="true" /> {REVIEW_ENGINES[analysis.analysis.engine || 'sf19-lite']?.label || 'Stockfish'} · {t('depth')} {analysis.analysis.depth}</span>}
        </div>
        <div className="review-body">
        {analysis.status !== 'unavailable' && <EnginePicker engine={engine} onChoose={choose} state={analysis} />}
        {evals && (analysis.analysis.engine || 'sf19-lite') === 'sf19-lite' && engine === 'sf19-lite' && (
          <button type="button" className="engine-upgrade" onClick={() => choose('sf19')}><Fish size={14} aria-hidden="true" /> {t('Analyse again with Stockfish 19')}</button>
        )}
        <EngineLines state={analysis} position={evals?.[ply]} fen={pos.fen} onRetry={retry} verdict={verdict} place="panel" />
        <header className="play-panel-head review-head">
          <button type="button" className="review-back is-text" onClick={onBack}><ArrowLeft size={15} aria-hidden="true" />{t('All games')}</button>
          <span className="play-panel-title">{finished ? resultLine(game, othersGame ? user?.name : null) : t('Game in progress')}</span>
          <span className="play-opening" dir="ltr" title={opening || undefined}>{opening || t('Starting position')}</span>
          <span className="review-meta">
            {othersGame ? t('{name} had {side}', { name: user?.name, side: game.userColor === 'w' ? t('White') : t('Black') }) : game.userColor === 'w' ? t('You had White') : t('You had Black')}
            {game.timeClass && TIME_LABEL[game.timeClass] ? ` · ${t(`${TIME_LABEL[game.timeClass]} games`)}` : ''}
            {` · ${dateLabel(game.createdAt)}`}
          </span>
          <span className="review-head-tools">
            <button type="button" onClick={() => downloadPgn(game, bot, user)}><Download size={15} /> {t('Download PGN')}</button>
            <button type="button" onClick={copy}><ClipboardCopy size={15} /> {t('Copy PGN')}</button>
          </span>
        </header>

        {evals && (
          <div className="review-insights">
            <Accuracy classified={classified} userColor={userColor} botName={bot.name} userName={userName} />
            <EvalGraph positions={evals} classified={classified} ply={ply} onPick={go} />
          </div>
        )}

        <ReviewMoves positions={positions} classified={classified} ply={ply} onPick={go} />
        </div>

        <footer className="play-panel-foot">
          {nav}
          <div className="play-tools">
            <button onClick={() => downloadPgn(game, bot, user)} title={t('Download PGN')} aria-label={t('Download PGN')}><Download size={16} /></button>
            <button onClick={copy} title={t('Copy PGN')} aria-label={t('Copy PGN')}><ClipboardCopy size={16} /></button>
            <span className="play-tools-meta">{ply ? t('Move {n} of {total}', { n: Math.ceil(ply / 2), total: Math.ceil(total / 2) }) : t('Start')}</span>
          </div>
        </footer>
      </aside>
    </div>
  );
}

function MoveMark({ mark }) {
  if (!mark) return null;
  const info = markInfo(mark);
  if (mark === 'book') return <BookOpen size={12} className="mv-mark mk-book" aria-label={t(info.label)} />;
  if (!info.badge) return null;
  return <span className={`mv-badge bd-${mark}`} role="img" aria-label={t(info.label)} title={t(info.label)}>{info.glyph}</span>;
}

function ReviewMoves({ positions, classified, ply, onPick }) {
  const ref = useRef(null);
  const analysed = classified.some(Boolean); // the list gets shorter when the analysis arrives
  useEffect(() => {
    const list = ref.current, current = list?.querySelector('.is-last');
    if (!list || !current) return;
    // Keep the current move in the middle of the list without scrolling the page.
    const row = current.closest('li');
    list.scrollTo({ top: row.offsetTop - list.clientHeight / 2 + row.clientHeight / 2, behavior: 'smooth' });
  }, [ply, analysed]);
  const rows = [];
  for (let i = 1; i < positions.length; i += 2) {
    const cell = j => (j < positions.length
      ? <button type="button" className={`mv ${ply === j ? 'is-last' : ''} ${classified[j - 1] ? `is-${classified[j - 1].mark}` : ''}`} onClick={() => onPick(j)} aria-current={ply === j ? 'step' : undefined}>
          {positions[j].san}<MoveMark mark={classified[j - 1]?.mark} />
        </button>
      : <span />);
    rows.push(<li key={i}><span className="mv-n">{(i + 1) / 2}.</span>{cell(i)}{cell(i + 1)}</li>);
  }
  if (!rows.length) return <div className="play-moves is-empty"><p>{t('No moves were played in this game.')}</p></div>;
  return <ol className="play-moves review-moves" ref={ref} dir="ltr">{rows}</ol>;
}
