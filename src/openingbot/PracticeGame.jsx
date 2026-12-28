import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Award, Check, Flag, Lock, RotateCcw, SearchCheck, Undo2, Repeat2 } from 'lucide-react';
import { Chess } from 'chess.js';
import { t } from '../i18n.js';
import Board from '../ui/Board.jsx';
import { usePremove } from '../ui/usePremove.js';
import { playEngines } from '../engine/pool.js';
import { bookSource, chooseComputerMove } from './opponent.js';
import { levelsIn } from './strength.js';
import { api, enc } from '../app/api.js';
import { Review } from '../bots/GameReview.jsx';
import { loadOpenings, openingOf } from '../bots/BotGame.jsx';
import { BotCrest, botName, LineRibbon, refreshBookBot, useBookBot } from './identity.jsx';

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
export function PracticeLock({ book, clientId, lesson = null, onUnlock, unlockLabel, onClose }) {
  const bot = useBookBot(book, clientId);
  const name = botName(book, bot);
  return (
    <div className="practice-lock">
      <span className="practice-lock-crest"><BotCrest book={book} size={76} /><span className="practice-lock-icon"><Lock size={15} /></span></span>
      <span className="spar-kicker">{t('Trained on this book')}</span>
      <h2>{lesson ? t('Play “{line}” against the {name}', { line: lesson.title, name }) : t('Practise this opening against the {name}', { name })}</h2>
      <p>{t('It learnt every line in “{title}” and plays them against you, then keeps playing at your level. Get the book to unlock it.', { title: book.title })}</p>
      <div className="practice-lock-actions">
        {onUnlock && <button className="btn btn-primary" onClick={onUnlock}>{unlockLabel}</button>}
        {onClose && <button className="btn btn-quiet" onClick={onClose}>{t('Not now')}</button>}
      </div>
    </div>
  );
}

/** The bot introduces itself: who it is, what it knows, and the game's settings. */
function Setup({ book, bot, name, lesson, line, initialMode, onStart }) {
  const min = book.practice?.minRating || 1000, max = book.practice?.maxRating || 1200;
  const levels = levelsIn(min, max);
  const [side, setSide] = useState(line?.side || 'w');
  const [mode, setMode] = useState(initialMode || 'free');
  const [rating, setRating] = useState(levels[Math.floor((levels.length - 1) / 2)]);
  useEffect(() => { if (line?.side) setSide(line.side); }, [line?.side]);
  const first = bot?.bot?.firstMoves || [];
  return (
    <div className="practice-setup">
      <div className="spar-card">
        <div className="spar-head">
          <BotCrest book={book} size={68} />
          <div>
            <span className="spar-kicker">{t('Trained on this book')}</span>
            <h2 dir="auto">{name}</h2>
            <p dir="auto">{t('Memorised every move in “{title}”.', { title: book.title })}</p>
          </div>
        </div>
        {line ? (
          <div className="spar-today">
            <span className="spar-label">{t('Today’s line')}</span>
            <b dir="auto">{lesson.title}</b>
            <LineRibbon target={line.main} hidden={mode === 'drill' ? (side === 'random' ? null : side) : null} compact />
            {line.mastered && <span className="spar-mastered"><Award size={14} /> {t('You have mastered this line')}</span>}
          </div>
        ) : (
          <>
            <ul className="spar-facts">
              {bot?.bot?.positions > 0 && <li><b>{bot.bot.positions}</b> {t('positions learnt from this book')}</li>}
              {first.length > 0 && <li>{t('Opens with')} <b dir="ltr">{first.slice(0, 3).map(san => `1.${san}`).join(' · ')}</b></li>}
              <li>{t('Then plays like a {min}–{max} player', { min, max })}</li>
            </ul>
            <p className="spar-note">{t('It can choose any line from the book — be ready for all of them.')}</p>
          </>
        )}
      </div>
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
        <div className="practice-choices is-two">
          <button type="button" className={mode === 'free' ? 'is-on' : ''} aria-pressed={mode === 'free'} onClick={() => setMode('free')}>
            <b>{t('Free game')}</b><small>{t('Play any move. Leave the book whenever you like.')}</small>
          </button>
          <button type="button" className={mode === 'drill' ? 'is-on' : ''} aria-pressed={mode === 'drill'} onClick={() => setMode('drill')}>
            <b>{t('Drill')}</b><small>{t('Play the book’s moves from memory. Mistakes are shown and taken back.')}</small>
          </button>
        </div>
      </fieldset>
      <fieldset className="practice-field">
        <legend>{t('Its level when the book ends')}</legend>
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

const pick = (list, n) => list[n % list.length];

/** What the bot says, in its own voice, about the game so far. */
function speech({ game, over, thinking, nudge, inBook, lesson, line }) {
  if (!game) return lesson ? t('I know this line by heart. Ready when you are.') : t('I learnt every line in this book. Pick your side and let’s play.');
  if (over) {
    if (game.stopped) return t('You know this line now. Come back for another round!');
    if (game.result.result === 'win') return t('Well played — you beat me fair and square.');
    if (game.result.result === 'loss') return game.resigned ? t('Don’t give up! Try it again.') : t('Good game! Want a rematch?');
    return t('A draw. Shall we go again?');
  }
  if (nudge?.kind === 'wrong') return t('That’s not what the book plays here. Try {san}.', { san: nudge.san });
  const n = game.moves.length;
  if (inBook) {
    if (thinking) return pick([t('Let me remember the book…'), t('I know this position…'), t('Page by page…')], n);
    if (!n) return t('Your move. The book is open.');
    const last = game.moves[n - 1];
    if (last.by === 'computer') return pick([t('Book move. I know this one.'), t('Straight from the book.'), t('Just like in the lesson.'), t('That’s what the book teaches.')], n);
    return t('Your move.');
  }
  const since = n - game.bookEnd;
  if (game.outAt !== null && since <= 2) return t('Ooh, you left the book! Now I have to think.');
  if (game.lineDone && since <= 2) return line ? t('That was the whole line. Now let’s play it out!') : t('That’s where the book stops. Let’s play it out!');
  if (thinking) return t('Hmm, let me think…');
  return t('No more book moves — I play like a {rating} player now.', { rating: game.rating });
}

/** A game against the book's practice computer. */
export default function PracticeGame({ book, clientId, user, lessonId = null, autostart = null, onOpenLine, onBack, onUnlock, unlockLabel, onSignIn, notify = () => {} }) {
  const canPlay = Boolean(book.owned || book.canManage);
  const bot = useBookBot(book, clientId);
  const name = botName(book, bot);
  const asked = lessonId ? book.lessons?.find(l => String(l.id) === String(lessonId)) || null : null;
  const line = asked && bot ? bot.line(asked.id) : null;
  // A lesson without a line to play (it changed since the link was made) opens the whole book's bot.
  const lesson = asked && (!bot || line) ? asked : null;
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
  const book$ = useMemo(() => bookSource(book.id, clientId, lesson ? lesson.id : null), [book.id, clientId, lesson?.id]);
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
    setGame({ id: Date.now(), ...settings, moves: [], bookEnd: null, outAt: null, lineDone: false, mistakes: 0, result: null });
  };

  // "Play this line" and "Drill it" from a lesson start the game at once, from the lesson's side.
  const autostarted = useRef(false);
  useEffect(() => {
    if (!autostart || autostarted.current || game || !canPlay || (lesson && !line)) return;
    autostarted.current = true;
    const levels = levelsIn(book.practice?.minRating || 1000, book.practice?.maxRating || 1200);
    start({ userColor: line?.side || 'w', mode: autostart, rating: levels[Math.floor((levels.length - 1) / 2)] });
  }, [autostart, line, game, canPlay]); // eslint-disable-line react-hooks/exhaustive-deps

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
        const reply = await chooseComputerMove({ fen, book: book$, rating: game.rating, engines: playEngines(), history: game.moves.map(m => m.uci) });
        await sleep(Math.max(0, (reply.fromBook ? between(350, 750) : between(500, 1300)) - (Date.now() - startedAt)));
        if (cancelled || gameRef.current?.id !== game.id) return;
        const c = new Chess(fen);
        const move = c.move({ from: reply.uci.slice(0, 2), to: reply.uci.slice(2, 4), promotion: reply.uci[4] });
        setGame(current => {
          if (!current || current.id !== game.id || current.moves.length !== game.moves.length) return current;
          const bookEnd = current.bookEnd ?? (reply.fromBook ? null : current.moves.length);
          const lineDone = current.lineDone || (current.bookEnd === null && !reply.fromBook);
          return finish({ ...current, bookEnd, lineDone, moves: [...current.moves, { san: move.san, from: move.from, to: move.to, uci: move.from + move.to + (move.promotion || ''), by: 'computer', book: reply.fromBook }] }, c);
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
      lineDone: current.lineDone || (inBook && !userBook.length),
      outAt: current.outAt ?? (leftBook && userBook.length ? current.moves.length : null),
      moves: [...current.moves, { san: move.san, from: move.from, to: move.to, uci, by: 'you', book: Boolean(known) }],
    }, c));
    return true;
  };

  // A move chosen while the computer thinks is played as soon as it answers.
  const myPly = game && !over ? game.moves.length + (userTurn ? 0 : 1) : null;
  const premove = usePremove({ gameId: game && !over ? game.id : null, color: game?.userColor, ply: myPly, ready: Boolean(userTurn && userBook !== null), play: onMove });

  const takeBack = () => {
    if (!game || thinking) return;
    // Back to before the student's last move: the computer's reply goes too.
    const moves = [...game.moves];
    while (moves.length && moves.at(-1).by === 'computer') moves.pop();
    if (moves.length) moves.pop();
    setNudge(null);
    const backInBook = game.bookEnd !== null && game.bookEnd >= moves.length;
    setGame({ ...game, moves, result: null, resigned: false, bookEnd: backInBook ? null : game.bookEnd, outAt: backInBook ? null : game.outAt, lineDone: backInBook ? false : game.lineDone });
  };
  const resign = () => setGame(current => ({ ...current, resigned: true, result: { result: 'loss', how: t('by resignation') } }));
  // After the whole line, the student may stop there instead of playing on.
  const stop = () => setGame(current => ({ ...current, stopped: true, result: { result: 'draw', how: '', stopped: true } }));

  // A finished game goes to the player's history, where it can be reviewed later too.
  useEffect(() => {
    if (!game?.result) { setSaved(null); setReviewing(false); return; }
    if (!user) { setSaved({ status: 'signin' }); return; }
    let live = true;
    setSaved({ status: 'saving' });
    const bookPlies = game.bookEnd ?? game.moves.length;
    api(`/api/books/${enc(book.id)}/practice/games`, { method: 'POST', body: { userColor: game.userColor, moves: game.moves.map(m => m.uci), resigned: game.resigned === true, stopped: game.stopped === true, mode: game.mode, rating: game.rating, bookPlies, mistakes: game.mistakes, botName: name, ...(line ? { lessonId: lesson.id, lessonTitle: lesson.title } : {}) } })
      .then(stored => { if (live) { setSaved({ status: 'saved', game: stored }); if (stored.practice?.mastered) refreshBookBot(book.id); } })
      .catch(() => { if (live) setSaved({ status: 'failed' }); });
    return () => { live = false; };
  }, [game?.id, Boolean(game?.result)]); // eslint-disable-line react-hooks/exhaustive-deps

  const last = game?.moves.at(-1);
  const bookPlies = game ? (game.bookEnd ?? game.moves.length) : 0;
  const orientation = ((game ? game.userColor : line?.side) === 'b') !== flipped ? 'black' : 'white';

  const say = speech({ game, over, thinking, nudge, inBook, lesson, line });
  const mastered = Boolean(saved?.game?.practice?.mastered);
  const lineFinished = Boolean(line && game?.lineDone && game.outAt === null);
  const nextLine = line && bot ? (() => {
    const at = book.lessons.findIndex(l => String(l.id) === String(lesson.id));
    return book.lessons.slice(at + 1).find(l => bot.line(l.id)) || null;
  })() : null;

  const results = { win: t('You won'), loss: t('You lost'), draw: t('Draw') };

  return (
    <div className="page practice-page">
      <header className="practice-head">
        <button className="btn btn-quiet btn-sm" onClick={onBack}><ArrowLeft size={16} className="flip-rtl" /> {t('Back')}</button>
        <BotCrest book={book} size={44} seal={false} />
        <div>
          <h1 dir="auto">{name}</h1>
          <p className="muted" dir="auto">{lesson ? `${lesson.title} · ${book.title}` : t('Trained on “{title}”', { title: book.title })}</p>
        </div>
      </header>
      {locked ? (
        <PracticeLock book={book} clientId={clientId} lesson={lesson} onUnlock={onUnlock} unlockLabel={unlockLabel} />
      ) : reviewing && saved?.game ? (
        <div className="practice-review">
          <Review game={saved.game} bot={saved.game.opponent} user={user} opening={openingOf(saved.game.moves, openings)} openings={openings} notify={notify} onBack={() => setReviewing(false)} />
        </div>
      ) : (
        <div className={`practice-layout ${game ? '' : 'is-setup'}`}>
          <div className="practice-board-col">
            <div className={`bot-seat ${inBook && game ? 'is-book' : ''} ${nudge?.kind === 'wrong' ? 'is-warn' : ''}`}>
              <BotCrest book={book} size={40} seal={false} className={thinking ? 'is-thinking' : ''} />
              <div className="bot-bubble">
                <b dir="auto">{name}{game && !inBook ? <span className="bot-level">{game.rating}</span> : null}</b>
                <p role="status" aria-live="polite" dir="auto">{thinking && <span className="play-dots" aria-hidden="true"><i /><i /><i /></span>}{say}</p>
              </div>
            </div>
            {game && (game.moves.length > 0 || line) && (
              <LineRibbon target={line?.main || null} played={game.moves} bookPlies={game.bookEnd} hidden={game.mode === 'drill' ? game.userColor : null} done={lineFinished} outAt={game.outAt} />
            )}
            <Board
              fen={fen} orientation={orientation} movable={userTurn && userBook !== null ? game.userColor : false} onMove={onMove} premove={premove}
              lastMove={last ? [last.from, last.to] : null} arrows={nudge?.arrow ? [nudge.arrow] : []} label={t('Practice board')} size="lg"
            />
          </div>
          <aside className="practice-panel">
            {!game ? <Setup key={lesson?.id || 'book'} book={book} bot={bot} name={name} lesson={lesson} line={line} initialMode={autostart} onStart={start} /> : (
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
                    {mastered && <span className="mastery-stamp" role="img" aria-label={t('Line mastered')}><Award size={18} /> {t('Line mastered')}</span>}
                    <b>{game.stopped ? t('Line complete') : `${results[game.result.result]} ${game.result.how}`}</b>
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
                      {nextLine && onOpenLine && <button className="btn" onClick={() => onOpenLine(nextLine.id, game.mode)}>{t('Next line')} <ArrowRight size={16} className="flip-rtl" /></button>}
                    </div>
                  </div>
                ) : (
                  <div className="practice-actions">
                    <button className="btn" onClick={takeBack} disabled={thinking || !game.moves.some(m => m.by === 'you')}><Undo2 size={16} /> {t('Take back')}</button>
                    <button className="btn" onClick={() => setFlipped(f => !f)}>{t('Flip board')}</button>
                    {lineFinished
                      ? <button className="btn btn-gold" onClick={stop}><Check size={16} /> {t('Stop here')}</button>
                      : <button className="btn btn-quiet" onClick={resign} disabled={!game.moves.length}><Flag size={16} /> {t('Resign')}</button>}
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
