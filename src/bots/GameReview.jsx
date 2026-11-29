import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { ArrowLeft, ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, ClipboardCopy, Cpu, Download, Equal, FlipVertical2, History, Minus, Play, Plus, Swords, Target, Timer } from 'lucide-react';
import Avatar from '../ui/Avatar.jsx';
import { api, enc } from '../app/api.js';
import Board from '../ui/Board.jsx';
import { EmptyState } from '../ui/common.jsx';
import { t, tn } from '../i18n.js';
import { dateLabel } from './format.js';
import { MOTIF } from './BotProfile.jsx';
import { loadOpenings, material, openingOf, pgnOf, PlayerBar, resultLine, TIME_ICON, TIME_LABEL, useBoardSize } from './BotGame.jsx';

const ENDED = { checkmate: 'Checkmate', resigned: 'Resignation', stalemate: 'Stalemate', repetition: 'Repetition', insufficient: 'Insufficient material', fifty: '50-move rule' };
const RESULT_ICON = { win: Plus, loss: Minus, draw: Equal };

const statusLabel = g => (g.status === 'active' ? t('In progress') : g.result === 'win' ? t('Win') : g.result === 'loss' ? t('Loss') : t('Draw'));
const statusKey = g => (g.status === 'active' ? 'active' : g.result);
const moveLabel = (i, san) => `${Math.floor(i / 2) + 1}${i % 2 === 0 ? '.' : '…'} ${san}`;

function downloadPgn(game, bot, user) {
  const blob = new Blob([pgnOf(game, bot, user?.name || t('You'))], { type: 'application/x-chess-pgn' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${bot.name.replace(/[^\w-]+/g, '_')}-${String(game.createdAt).slice(0, 10)}.pgn`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** The Games tab: every game against this bot, and a move-by-move review of any of them. */
export default function BotGames({ bot, user, notify, onContinue }) {
  const [games, setGames] = useState(null);
  const [openings, setOpenings] = useState(null);
  const [openId, setOpenId] = useState(null);
  useEffect(() => { api(`/api/bots/${enc(bot.id)}/games`).then(setGames).catch(() => setGames([])); }, [bot.id]);
  useEffect(() => { loadOpenings().then(setOpenings); }, []);

  if (!games) return null;
  const opened = games.find(g => g.id === openId);
  if (opened) return <Review key={opened.id} game={opened} bot={bot} user={user} opening={openingOf(opened.moves, openings)} notify={notify} onBack={() => setOpenId(null)} />;
  if (!games.length) {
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
        <h2>{tn(games.length, '{n} game', '{n} games')}</h2>
        {done.length > 0 && (
          <p className="games-score">
            <span className="is-win">{t('{n} won', { n: count('win') })}</span>
            <span className="is-draw">{t('{n} drawn', { n: count('draw') })}</span>
            <span className="is-loss">{t('{n} lost', { n: count('loss') })}</span>
          </p>
        )}
      </header>
      <div className="games-table" role="table" aria-label={t('Your games against {name}', { name: bot.name })}>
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
          const botRating = bot.active?.summary?.ratings?.[g.timeClass]?.latest;
          const you = { avatar: user?.avatar, seed: user?.id, name: user?.name || t('You'), rating: null, score: userScore, won: g.result === 'win' };
          const them = { avatar: bot.avatar, seed: bot.id, name: bot.name, rating: botRating, score: botScore, won: g.result === 'loss' };
          const [white, black] = g.userColor === 'w' ? [you, them] : [them, you];
          const open = () => (active ? onContinue() : setOpenId(g.id));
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
                    <Avatar avatar={p.avatar} seed={p.seed} size={22} />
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
                <b dir="ltr">{name || (g.moves.length ? t('Opening') : t('Starting position'))}</b>
                <small>{active ? t('In progress') : g.ending ? t(ENDED[g.ending] || g.ending) : statusLabel(g)}{g.free ? <em>{t('free game')}</em> : null}</small>
              </span>
              <span role="cell" className="gc-moves">{Math.ceil(g.moves.length / 2)}</span>
              <span role="cell" className="gc-date">{dateLabel(g.createdAt)}</span>
              <span role="cell" className="gc-act">
                <span className="gc-go">{active ? t('Continue') : t('Review')}<ChevronRight size={15} aria-hidden="true" /></span>
                {g.moves.length > 0 && (
                  <button type="button" className="games-dl" onClick={e => { e.stopPropagation(); downloadPgn(g, bot, user); }} onKeyDown={e => e.stopPropagation()} title={t('Download PGN')} aria-label={t('Download PGN')}><Download size={16} /></button>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Replay one game: board, clickable moves, and why the bot chose each of its moves. */
function Review({ game, bot, user, opening, notify, onBack }) {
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
  const board = useBoardSize();
  const go = n => setPly(Math.max(0, Math.min(total, n)));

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

  const pos = positions[ply];
  const m = material(pos.fen);
  const userColor = game.userColor;
  const botColor = userColor === 'w' ? 'b' : 'w';
  const turn = pos.fen.split(' ')[1];
  const index = ply - 1; // the move that led to this position
  const byBot = index >= 0 && (index % 2 === 0 ? 'w' : 'b') === botColor;
  const reason = byBot ? (game.reasons || []).find(r => r.ply === index) : null;
  const finished = game.status === 'finished';
  const atEnd = ply === total;
  const flippedView = flipped !== (userColor === 'b');
  const rating = bot.active?.summary?.ratings?.[game.timeClass]?.latest;

  const botBar = <PlayerBar avatar={bot.avatar} seed={bot.id} name={bot.name} rating={rating} captured={botColor === 'w' ? m.byWhite : m.byBlack} plus={botColor === 'w' ? m.balance : -m.balance} active={false} status={atEnd && finished && game.result === 'loss' ? t('Winner') : null} />;
  const userBar = <PlayerBar avatar={user?.avatar} seed={user?.id} name={user?.name || t('You')} captured={userColor === 'w' ? m.byWhite : m.byBlack} plus={userColor === 'w' ? m.balance : -m.balance} active={atEnd && finished && game.result === 'win'} status={atEnd && finished && game.result === 'win' ? t('Winner') : null} />;
  const copy = async () => {
    try { await navigator.clipboard.writeText(pgnOf(game, bot, user?.name || t('You'))); notify?.(t('PGN copied.')); } catch { notify?.(t('Could not copy. Use Download instead.')); }
  };

  return (
    <div className="play review" ref={board.layout} style={board.width ? { '--board-w': `${board.width}px` } : undefined}>
      <div className={`play-board-col ${board.dragging ? 'is-resizing' : ''}`} style={board.width ? { width: `${board.width}px` } : undefined}>
        {flippedView ? userBar : botBar}
        <div className="play-board">
          {board.handle}
          <Board fen={pos.fen} orientation={flippedView ? 'black' : 'white'} movable={false} lastMove={pos.last} label={t('Review of the game against {name}', { name: bot.name })} size="lg" sound={false} />
        </div>
        {flippedView ? botBar : userBar}
      </div>

      <aside className="play-panel is-playing review-panel">
        <header className="play-panel-head review-head">
          <button type="button" className="review-back" onClick={onBack}><ArrowLeft size={15} aria-hidden="true" />{t('All games')}</button>
          <span className="play-panel-title">{finished ? resultLine(game) : t('Game in progress')}</span>
          <span className="play-opening" dir="ltr" title={opening || undefined}>{opening || t('Starting position')}</span>
          <span className="review-meta">
            {game.userColor === 'w' ? t('You had White') : t('You had Black')}
            {game.timeClass && TIME_LABEL[game.timeClass] ? ` · ${t(`${TIME_LABEL[game.timeClass]} games`)}` : ''}
            {` · ${dateLabel(game.createdAt)}`}
          </span>
        </header>

        <ReviewMoves positions={positions} ply={ply} onPick={go} />
        <WhyCard ply={ply} index={index} san={pos.san} byBot={byBot} reason={reason} bot={bot} turn={turn} />

        <footer className="play-panel-foot">
          <div className="review-nav" dir="ltr" role="group" aria-label={t('Move through the game')}>
            <button type="button" onClick={() => go(0)} disabled={ply === 0} title={t('First move')} aria-label={t('First move')}><ChevronFirst size={19} /></button>
            <button type="button" onClick={() => go(ply - 1)} disabled={ply === 0} title={t('Previous move')} aria-label={t('Previous move')}><ChevronLeft size={19} /></button>
            <button type="button" onClick={() => go(ply + 1)} disabled={atEnd} title={t('Next move')} aria-label={t('Next move')}><ChevronRight size={19} /></button>
            <button type="button" onClick={() => go(total)} disabled={atEnd} title={t('Last move')} aria-label={t('Last move')}><ChevronLast size={19} /></button>
          </div>
          <div className="play-tools">
            <button onClick={() => setFlipped(!flipped)} title={t('Flip board')} aria-label={t('Flip board')}><FlipVertical2 size={16} /></button>
            <button onClick={() => downloadPgn(game, bot, user)} title={t('Download PGN')} aria-label={t('Download PGN')}><Download size={16} /></button>
            <button onClick={copy} title={t('Copy PGN')} aria-label={t('Copy PGN')}><ClipboardCopy size={16} /></button>
            <span className="play-tools-meta">{ply ? t('Move {n} of {total}', { n: Math.ceil(ply / 2), total: Math.ceil(total / 2) }) : t('Start')}</span>
          </div>
        </footer>
      </aside>
    </div>
  );
}

function ReviewMoves({ positions, ply, onPick }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.querySelector('.is-last')?.scrollIntoView({ block: 'nearest' }); }, [ply]);
  const rows = [];
  for (let i = 1; i < positions.length; i += 2) {
    const cell = j => (j < positions.length
      ? <button type="button" className={`mv ${ply === j ? 'is-last' : ''}`} onClick={() => onPick(j)} aria-current={ply === j ? 'step' : undefined}>{positions[j].san}</button>
      : <span />);
    rows.push(<li key={i}><span className="mv-n">{(i + 1) / 2}</span>{cell(i)}{cell(i + 1)}</li>);
  }
  if (!rows.length) return <div className="play-moves is-empty"><p>{t('No moves were played in this game.')}</p></div>;
  return <ol className="play-moves review-moves" ref={ref} dir="ltr">{rows}</ol>;
}

/** Why the bot chose the move on the board, from the reasons stored when it played it. */
function WhyCard({ ply, index, san, byBot, reason, bot }) {
  const player = bot.username;
  if (ply === 0) return <div className="review-why is-quiet"><p>{t('Step through the game with the arrows below or the ← → keys. Click any move to jump to it.')}</p></div>;
  if (!byBot) return <div className="review-why is-quiet"><b><bdi dir="ltr">{moveLabel(index, san)}</bdi></b><p>{t('Your move. Step to one of {name}’s moves to see why it chose it.', { name: bot.name })}</p></div>;
  if (!reason) return <div className="review-why is-quiet"><b><bdi dir="ltr">{moveLabel(index, san)}</bdi></b><p>{t('No notes were saved for this move.')}</p></div>;
  const facts = [];
  if (reason.seen > 0) facts.push([History, tn(reason.seen, '{player} played this once in this exact position.', '{player} played this {n} times in this exact position.', { player })]);
  else if (reason.similar > 0) facts.push([History, tn(reason.similar, 'Like a move {player} made in a similar position.', 'Like moves {player} made in {n} similar positions.', { player })]);
  if (reason.trap) facts.push([Target, t('A trap {player} likes to set.', { player })]);
  if (reason.engineRank === 1) facts.push([Cpu, t('Also the engine’s top choice.')]);
  else if (reason.engineRank > 1) facts.push([Cpu, t('The engine ranked it number {n}.', { n: reason.engineRank })]);
  else facts.push([Cpu, t('Not an engine favourite: a human choice.')]);
  const motifs = (reason.motifs || []).filter(k => MOTIF[k]);
  return (
    <div className="review-why">
      <span className="review-why-kicker">{t('Why {name} played', { name: bot.name })}</span>
      <b className="review-why-move"><bdi dir="ltr">{moveLabel(index, san)}</bdi></b>
      <ul>{facts.map(([Icon, text]) => <li key={text}><Icon size={15} aria-hidden="true" /><span>{text}</span></li>)}</ul>
      {motifs.length > 0 && <p className="review-motifs"><Swords size={14} aria-hidden="true" />{motifs.map(k => <span key={k}>{t(MOTIF[k])}</span>)}</p>}
    </div>
  );
}
