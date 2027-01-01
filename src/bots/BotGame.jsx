import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PieceSign } from '../puzzles/Art.jsx';
import { goodMoment } from '../app/moments.js';
import { cardText, resultCard } from './shareCard.js';
import { Chess } from 'chess.js';
import { Download, Flag, SearchCheck, Share2, FlipVertical2, Gauge, Hourglass, Lightbulb, Lock, Play, Rocket, RotateCcw, Sparkles, Timer, Undo2, Zap, BookOpen } from 'lucide-react';
import { api, enc } from '../app/api.js';
import Board from '../ui/Board.jsx';
import { usePremove } from '../ui/usePremove.js';
import { loadOpenings } from './openingBook.js';
import Avatar from '../ui/Avatar.jsx';
import { formatMoney } from '../commerce/money.js';
import { t, tn } from '../i18n.js';
import { CLOCK_PRESETS, formatClock, liveClock } from './clock.js';
import { chooseMove, historyIndex } from '../botcore/select.js';
import { sleep, thinkMs } from '../botcore/think.js';
import { playEngines } from '../engine/pool.js';

/** What the device needs to play a bot (model + the player's history), loaded once per bot version. */
const brains = new Map();
function brainFor(botId) {
  if (!brains.has(botId)) {
    brains.set(botId, api(`/api/bots/${enc(botId)}/brain?v=2`).then(b => ({ ...b, index: historyIndex(b.history) })).catch(error => { brains.delete(botId); throw error; }));
  }
  return brains.get(botId);
}

export const TIME_LABEL = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical', daily: 'Daily', practice: 'Opening' };
export const TIME_ICON = { bullet: Rocket, blitz: Zap, rapid: Timer, classical: Hourglass, daily: Gauge, practice: BookOpen };
const ENDING = { timeout: 'on time', checkmate: 'by checkmate', resigned: 'by resignation', stalemate: 'by stalemate', repetition: 'by repetition', insufficient: 'insufficient material', fifty: 'by the 50-move rule' };
const START = new Chess().fen();
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const GLYPH = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };

/** The most specific named opening reached by a list of UCI moves. */
export function openingOf(moves, openings) {
  if (!openings) return '';
  const chess = new Chess();
  let name = '';
  for (const u of moves) {
    try { chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; }
    name = openings[chess.fen().split(' ').slice(0, 4).join(' ')] || name;
  }
  return name;
}
export { loadOpenings };

/** Pieces each side has taken, and the material balance from White's side. */
export function material(fen) {
  const counts = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const ch of fen.split(' ')[0]) {
    const low = ch.toLowerCase();
    if (VALUE[low] === undefined) continue;
    counts[ch === low ? 'b' : 'w'][low]++;
  }
  const full = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const taken = color => Object.keys(full).flatMap(k => Array(Math.max(0, full[k] - counts[color][k])).fill(k));
  const score = c => Object.keys(full).reduce((s, k) => s + counts[c][k] * VALUE[k], 0);
  return { byWhite: taken('b'), byBlack: taken('w'), balance: score('w') - score('b') };
}

/** A king with a rounded top (no cross), for the side picker. `tone` is the piece colour. */
function KingMark({ tone }) {
  return (
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" className={`king-mark is-${tone}`}>
      <path d="M16 3.2a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4ZM10.4 9.8c1.6-.9 3.6-1.4 5.6-1.4s4 .5 5.6 1.4l-1.8 9.4h-7.6l-1.8-9.4ZM11.4 20.6h9.2l1.3 3.6H10.1l1.3-3.6ZM8.6 25.6h14.8a1 1 0 0 1 1 1V28a.8.8 0 0 1-.8.8H8.4a.8.8 0 0 1-.8-.8v-1.4a1 1 0 0 1 1-1Z" />
    </svg>
  );
}

/** What the bot learned from: its record and favourite first move, so the setup reads like a pre-game card. */
function OpponentFacts({ summary, firstMove, name }) {
  const res = summary?.results;
  const total = res ? res.win + res.draw + res.loss : 0;
  if (!total && !firstMove) return null;
  const pct = n => Math.round((n / total) * 100);
  return (
    <section className="play-facts" aria-label={t('About your opponent')}>
      <h3>{total > 0 ? t('Record of {name} in {n} studied games', { name, n: total }) : t('About your opponent')}</h3>
      {total > 0 && (
        <div className="play-record">
          <div className="play-record-bar" aria-hidden="true">
            <i className="is-win" style={{ flexGrow: res.win }} /><i className="is-draw" style={{ flexGrow: res.draw }} /><i className="is-loss" style={{ flexGrow: res.loss }} />
          </div>
          <dl>
            <div><dt>{t('Wins')}</dt><dd>{pct(res.win)}%</dd></div>
            <div><dt>{t('Draws')}</dt><dd>{pct(res.draw)}%</dd></div>
            <div><dt>{t('Losses')}</dt><dd>{pct(res.loss)}%</dd></div>
          </dl>
        </div>
      )}
      {firstMove && <p className="play-fact"><span>{t('Favourite first move with White')}</span><b dir="ltr">1. {firstMove}</b></p>}
    </section>
  );
}

export function PlayerBar({ avatar, seed, name, rating, captured, plus, active, status, clock = null }) {
  return (
    <div className={`play-player ${active ? 'is-turn' : ''}`}>
      <Avatar avatar={avatar} seed={seed} size={32} />
      <div className="play-player-text">
        <span className="play-player-name"><b dir="auto">{name}</b>{rating ? <span className="play-rating">{rating}</span> : null}</span>
        <span className="play-captured" dir="ltr" aria-label={captured.length ? t('Captured pieces') : undefined}>{captured.map((p, i) => <i key={i}><PieceSign name={GLYPH[p]} /></i>)}{plus > 0 && <em>+{plus}</em>}</span>
      </div>
      {status && <span className="play-status" aria-live="polite">{status}</span>}
      {clock !== null && <span className={`play-clock ${active ? 'is-running' : ''} ${clock < 20_000 ? 'is-low' : ''}`} dir="ltr" role="timer" aria-label={t('Time left')}>{formatClock(clock)}</span>}
    </div>
  );
}

function MoveTable({ sans, current }) {
  const ref = useRef(null);
  // Newest move in view: at the bottom of the table, or at the end of the strip on phones.
  useEffect(() => { ref.current?.scrollTo({ top: ref.current.scrollHeight, left: ref.current.scrollWidth }); }, [sans.length]);
  const rows = [];
  for (let i = 0; i < sans.length; i += 2) rows.push(
    <li key={i}><span className="mv-n">{i / 2 + 1}</span><span className={`mv ${current === i ? 'is-last' : ''}`}>{sans[i]}</span><span className={`mv ${current === i + 1 ? 'is-last' : ''}`}>{sans[i + 1] || ''}</span></li>,
  );
  if (!rows.length) return <div className="play-moves is-empty"><p>{t('Moves appear here as you play.')}</p></div>;
  return <ol className="play-moves" ref={ref} dir="ltr">{rows}</ol>;
}

export function pgnOf(game, bot, userName) {
  const chess = new Chess();
  for (const u of game.moves) chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  const white = game.userColor === 'w' ? userName : bot.name, black = game.userColor === 'w' ? bot.name : userName;
  const result = game.status !== 'finished' ? '*' : game.result === 'draw' ? '1/2-1/2' : (game.result === 'win') === (game.userColor === 'w') ? '1-0' : '0-1';
  chess.header('Event', 'Chess Arena bot game', 'White', white, 'Black', black, 'Result', result, 'Date', new Date(game.createdAt).toISOString().slice(0, 10).replace(/-/g, '.'));
  return chess.pgn();
}

export default function BotGame({ bot, me, user, notify, onSubscribe, onFinished, onReview, lockPanel = null }) {
  const [game, setGame] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [color, setColor] = useState('w');
  const classes = bot.active?.timeClasses?.length ? bot.active.timeClasses : ['blitz'];
  const [timeClass, setTimeClass] = useState(classes[0]);
  const [clockId, setClockId] = useState(() => { try { return localStorage.getItem('chessarena-bot-clock') || 'none'; } catch { return 'none'; } });
  const [skew, setSkew] = useState(0); // server time minus browser time, so both clocks agree
  const [pendingAt, setPendingAt] = useState(0);
  const [, tick] = useState(0);
  const expiry = useRef({ expired: false, asked: null, refresh: null }); // ask the server to end the game when our time runs out
  const [pending, setPending] = useState(null);
  const [flipped, setFlipped] = useState(false);
  const [locked, setLocked] = useState(false);
  const [hint, setHint] = useState(null);
  const [openings, setOpenings] = useState(null);
  // Wide screens: the player bars sit in the side panel, so the board gets the whole screen height in a game.
  const board = useBoardSize(0, { beside: true });

  // a picture of the result to send to friends, with the link to play the same bot
  const boardWrap = useRef(null);
  const [sharing, setSharing] = useState(false);
  const shareResult = async () => {
    setSharing(true);
    try {
      const moves = Math.ceil(game.moves.length / 2);
      const title = cardText({ result: game.result, botName: bot.name, moves }, t);
      const link = bot.shareToken ? `${window.location.origin}/bots?bot=${bot.shareToken}` : `${window.location.origin}/bots`;
      const blob = await resultCard({
        fen: game.fen,
        orientation: game.userColor === 'b' ? 'black' : 'white',
        boardEl: boardWrap.current,
        title,
        subtitle: t('Play the bot yourself on Chess Arena'),
        footer: window.location.host,
        rtl: document.documentElement.dir === 'rtl',
      });
      const file = new File([blob], 'chess-arena-result.png', { type: 'image/png' });
      const data = { files: [file], title, text: `${title}\n${link}` };
      api('/api/events', { method: 'POST', body: { name: 'share_result' } }).catch(() => {});
      if (navigator.canShare?.(data)) {
        await navigator.share(data).catch(error => { if (error?.name !== 'AbortError') throw error; });
      } else {
        const url = URL.createObjectURL(blob);
        const a = Object.assign(document.createElement('a'), { href: url, download: file.name });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        try { await navigator.clipboard.writeText(`${title}\n${link}`); notify(t('Image saved and the link copied. Paste it with the picture.')); }
        catch { notify(t('Image saved.')); }
      }
    } catch (e) { notify(e.message || t('The image could not be made.')); }
    finally { setSharing(false); }
  };

  // beating a bot is a good moment: a game seen in progress that ends in a win (not one reopened later)
  const live = useRef(null);
  useEffect(() => {
    if (!game) return;
    if (game.status !== 'finished') { live.current = game.id; return; }
    if (live.current === game.id && game.result === 'win') goodMoment('win');
    live.current = null;
  }, [game?.status, game?.result, game?.id]);
  useEffect(() => { loadOpenings().then(setOpenings); }, []);
  useEffect(() => {
    api(`/api/bots/${enc(bot.id)}/games`).then(rows => { setGame(rows.find(g => g.status === 'active') || null); setLoaded(true); }).catch(() => setLoaded(true));
  }, [bot.id]);

  useEffect(() => { if (game?.clock?.serverNow) setSkew(Date.parse(game.clock.serverNow) - Date.now()); }, [game?.clock?.serverNow]);
  const timed = Boolean(game?.clock) && game.status === 'active';
  useEffect(() => {
    if (!timed) return undefined;
    const id = setInterval(() => {
      tick(n => n + 1);
      const e = expiry.current;
      if (e.expired && e.asked !== e.gameId) { e.asked = e.gameId; e.refresh?.(); }
    }, 200);
    return () => clearInterval(id);
  }, [timed]);
  const playing = game && (game.status === 'active' || game.keep);
  const fen = pending || (playing ? game.fen : START);
  const userColor = playing ? game.userColor : (color === 'b' ? 'b' : 'w');
  const rating = bot.active?.summary?.ratings?.[timeClass]?.latest || bot.active?.summary?.ratings?.[classes[0]]?.latest;
  const sans = playing ? game.sans : [];
  const opening = useMemo(() => (playing ? openingOf(game.moves, openings) : ''), [openings, game, playing]);

  const start = async () => {
    try { localStorage.setItem('chessarena-bot-clock', clockId); } catch { /* private mode */ }
    try {
      setGame(await api(`/api/bots/${enc(bot.id)}/games`, { method: 'POST', body: { color, timeClass, clock: clockId } })); setLocked(false); setHint(null);
      // On a phone the setup sits under the board: bring the board and its action row into view.
      if (window.matchMedia('(max-width: 600px)').matches) requestAnimationFrame(() => document.querySelector('.play-board-col')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    }
    catch (error) { if (error.status === 402) { setLocked(true); onFinished?.(); } notify(error.message); }
  };
  const lastMove = useMemo(() => {
    if (!playing || !game.moves.length || pending) return null;
    const u = game.moves[game.moves.length - 1];
    return [u.slice(0, 2), u.slice(2, 4)];
  }, [game, pending, playing]);

  const onMove = (from, to, promotion) => {
    if (!game || game.status !== 'active' || pending) return false;
    const chess = new Chess(game.fen);
    if (chess.turn() !== game.userColor) return false;
    let move;
    try { move = chess.move({ from, to, promotion: promotion || 'q' }); } catch { return false; }
    if (!move) return false;
    setPending(chess.fen());
    setPendingAt(Date.now());
    setHint(null);
    api(`/api/bot-games/${enc(game.id)}/move`, { method: 'POST', body: { uci: move.from + move.to + (move.promotion || ''), ply: game.moves.length } })
      .then(next => { setGame(next.status === 'finished' ? { ...next, keep: true } : next); if (next.status === 'finished') onFinished?.(); })
      .catch(error => { notify(error.message); if (error.status === 409) refreshGame(); })
      .finally(() => setPending(null));
    return true;
  };
  // A move chosen while the bot thinks is played as soon as it answers.
  const running = game?.status === 'active' ? game : null;
  const usersTurn = running ? (running.moves.length % 2 === 0) === (running.userColor === 'w') : false;
  const premove = usePremove({
    gameId: running?.id ?? null,
    color: running?.userColor,
    ply: running ? running.moves.length + (usersTurn ? (pending ? 2 : 0) : 1) : null,
    ready: usersTurn && !pending,
    play: onMove,
  });
  // The bot's turn: this device chooses its move (src/botcore/select.js), waits a human-like pause,
  // and sends it. The server checks it is legal and charges the bot's clock for the real time taken.
  const botTurnFor = useRef(null);
  useEffect(() => {
    if (!game || game.status !== 'active' || pending) return;
    if (new Chess(game.fen).turn() === game.userColor) return;
    const key = `${game.id}:${game.moves.length}`;
    if (botTurnFor.current === key) return;
    botTurnFor.current = key;
    const started = Date.now();
    (async () => {
      const brain = await brainFor(bot.id);
      const reply = await chooseMove({ engines: playEngines(), version: { model: brain.model, ratings: brain.ratings }, history: brain.index, moves: game.moves, timeClass: game.timeClass, openings: game.moves.length < 30 ? await loadOpenings().catch(() => null) : null });
      if (!reply) return;
      const botSide = game.userColor === 'w' ? 'black' : 'white';
      const remaining = game.clock ? liveClock(game.clock, game.userColor === 'w' ? 'b' : 'w', Date.now() + skew)[botSide] : null;
      await sleep(Math.max(0, thinkMs({ timeClass: game.timeClass, ply: game.moves.length, obvious: reply.reason?.obvious, remainingMs: remaining }) - (Date.now() - started)));
      if (botTurnFor.current !== key) return; // a take-back or a new game happened meanwhile
      const next = await api(`/api/bot-games/${enc(game.id)}/bot`, { method: 'POST', body: { uci: reply.uci, ply: game.moves.length, reason: reply.reason } });
      if (botTurnFor.current !== key) return;
      setGame(next.status === 'finished' ? { ...next, keep: true } : next);
      if (next.status === 'finished') onFinished?.();
    })().catch(error => {
      botTurnFor.current = null;
      if (error.status === 409) refreshGame();
      else notify(error.message || t('The bot could not move. Check your connection and try again.'));
    });
  }, [game, pending]);

  const refreshGame = () => api(`/api/bot-games/${enc(game.id)}`).then(next => { setGame(next.status === 'finished' ? { ...next, keep: true } : next); if (next.status === 'finished') onFinished?.(); }).catch(() => {});
  const [confirmResign, setConfirmResign] = useState(false);
  useEffect(() => setConfirmResign(false), [game?.id, game?.status]);
  const resign = async () => {
    setConfirmResign(false);
    botTurnFor.current = null;
    try { setGame({ ...(await api(`/api/bot-games/${enc(game.id)}/resign`, { method: 'POST' })), keep: true }); onFinished?.(); } catch (e) { notify(e.message); }
  };
  const undo = async () => { botTurnFor.current = null; try { setGame(await api(`/api/bot-games/${enc(game.id)}/undo`, { method: 'POST' })); setHint(null); } catch (e) { notify(e.message); } };
  // Hints come from this device's engine too.
  const askHint = async () => {
    try {
      const [best] = await playEngines().analyse(game.fen, { depth: 12, multipv: 1 });
      if (best?.move) setHint({ from: best.move.slice(0, 2), to: best.move.slice(2, 4) });
    } catch (e) { notify(e.message); }
  };
  const download = () => {
    const blob = new Blob([pgnOf(game, bot, user?.name || t('You'))], { type: 'application/x-chess-pgn' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `${bot.name.replace(/[^\w-]+/g, '_')}-game.pgn`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  if (!loaded) return null;
  const canPlay = bot.access.canPlay && !locked;
  const chess = new Chess(fen);
  const turn = chess.turn();
  const userTurn = playing && game.status === 'active' && turn === game.userColor && !pending;
  const m = material(fen);
  const botColor = userColor === 'w' ? 'b' : 'w';
  const last = game?.reasons?.[game.reasons.length - 1];

  // Clocks: count down the side to move (the learner's clock stops at their move while the bot answers).
  let clocks = null;
  if (playing && game.clock) {
    const key = side => (side === 'w' ? 'white' : 'black');
    if (game.status !== 'active') clocks = { white: game.clock.white, black: game.clock.black };
    else if (pending) {
      // The learner's clock stopped when they moved; the bot's runs from that moment.
      const mine = liveClock(game.clock, userColor, pendingAt + skew)[key(userColor)];
      clocks = { [key(userColor)]: mine, [key(botColor)]: Math.max(0, game.clock[key(botColor)] - (Date.now() - pendingAt)) };
    }
    else clocks = liveClock(game.clock, turn, Date.now() + skew);
  }
  const userClock = clocks ? clocks[userColor === 'w' ? 'white' : 'black'] : null;
  expiry.current = { ...expiry.current, gameId: game?.id, expired: userClock !== null && userClock <= 0 && game.status === 'active' && !pending && turn === userColor, refresh: refreshGame };
  const botClock = clocks ? clocks[botColor === 'w' ? 'white' : 'black'] : null;
  const marks = hint ? { [hint.from]: 'hint', [hint.to]: 'hint' } : {};
  const finished = playing && game.status === 'finished';
  const botThinking = playing && !finished && (turn === botColor || Boolean(pending));
  const botBar = <PlayerBar avatar={bot.avatar} seed={bot.id} name={bot.name} rating={rating} captured={botColor === 'w' ? m.byWhite : m.byBlack} plus={botColor === 'w' ? m.balance : -m.balance} active={botThinking} status={botThinking ? <><span className="play-dots" aria-hidden="true"><i /><i /><i /></span>{t('Thinking')}</> : null} clock={botClock} />;
  const userBar = <PlayerBar avatar={user?.avatar} seed={user?.id} name={user?.name || t('You')} captured={userColor === 'w' ? m.byWhite : m.byBlack} plus={userColor === 'w' ? m.balance : -m.balance} active={userTurn} status={premove?.move ? t('Premove') : userTurn ? t('Your move') : null} clock={userClock} />;
  const flippedView = flipped !== (userColor === 'b');

  return (
    <div className={`play ${board.wide ? 'is-beside' : ''}`} ref={board.layout} style={board.width ? { '--board-w': `${board.width}px` } : undefined}>
      <div className={`play-board-col ${board.dragging ? 'is-resizing' : ''}`} style={board.width ? { width: `${board.width}px` } : undefined}>
        {!board.wide && (flippedView ? userBar : botBar)}
        <div className="play-board" ref={boardWrap}>
          {board.handle}
          <Board fen={fen} orientation={flippedView ? 'black' : 'white'} movable={userTurn ? game.userColor : false} onMove={onMove} premove={premove} lastMove={lastMove} marks={marks}
            arrows={hint ? [[hint.from, hint.to, 'rgba(47,102,144,0.7)']] : []} label={t('Board against {name}', { name: bot.name })} size="lg" />
        </div>
        {!board.wide && (flippedView ? botBar : userBar)}
      </div>

      <aside className={`play-panel ${playing ? 'is-playing' : 'is-setup'}`}>
        {playing ? (
          <>
            {board.wide && <div className="play-panel-bar is-top">{flippedView ? userBar : botBar}</div>}
            <header className="play-panel-head">
              <span className="play-panel-title">{finished ? t('Game over') : t('Game in progress')}</span>
              <span className="play-opening" dir="ltr" title={opening || undefined}>{opening || (sans.length ? t('Opening') : t('Starting position'))}</span>
            </header>
            <MoveTable sans={sans} current={sans.length - 1} />
            {finished && (
              <div className={`play-result is-${game.result}`} role="status">
                <b>{resultLine(game)}</b>
              </div>
            )}
            <footer className="play-panel-foot">
              {finished ? (
                <div className="play-end">
                  <button className="play-cta" onClick={() => setGame(null)}><RotateCcw size={18} /><span>{t('New game')}</span></button>
                  {onReview && game.moves.length > 0 && <button className="play-cta is-secondary" onClick={() => onReview(game.id)}><SearchCheck size={18} /><span>{t('Review the game')}</span></button>}
                  {game.moves.length > 1 && <button className="play-cta is-secondary" disabled={sharing} onClick={shareResult}><Share2 size={18} /><span>{t('Share the result')}</span></button>}
                </div>
              ) : (
                confirmResign ? (
                  <div className="play-confirm" role="alertdialog" aria-label={t('Resign this game?')} onKeyDown={e => { if (e.key === 'Escape') setConfirmResign(false); }}>
                    <p><Flag size={16} aria-hidden="true" /> {t('Resign this game?')}</p>
                    <div>
                      <button className="play-confirm-yes" onClick={resign} autoFocus>{t('Resign')}</button>
                      <button className="play-confirm-no" onClick={() => setConfirmResign(false)}>{t('Keep playing')}</button>
                    </div>
                  </div>
                ) : (
                <div className="play-actions">
                  <button className="play-action" onClick={() => setConfirmResign(true)}><Flag size={17} /><span>{t('Resign')}</span></button>
                  <button className="play-action" onClick={undo} disabled={!userTurn || game.moves.length < (game.userColor === 'w' ? 2 : 3)}><Undo2 size={17} /><span>{t('Take back')}</span></button>
                  <button className="play-action" onClick={askHint} disabled={!userTurn}><Lightbulb size={17} /><span>{t('Hint')}</span></button>
                </div>
                )
              )}
              <div className="play-tools">
                <button onClick={() => setFlipped(!flipped)} title={t('Flip board')} aria-label={t('Flip board')}><FlipVertical2 size={16} /></button>
                <button onClick={download} title={t('Download PGN')} aria-label={t('Download PGN')}><Download size={16} /></button>
                <span className="play-tools-meta">{sans.length ? tn(Math.ceil(sans.length / 2), '{n} move', '{n} moves') : ''}</span>
              </div>
            </footer>
            {board.wide && <div className="play-panel-bar is-bottom">{flippedView ? botBar : userBar}</div>}
          </>
        ) : canPlay ? (
          <>
            <div className="play-setup">
              <fieldset className="play-field">
                <legend>{t('Play as')}</legend>
                <div className="play-sides" role="radiogroup" aria-label={t('Play as')}>
                  {[['w', t('White')], ['r', t('Random')], ['b', t('Black')]].map(([key, label]) => (
                    <button key={key} type="button" role="radio" aria-checked={color === key} className={color === key ? 'is-on' : ''} onClick={() => setColor(key)}>
                      <span className={`play-side-chip is-${key}`}>{key === 'r' ? <><KingMark tone="w" /><KingMark tone="b" /></> : <KingMark tone={key} />}</span>
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset className="play-field">
                <legend>{t('Play like their…')}</legend>
                <div className="play-times" role="radiogroup" aria-label={t('Play like their…')}>
                  {classes.map(c => {
                    const Icon = TIME_ICON[c] || Timer;
                    const info = bot.active?.summary?.ratings?.[c];
                    const r = info?.latest;
                    const played = bot.active?.summary?.timeClasses?.[c] || info?.games;
                    return (
                      <button key={c} type="button" role="radio" aria-checked={timeClass === c} className={timeClass === c ? 'is-on' : ''} onClick={() => setTimeClass(c)}>
                        <Icon size={17} aria-hidden="true" />
                        <span className="play-time-name">{t(`${TIME_LABEL[c] || c} games`)}{played ? <small>{tn(played, '{n} game', '{n} games')}</small> : null}</span>
                        {r ? <span className="play-time-rating">{r}</span> : null}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <fieldset className="play-field">
                <legend>{t('Clock')}</legend>
                <div className="play-clocks" role="radiogroup" aria-label={t('Clock')}>
                  {CLOCK_PRESETS.map(preset => (
                    <button key={preset.id} type="button" role="radio" aria-checked={clockId === preset.id} className={clockId === preset.id ? 'is-on' : ''} onClick={() => setClockId(preset.id)}>
                      {preset.minutes ? <span dir="ltr">{preset.id}</span> : t('No clock')}
                    </button>
                  ))}
                </div>
              </fieldset>
              <OpponentFacts summary={bot.active?.summary} firstMove={bot.active?.firstMove} name={bot.username} />
            </div>
            <footer className="play-panel-foot">
              <button className="play-cta" onClick={start}><Play size={18} fill="currentColor" /><span>{t('Play')}</span></button>
            </footer>
          </>
        ) : (
          <div className="play-setup play-locked">{lockPanel}</div>
        )}
      </aside>
    </div>
  );
}

const SIZE_KEY = 'chessarena-board-size-3'; // new key: sizes saved for the earlier, oversized board are not reused
const MIN_BOARD = 280;
/** The board's usual size, the same as in lessons (reader.css .stage-board): at most 640px. */
const USUAL_BOARD = 640;
const PANEL = 340 + 28; // the side panel and the gap beside the board (see .play-panel)

/**
 * Board size like chess.com: the board sits at the start of the row with the panel beside it, and a handle at
 * its bottom corner resizes it when dragged. The size is remembered; double-click the handle to fit the screen.
 * On narrow screens (panel below the board) the board simply fills the width.
 */
/**
 * `reserve`: extra height (px) the page shows above the board, such as the review's engine lines.
 * `beside`: on wide screens the player bars are in the side panel, not above and below the board.
 * Unless the person drags it larger, the board keeps the app's usual size (USUAL_BOARD).
 */
export function useBoardSize(reserve = 0, { beside = false } = {}) {
  // A callback ref: the game renders nothing until it has loaded, so measuring must start when the row appears.
  const [layoutEl, layout] = useState(null);
  const [saved, setSaved] = useState(() => { try { const v = Number(localStorage.getItem(SIZE_KEY)); return v >= MIN_BOARD ? v : null; } catch { return null; } });
  const [room, setRoom] = useState({ max: 0, wide: true });
  const [live, setLive] = useState(null); // size while dragging
  const drag = useRef(null);

  useEffect(() => {
    const el = layoutEl;
    if (!el) return undefined;
    const measure = () => {
      const wide = window.matchMedia('(min-width: 1001px)').matches;
      const byWidth = el.clientWidth - (wide ? PANEL : 0);
      // Fit the screen height: from where the board row starts, leave room for both player bars and a little air.
      const top = Math.min(320, Math.max(0, el.getBoundingClientRect().top + window.scrollY));
      const byHeight = window.innerHeight - top - (beside && wide ? 20 : 98) - reserve;
      setRoom({ max: Math.max(MIN_BOARD, Math.floor(wide ? Math.min(byWidth, byHeight) : byWidth)), wide });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [layoutEl, reserve, beside]);

  const clampSize = v => Math.round(Math.min(room.max, Math.max(MIN_BOARD, v)));
  const current = clampSize(live ?? saved ?? Math.min(room.max, USUAL_BOARD));
  const store = v => { setSaved(v); try { if (v) localStorage.setItem(SIZE_KEY, String(v)); else localStorage.removeItem(SIZE_KEY); } catch { /* private mode */ } };

  const onPointerDown = e => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rtl = document.documentElement.dir === 'rtl';
    drag.current = { x: e.clientX, y: e.clientY, start: current, rtl };
    setLive(current);
  };
  const onPointerMove = e => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.x) * (d.rtl ? -1 : 1), dy = e.clientY - d.y;
    // Diagonal drag: follow whichever direction moved further, so dragging right or down both grow the board.
    setLive(clampSize(d.start + (Math.abs(dx) > Math.abs(dy) ? dx : dy)));
  };
  const onPointerUp = () => {
    if (!drag.current) return;
    drag.current = null;
    setLive(value => { if (value != null) store(value >= room.max ? null : value); return null; });
  };
  const onKeyDown = e => {
    const step = e.shiftKey ? 80 : 20;
    if (['ArrowRight', 'ArrowDown', 'ArrowUp', 'ArrowLeft'].includes(e.key)) {
      e.preventDefault();
      const grow = e.key === 'ArrowDown' || e.key === (document.documentElement.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight');
      const next = clampSize(current + (grow ? step : -step));
      store(next >= room.max ? null : next);
    } else if (e.key === 'Home') { e.preventDefault(); store(MIN_BOARD); }
    else if (e.key === 'End') { e.preventDefault(); store(null); }
  };

  const handle = room.wide && room.max ? (
    <span
      className="play-resize" role="slider" tabIndex={0}
      aria-label={t('Board size')} aria-valuemin={MIN_BOARD} aria-valuemax={room.max} aria-valuenow={current}
      title={t('Drag to resize the board. Double-click to fit the screen.')}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      onDoubleClick={() => store(null)} onKeyDown={onKeyDown}
    >
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 6.5V3h3.5M3 3l4.5 4.5M13 9.5V13H9.5M13 13 8.5 8.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </span>
  ) : null;

  return { layout, wide: room.wide, width: room.wide && room.max ? current : null, dragging: live != null, handle };
}

export function resultLine(game, playerName = null) {
  if (game.ending === 'line') return t('The whole line was played.');
  const how = game.ending ? t(ENDING[game.ending] || game.ending) : '';
  // Someone else's game (an admin looking at it): name the player instead of "you".
  if (playerName && game.result === 'win') return t('{name} won {how}.', { name: playerName, how });
  if (playerName && game.result === 'loss') return t('{name} lost {how}.', { name: playerName, how });
  if (game.result === 'win') return t('You won {how}.', { how });
  if (game.result === 'loss') return t('You lost {how}.', { how });
  return t('Draw {how}.', { how });
}
