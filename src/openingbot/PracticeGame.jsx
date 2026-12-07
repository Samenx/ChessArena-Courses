import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Check, Cpu, Flag, Lock, RotateCcw, SearchCheck, Undo2, Repeat2 } from 'lucide-react';
import { Chess } from 'chess.js';
import { t } from '../i18n.js';
import Board from '../ui/Board.jsx';
import { playEngines } from '../engine/pool.js';
import { bookSource, chooseComputerMove } from './opponent.js';
import { levelsIn } from './strength.js';
import { api, enc } from '../app/api.js';
import { Review } from '../bots/GameReview.jsx';
import { loadOpenings, openingOf } from '../bots/BotGame.jsx';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const between = (a, b) => a + Math.random() * (b - a);

function resultOf(chess, userColor) {
  if (chess.isCheckmate()) return chess.turn() === userColor ? { result: 'loss', how: t('by checkmate') } : { result: 'win', how: t('by checkmate') };
  if (chess.isStalemate()) return { result: 'draw', how: t('by stalemate') };
  if (chess.isThreefoldRepetition()) return { result: 'draw', how: t('by repetition') };
  if (chess.isInsufficientMaterial()) return { result: 'draw', how: t('by insufficient material') };
  if (chess.isDraw()) return { result: 'draw', how: t('by the fifty-move rule') };
  return null;
}

/** Shown instead of the game to someone who does not have the book. */
export function PracticeLock({ book, onUnlock, unlockLabel, onClose }) {
  return (
    <div className="practice-lock">
      <span className="practice-lock-icon" aria-hidden="true"><Lock size={22} /></span>
      <h2>{t('Practise this opening against a computer')}</h2>
      <p>{t('The computer plays the lines taught in “{title}”, then plays on at a level you choose. Get the book to unlock it.', { title: book.title })}</p>
      <div className="practice-lock-actions">
        {onUnlock && <button className="btn btn-primary" onClick={onUnlock}>{unlockLabel}</button>}
        {onClose && <button className="btn btn-quiet" onClick={onClose}>{t('Not now')}</button>}
      </div>
    </div>
  );
}

function Setup({ book, onStart }) {
  const min = book.practice?.minRating || 1000, max = book.practice?.maxRating || 1200;
  const levels = levelsIn(min, max);
  const [side, setSide] = useState('w');
  const [mode, setMode] = useState('free');
  const [rating, setRating] = useState(levels[Math.floor((levels.length - 1) / 2)]);
  return (
    <div className="practice-setup">
      <fieldset className="practice-field">
        <legend>{t('Your side')}</legend>
        <div className="practice-choices is-three">
          {[['w', t('White')], ['random', t('Random')], ['b', t('Black')]].map(([value, label]) => (
            <button key={value} type="button" className={side === value ? 'is-on' : ''} aria-pressed={side === value} onClick={() => setSide(value)}>
              <span className={`practice-side-dot is-${value}`} aria-hidden="true" />{label}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="practice-field">
        <legend>{t('Mode')}</legend>
        <div className="practice-choices">
          <button type="button" className={mode === 'free' ? 'is-on' : ''} aria-pressed={mode === 'free'} onClick={() => setMode('free')}>
            <b>{t('Free game')}</b><small>{t('Play any move. The computer follows the book, then plays on.')}</small>
          </button>
          <button type="button" className={mode === 'drill' ? 'is-on' : ''} aria-pressed={mode === 'drill'} onClick={() => setMode('drill')}>
            <b>{t('Drill')}</b><small>{t('While the book has a move, you must play it. Wrong moves are shown and taken back.')}</small>
          </button>
        </div>
      </fieldset>
      <fieldset className="practice-field">
        <legend>{t('Computer level after the book')}</legend>
        <div className="practice-levels" role="radiogroup">
          {levels.map(level => (
            <button key={level} type="button" role="radio" aria-checked={rating === level} className={rating === level ? 'is-on' : ''} onClick={() => setRating(level)}>{level}</button>
          ))}
        </div>
      </fieldset>
      <button className="btn btn-primary btn-lg btn-block" onClick={() => onStart({ userColor: side === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : side, mode, rating })}>{t('Start the game')}</button>
    </div>
  );
}

/** A game against the book's practice computer. */
export default function PracticeGame({ book, clientId, user, onBack, onUnlock, unlockLabel, onSignIn, notify = () => {} }) {
  const canPlay = Boolean(book.owned || book.canManage);
  const [game, setGame] = useState(null); // { userColor, mode, rating, moves: [{ san, from, to, fen, by, book }], bookEnd, mistakes, result, resigned }
  const [userBook, setUserBook] = useState(null); // book moves for the student's turn, null while loading
  const [thinking, setThinking] = useState(false);
  const [nudge, setNudge] = useState(null);
  const [flipped, setFlipped] = useState(false);
  const [error, setError] = useState('');
  const [locked, setLocked] = useState(!canPlay);
  const [saved, setSaved] = useState(null); // { status: 'saving' | 'saved' | 'failed' | 'signin', game }
  const [reviewing, setReviewing] = useState(false);
  const [openings, setOpenings] = useState(null);
  useEffect(() => { loadOpenings().then(setOpenings); }, []);
  const book$ = useMemo(() => bookSource(book.id, clientId), [book.id, clientId]);
  const gameRef = useRef(game);
  gameRef.current = game;

  const chess = useMemo(() => {
    const c = new Chess();
    for (const m of game?.moves || []) c.move(m.san);
    return c;
  }, [game?.moves]);
  const fen = chess.fen();
  const over = Boolean(game?.result);
  const userTurn = game && !over && chess.turn() === game.userColor;
  const inBook = game && game.bookEnd === null;

  const fail = e => { if (e?.status === 403) setLocked(true); else setError(e?.message || t('Something went wrong.')); };

  const start = settings => {
    setNudge(null); setError(''); setFlipped(false);
    setGame({ id: Date.now(), ...settings, moves: [], bookEnd: null, mistakes: 0, result: null });
  };

  const finish = (next, c) => {
    const ended = resultOf(c, next.userColor);
    return ended ? { ...next, result: ended } : next;
  };

  // The computer's turn.
  useEffect(() => {
    if (!game || over || chess.turn() === game.userColor) return undefined;
    let cancelled = false;
    setThinking(true);
    (async () => {
      const startedAt = Date.now();
      try {
        const reply = await chooseComputerMove({ fen, book: book$, rating: game.rating, engines: playEngines() });
        await sleep(Math.max(0, (reply.fromBook ? between(350, 750) : between(500, 1300)) - (Date.now() - startedAt)));
        if (cancelled || gameRef.current?.id !== game.id) return;
        const c = new Chess(fen);
        const move = c.move({ from: reply.uci.slice(0, 2), to: reply.uci.slice(2, 4), promotion: reply.uci[4] });
        setGame(current => {
          if (!current || current.id !== game.id || current.moves.length !== game.moves.length) return current;
          const bookEnd = current.bookEnd ?? (reply.fromBook ? null : current.moves.length);
          return finish({ ...current, bookEnd, moves: [...current.moves, { san: move.san, from: move.from, to: move.to, uci: move.from + move.to + (move.promotion || ''), by: 'computer', book: reply.fromBook }] }, c);
        });
      } catch (e) { if (!cancelled) fail(e); }
      finally { if (!cancelled) setThinking(false); }
    })();
    return () => { cancelled = true; };
  }, [game?.id, game?.moves.length, over]); // eslint-disable-line react-hooks/exhaustive-deps

  // The student's turn: load the book's moves for the position first, to check them at once.
  useEffect(() => {
    setUserBook(null);
    if (!userTurn) return undefined;
    let cancelled = false;
    book$(fen).then(moves => { if (!cancelled) setUserBook(moves); }).catch(e => { if (!cancelled) { setUserBook([]); fail(e); } });
    return () => { cancelled = true; };
  }, [fen, userTurn]); // eslint-disable-line react-hooks/exhaustive-deps

  const onMove = (from, to, promotion) => {
    if (!userTurn || userBook === null) return false;
    const c = new Chess(fen);
    let move;
    try { move = c.move({ from, to, promotion: promotion || 'q' }); } catch { return false; }
    if (!move) return false;
    const uci = move.from + move.to + (move.promotion || '');
    const known = userBook.find(m => m.uci === uci);
    if (game.mode === 'drill' && inBook && userBook.length && !known) {
      const expected = userBook[0];
      setNudge({ kind: 'wrong', san: expected.san, others: userBook.length - 1, arrow: { from: expected.uci.slice(0, 2), to: expected.uci.slice(2, 4), color: 'green' } });
      setGame(current => ({ ...current, mistakes: current.mistakes + 1 }));
      return false;
    }
    const leftBook = inBook && (!userBook.length || !known);
    setNudge(leftBook && userBook.length ? { kind: 'left', san: userBook[0].san } : null);
    setGame(current => finish({
      ...current,
      bookEnd: current.bookEnd ?? (leftBook ? current.moves.length : null),
      moves: [...current.moves, { san: move.san, from: move.from, to: move.to, uci, by: 'you', book: Boolean(known) }],
    }, c));
    return true;
  };

  const takeBack = () => {
    if (!game || thinking) return;
    // Back to before the student's last move: the computer's reply goes too.
    const moves = [...game.moves];
    while (moves.length && moves.at(-1).by === 'computer') moves.pop();
    if (moves.length) moves.pop();
    setNudge(null);
    setGame({ ...game, moves, result: null, bookEnd: game.bookEnd !== null && game.bookEnd >= moves.length ? null : game.bookEnd });
  };
  const resign = () => setGame(current => ({ ...current, resigned: true, result: { result: 'loss', how: t('by resignation') } }));

  // A finished game goes to the player's history, where it can be reviewed later too.
  useEffect(() => {
    if (!game?.result) { setSaved(null); setReviewing(false); return; }
    if (!user) { setSaved({ status: 'signin' }); return; }
    let live = true;
    setSaved({ status: 'saving' });
    const bookPlies = game.bookEnd ?? game.moves.length;
    api(`/api/books/${enc(book.id)}/practice/games`, { method: 'POST', body: { userColor: game.userColor, moves: game.moves.map(m => m.uci), resigned: game.resigned === true, mode: game.mode, rating: game.rating, bookPlies, mistakes: game.mistakes } })
      .then(stored => { if (live) setSaved({ status: 'saved', game: stored }); })
      .catch(() => { if (live) setSaved({ status: 'failed' }); });
    return () => { live = false; };
  }, [game?.id, Boolean(game?.result)]); // eslint-disable-line react-hooks/exhaustive-deps

  const last = game?.moves.at(-1);
  const bookPlies = game ? (game.bookEnd ?? game.moves.length) : 0;
  const orientation = (game?.userColor === 'b') !== flipped ? 'black' : 'white';

  let status;
  if (!game) status = <><BookOpen size={16} /> {t('Choose your side and press Start. The computer opens with the book’s lines.')}</>;
  else if (over) status = <><Flag size={16} /> {t('Game over.')} {game.result.result === 'win' ? t('You won') : game.result.result === 'loss' ? t('You lost') : t('Draw')} {game.result.how}</>;
  else if (nudge?.kind === 'wrong') status = <span className="is-warn">{nudge.others > 0 ? t('Not the book’s move here. The book plays {san} (or another move it teaches). Try again.', { san: nudge.san }) : t('Not the book’s move here. The book plays {san}. Try again.', { san: nudge.san })}</span>;
  else if (thinking) status = <><span className="play-dots" aria-hidden="true"><i /><i /><i /></span> {t('The computer is thinking…')}</>;
  else if (inBook) status = <><BookOpen size={16} /> {userTurn ? t('Your move — you are in the book’s lines.') : t('In the book’s lines.')}</>;
  else status = <><Cpu size={16} /> {nudge?.kind === 'left' ? t('You left the book (it plays {san} here). The computer now plays at about {rating}.', { san: nudge.san, rating: game.rating }) : t('The book’s lines end here. The computer now plays at about {rating}.', { rating: game.rating })}</>;

  const results = { win: t('You won'), loss: t('You lost'), draw: t('Draw') };

  return (
    <div className="page practice-page">
      <header className="practice-head">
        <button className="btn btn-quiet btn-sm" onClick={onBack}><ArrowLeft size={16} className="flip-rtl" /> {t('Back')}</button>
        <div>
          <h1>{t('Practise the opening')}</h1>
          <p className="muted" dir="auto">{book.title}</p>
        </div>
      </header>
      {locked ? (
        <PracticeLock book={book} onUnlock={onUnlock} unlockLabel={unlockLabel} />
      ) : reviewing && saved?.game ? (
        <div className="practice-review">
          <Review game={saved.game} bot={saved.game.opponent} user={user} opening={openingOf(saved.game.moves, openings)} openings={openings} notify={notify} onBack={() => setReviewing(false)} />
        </div>
      ) : (
        <div className={`practice-layout ${game ? '' : 'is-setup'}`}>
          <div className="practice-board-col">
            <p className={`practice-status ${inBook ? 'is-book' : ''}`} role="status">{status}</p>
            <Board
              fen={fen} orientation={orientation} movable={userTurn && userBook !== null ? game.userColor : false} onMove={onMove}
              lastMove={last ? [last.from, last.to] : null} arrows={nudge?.arrow ? [nudge.arrow] : []} label={t('Practice board')} size="lg"
            />
          </div>
          <aside className="practice-panel">
            {!game ? <Setup book={book} onStart={start} /> : (
              <>
                <div className="practice-facts">
                  <span>{game.userColor === 'w' ? t('You play White') : t('You play Black')}</span>
                  <span>{game.mode === 'drill' ? t('Drill') : t('Free game')}</span>
                  <span>{t('Level {rating}', { rating: game.rating })}</span>
                </div>
                <ol className="practice-moves" dir="ltr" aria-label={t('Moves')}>
                  {game.moves.map((m, i) => (
                    <li key={i} className={`${m.book ? 'is-book' : ''} ${i === game.moves.length - 1 ? 'is-last' : ''}`}>
                      {i % 2 === 0 && <span className="practice-num">{i / 2 + 1}.</span>}{m.san}
                    </li>
                  ))}
                </ol>
                <p className="practice-legend muted small"><span className="practice-book-dot" aria-hidden="true" /> {t('Book move')}</p>
                {over ? (
                  <div className={`practice-result is-${game.result.result}`} role="status">
                    <b>{results[game.result.result]} {game.result.how}</b>
                    <span>{Math.ceil(bookPlies / 2) === 1 ? t('You stayed in the book for 1 move.') : t('You stayed in the book for {n} moves.', { n: Math.ceil(bookPlies / 2) })}</span>
                    <span className="practice-saved">
                      {saved?.status === 'saving' && t('Saving the game…')}
                      {saved?.status === 'saved' && <><Check size={14} /> {t('Saved to My games.')}</>}
                      {saved?.status === 'failed' && t('The game could not be saved.')}
                      {saved?.status === 'signin' && <>{t('Sign in to keep your games and review them.')} {onSignIn && <button className="link" onClick={onSignIn}>{t('Sign in')}</button>}</>}
                    </span>
                    {game.mode === 'drill' && <span>{game.mistakes === 0 ? t('No mistakes in the book’s lines.') : t('Mistakes in the book’s lines: {n}', { n: game.mistakes })}</span>}
                    <div className="practice-actions">
                      {saved?.status === 'saved' && <button className="btn btn-primary" onClick={() => setReviewing(true)}><SearchCheck size={16} /> {t('Review the game')}</button>}
                      <button className={`btn ${saved?.status === 'saved' ? '' : 'btn-primary'}`} onClick={() => start({ userColor: game.userColor, mode: game.mode, rating: game.rating })}><Repeat2 size={16} /> {t('Play again')}</button>
                      <button className="btn" onClick={() => setGame(null)}><RotateCcw size={16} /> {t('New settings')}</button>
                    </div>
                  </div>
                ) : (
                  <div className="practice-actions">
                    <button className="btn" onClick={takeBack} disabled={thinking || !game.moves.some(m => m.by === 'you')}><Undo2 size={16} /> {t('Take back')}</button>
                    <button className="btn" onClick={() => setFlipped(f => !f)}>{t('Flip board')}</button>
                    <button className="btn btn-quiet" onClick={resign} disabled={!game.moves.length}><Flag size={16} /> {t('Resign')}</button>
                  </div>
                )}
                {game.mode === 'drill' && !over && <p className="muted small">{t('Mistakes in the book’s lines: {n}', { n: game.mistakes })}</p>}
              </>
            )}
            {error && <p className="field-error" role="alert">{error}</p>}
          </aside>
        </div>
      )}
    </div>
  );
}
