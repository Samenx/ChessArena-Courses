import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Eye, Flag, Megaphone, Play, RotateCcw } from 'lucide-react';
import { t, tn, translate } from '../i18n.js';
import { goodMoment } from '../app/moments.js';
import ExerciseStep from '../reader/ExerciseStep.jsx';
import { EmptyState } from '../ui/common.jsx';
import { KingGlyph } from '../ui/pieces.jsx';
import Prose from '../ui/Prose.jsx';
import { playCompleteSound, playMissSound } from '../ui/sound.js';
import Art, { Lineup, Piece, Summit } from './Art.jsx';
import { RANKS, placeOf, rankIndex } from './ranks.js';
import { climbBoost, ratingChange } from './rating.js';
import { localizeStep } from './text.js';
import { wordsOf } from './themes.js';
import usePuzzles from './usePuzzles.js';

/*
 * The Puzzles page: a climb from pawn to king, by rating. Every puzzle is an opponent: solving it is a win (1–0),
 * a hint makes it a draw, a wrong move loses. Lost puzzles hold the points they took until the learner beats
 * them. There is one Elo for every category. The categories come from the Studio; each has its own poster.
 */

const signed = n => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const SCORE = { win: '1–0', draw: '½–½', loss: '0–1', back: '1–0' };
const resultText = result => ({ win: t('solved'), draw: t('solved with a hint'), loss: t('missed'), back: t('rematch won') })[result];

const say = (item, field, language) => wordsOf(item, field, language, translate);
const findTheme = (puzzles, key) => puzzles.categories.flatMap(category => category.themes).find(theme => theme.key === key) || null;

const World = ({ className = '', children }) => <div className="pz"><div className={`page puzzles ${className}`}>{children}</div></div>;

export default function Puzzles({ user, view, play, language, go, open, notify, onSignIn }) {
  const puzzles = usePuzzles(user);
  const back = () => go('puzzleHome');
  if (puzzles.state === 'loading') return <div className="page loading" aria-busy="true"><span className="spinner" /></div>;
  if (puzzles.state === 'error') return <div className="page"><EmptyState page glyph={<KingGlyph />} title={t('The puzzles could not be loaded')} action={<button className="btn" onClick={puzzles.reload}>{t('Try again')}</button>}>{t('Check your internet connection, then try again.')}</EmptyState></div>;
  if (!puzzles.total) {
    return (
      <div className="page"><EmptyState page glyph={<KingGlyph />} title={t('No puzzles here yet')} action={user?.role === 'admin' && <button className="btn btn-primary" onClick={() => go('editor')}>{t('Open the Studio')}</button>}>{t('New puzzles are on their way.')}</EmptyState></div>
    );
  }
  const theme = view === 'play' ? findTheme(puzzles, play) : null;
  const known = theme || play === 'mixed' || play === 'rematch';
  if (view === 'play' && known) return puzzles.me ? <Game key={play} play={play} theme={theme} puzzles={puzzles} language={language} onBack={back} notify={notify} /> : <Gate play={play} theme={theme} language={language} onBack={back} onSignIn={() => onSignIn(play)} />;
  return <Lobby puzzles={puzzles} language={language} open={id => (user ? open(id) : onSignIn(id))} />;
}

/** A visitor opened a category: what it is, and the way in. */
function Gate({ play, theme, language, onBack, onSignIn }) {
  return (
    <World className="pz-gate">
      <button type="button" className="btn btn-quiet btn-sm" onClick={onBack}><ArrowLeft size={15} className="flip-rtl" /> {t('All puzzles')}</button>
      <section>
        {theme ? <Art name={theme.art} color={theme.color} /> : play === 'rematch' ? <Art name="rematch" color="red" /> : <Art name="mixed" />}
        <div>
          <h1>{theme ? say(theme, 'name', language) : play === 'rematch' ? t('Rematches') : t('Mixed puzzles')}</h1>
          {theme?.about && <p className="pz-gate-about">{say(theme, 'about', language)}</p>}
          <p>{t('Sign in to play, so your Elo is saved. It is free.')}</p>
          <button type="button" className="btn btn-primary btn-lg" onClick={onSignIn}>{t('Sign in and play')}</button>
        </div>
      </section>
    </World>
  );
}

/* ---------- The lobby ---------- */

/** The last results as a scoresheet writes them, oldest first. */
function Results({ history }) {
  return (
    <ol className="pz-marks" aria-label={t('Your last puzzles')} dir="ltr">
      {history.slice(-10).map((item, i) => <li key={i} className={`is-${item.result}`}><span className="sr-only">{resultText(item.result)}, {item.rating}</span><span aria-hidden="true">{item.result === 'loss' ? '0' : item.result === 'draw' ? '½' : '1'}</span></li>)}
    </ol>
  );
}

function Lobby({ puzzles, language, open }) {
  const { me, categories, rematches } = puzzles;
  const place = placeOf(me?.rating ?? 0);
  return (
    <World>
      <header className="pz-hero">
        <Summit rank={place.rank.key} />
        <div className="pz-hud">
          {me ? (
            <>
              <h1>{t('Puzzles')}</h1>
              <p className="pz-elo"><b dir="ltr">{me.rating}</b><span>{t('Your Elo')}</span></p>
              <p className="pz-way"><span className="pz-way-bar" style={{ '--at': place.at }}><i /></span>{place.next ? t('{n} more to become a {rank}', { n: place.left, rank: t(place.next.name) }) : t('You are a king. There is no higher rank.')}</p>
              {me.played < 10 && place.next && <p className="pz-how">{t('Every puzzle you solve raises your Elo and brings you closer to the next piece.')}</p>}
              {me.history.length > 0 && <Results history={me.history} />}
            </>
          ) : (
            <>
              <h1 className="is-long">{t('Start as a pawn. Finish as a king.')}</h1>
              <p className="pz-lede">{t('Solve puzzles to raise your Elo. Every few hundred points turn you into a stronger piece.')}</p>
            </>
          )}
        </div>
      </header>
      <ol className="pz-ranks" aria-label={t('The ranks')}>
        {RANKS.map((rank, i) => <li key={rank.key} className={i === place.index ? 'is-here' : i < place.index ? 'is-past' : ''} aria-current={me && i === place.index ? 'step' : undefined}><b>{t(rank.name)}</b><span dir="ltr">{rank.from}</span></li>)}
      </ol>

      <section className="pz-mixed" aria-labelledby="pz-mixed">
        <Lineup />
        <div>
          <h2 id="pz-mixed">{t('Mixed puzzles')}</h2>
          <p>{t('Every idea, at your level. Nobody tells you what to look for.')}</p>
          <button type="button" className="btn btn-primary btn-lg" onClick={() => open('mixed')}>{me && <Play size={17} className="flip-rtl" />} {me ? t('Play') : t('Sign in and play')}</button>
        </div>
      </section>

      {me?.played > 0 && (
        <section className="pz-deals" aria-label={t('Your record')}>
          <button type="button" className="pz-deal" disabled={!rematches?.ready} onClick={() => open('rematch')}>
            <Art name="rematch" color="red" />
            <span><b>{t('Rematches')}</b><small>{rematches?.ready ? `${tn(rematches.ready, '{n} puzzle beat you and waits.', '{n} puzzles beat you and wait.')} ${t('Points to win back: {n}', { n: rematches.points })}` : rematches?.waiting ? t('The puzzles that beat you are resting. Come back in a few minutes.') : t('No puzzle holds your points.')}</small></span>
          </button>
          <dl>
            <div><dt>{t('Strongest beaten')}</dt><dd dir="ltr">{me.bestWin || '–'}</dd></div>
            <div><dt>{t('Best streak')}</dt><dd dir="ltr">{me.bestStreak}</dd></div>
            <div><dt>{t('Puzzles solved')}</dt><dd dir="ltr">{me.won}/{me.played}</dd></div>
          </dl>
        </section>
      )}

      {categories.map(category => (
        <section key={category.key} className="pz-group" aria-labelledby={`pz-${category.key}`}>
          <h2 id={`pz-${category.key}`}>{say(category, 'name', language)}</h2>
          <ul>{category.themes.map((theme, i) => <Tile key={theme.key} theme={theme} language={language} across={across(category.themes.length, i)} open={open} />)}</ul>
        </section>
      ))}
    </World>
  );
}

/** How many tiles share this one's row on a wide screen: rows of at most five, the longer rows last. */
function across(count, index) {
  const rows = Math.ceil(count / 5), short = Math.floor(count / rows), shortRows = rows - (count % rows);
  return Math.max(3, index < shortRows * short ? short : short + 1);
}

function Tile({ theme, language, across: n, open }) {
  const follow = event => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return; event.preventDefault(); open(theme.key); };
  return (
    <li style={{ '--across': n }} className={n === 3 ? 'is-wide' : ''}>
      <a href={`/puzzles/play/${theme.key}`} onClick={follow}>
        <span className="pz-frame"><Art name={theme.art} color={theme.color} /></span>
        <b>{say(theme, 'name', language)}</b>
        {theme.about && <span className="pz-about">{say(theme, 'about', language)}</span>}
      </a>
    </li>
  );
}

/* ---------- The game ---------- */

function lostWhen(at) {
  const days = Math.floor((Date.now() - new Date(at).getTime()) / 86_400_000);
  return days < 1 ? t('This one beat you earlier today.') : tn(days, 'This one beat you {n} day ago.', 'This one beat you {n} days ago.');
}

/** You against the puzzle: both ratings, what is at stake, then the result. */
function Scoreboard({ me, puzzle, stakes, called, outcome, theme, rematch }) {
  const change = outcome && outcome.delta !== null ? outcome.delta : null;
  return (
    <div className={`pz-score ${outcome ? `is-${outcome.result}` : ''} ${called && !outcome ? 'is-called' : ''}`}>
      <div><span className="pz-portrait"><Piece name={placeOf(me.rating).rank.key} /></span><p><span>{t('You')}</span><b dir="ltr">{me.rating}</b></p></div>
      <div className="pz-score-mid" aria-live="polite">
        {outcome
          ? <><strong dir="ltr">{SCORE[outcome.result]}</strong>{change !== null && <em dir="ltr" key={change} className={change > 0 ? 'is-up' : change < 0 ? 'is-down' : ''}>{signed(change)}</em>}</>
          : stakes
            ? <span className="pz-stakes"><span>{t('Solve it')} <b dir="ltr">{signed(stakes.win)}</b></span><span>{t('Miss it')} <b dir="ltr">{signed(stakes.loss)}</b></span></span>
            : <span className="pz-stakes"><span>{t('For practice')}</span></span>}
      </div>
      <div><p><span>{t('This puzzle')}</span><b dir="ltr">{puzzle.rating}</b></p>{rematch ? <Art name="rematch" color="red" /> : theme ? <Art name={theme.art} color={theme.color} /> : <Art name="mixed" />}</div>
    </div>
  );
}

function Game({ play, theme, puzzles, language, onBack, notify }) {
  const mode = play === 'rematch' ? 'rematch' : null;
  const [round, setRound] = useState({ state: 'loading', n: 0 });
  const ahead = useRef(null); // the next puzzle, asked for while the learner reads the explanation
  const alive = useRef(true);
  const ask = () => puzzles.next({ theme: theme?.key || null, mode, language });
  const advance = async () => {
    const waiting = ahead.current || ask();
    ahead.current = null;
    setRound(old => ({ ...old, state: old.puzzle ? 'turning' : 'loading' }));
    try {
      const answer = await waiting;
      if (!alive.current) return;
      setRound(old => ({ ...answer, state: answer.puzzle ? 'ready' : 'empty', n: old.n + 1 }));
      window.scrollTo({ top: 0 });
    } catch {
      if (alive.current) setRound(old => (old.puzzle ? { ...old, state: 'ready' } : { ...old, state: 'error' }));
      if (round.puzzle) notify(t('Check your internet connection, then try again.'));
    }
  };
  useEffect(() => { alive.current = true; advance(); return () => { alive.current = false; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const settle = async (...args) => {
    const answer = await puzzles.settle(...args);
    if (answer && !ahead.current && alive.current) { ahead.current = ask(); ahead.current.catch(() => { ahead.current = null; }); }
    return answer;
  };

  const name = theme ? say(theme, 'name', language) : mode ? t('Rematches') : t('Mixed puzzles');
  const boost = climbBoost(puzzles.me.played, puzzles.me.streak);
  const bar = (
    <div className="road-bar">
      <button type="button" className="btn btn-quiet btn-sm" onClick={onBack}><ArrowLeft size={15} className="flip-rtl" /> {t('All puzzles')}</button>
      <h1 className="road-where">{name}</h1>
      {puzzles.me.streak >= 2 ? <span key={puzzles.me.streak} className="road-combo">{t('{n} in a row', { n: puzzles.me.streak })}{boost > 1 && <b dir="ltr">×{boost}</b>}</span> : <span />}
    </div>
  );
  let body;
  if (round.state === 'loading') body = <div className="loading" aria-busy="true"><span className="spinner" /></div>;
  else if (round.state === 'error') body = <EmptyState glyph={<KingGlyph />} title={t('The puzzle could not be loaded')} action={<button className="btn" onClick={advance}>{t('Try again')}</button>}>{t('Check your internet connection, then try again.')}</EmptyState>;
  else if (round.state === 'empty') body = <EmptyState glyph={<KingGlyph />} title={mode ? t('No rematches left') : t('No puzzles here yet')} action={<button className="btn btn-primary" onClick={onBack}>{t('All puzzles')}</button>}>{mode ? t('No puzzle holds your points that is ready to play.') : t('New puzzles are on their way.')}</EmptyState>;
  else body = <Round key={round.n} round={round} puzzles={puzzles} language={language} theme={theme} busy={round.state === 'turning'} settle={settle} onNext={advance} notify={notify} />;
  return <World className="road">{bar}{body}</World>;
}

/** The learner has reached a new rank. */
function NewRank({ rank, onClose }) {
  const box = useRef(null);
  useEffect(() => { box.current?.showModal?.(); }, []);
  return (
    <dialog ref={box} className="pz-new" onClose={onClose} aria-labelledby="pz-new-title">
      <div className="pz-new-piece"><Piece name={rank.key} /></div>
      <div>
        <p>{t('You reached {n}', { n: rank.from })}</p>
        <h2 id="pz-new-title">{t('You are now a {rank}', { rank: t(rank.name) })}</h2>
        <button type="button" className="btn btn-primary btn-lg" autoFocus onClick={() => box.current.close()}>{t('Continue')}</button>
      </div>
    </dialog>
  );
}

function Round({ round, puzzles, language, theme, busy, settle, onNext, notify }) {
  const { puzzle, rematch, replay } = round;
  const step = useMemo(() => localizeStep(puzzle.step, language), [puzzle, language]);
  const [before] = useState(puzzles.me); // the record this puzzle is played against
  const [called, setCalled] = useState(false);
  const [moved, setMoved] = useState(false);
  const [outcome, setOutcome] = useState(null); // { result, delta }
  const [done, setDone] = useState(false);
  const [shown, setShown] = useState(false); // the answer is on the board
  const [passed, setPassed] = useState(0);
  const [reached, setReached] = useState(null); // a rank entered for the first time
  const hinted = useRef(false), over = useRef(false), button = useRef(null);
  useEffect(() => { if (done) button.current?.focus({ preventScroll: true }); }, [done]);

  const stake = result => ratingChange({ rating: before.rating, puzzle: puzzle.rating, played: before.played, streak: before.streak, result, called });
  const stakes = replay ? null : rematch ? { win: rematch.owed, loss: 0 } : { win: stake('win'), loss: stake('loss') };
  const finish = async result => {
    if (over.current) return;
    over.current = true;
    if (result === 'loss') playMissSound();
    if (replay) { setOutcome({ result, delta: null }); return; }
    const guess = rematch ? (result === 'win' ? rematch.owed : 0) : stake(result);
    setOutcome({ result, delta: guess });
    const answer = await settle(puzzle, result, called);
    if (!answer) { notify(t('Your result will be sent when the connection returns.')); return; }
    setOutcome({ result, delta: answer.delta });
    const top = before.rating + answer.delta;
    if (rankIndex(top) > rankIndex(before.peak)) {
      setReached(RANKS[rankIndex(top)]);
      playCompleteSound();
      goodMoment('puzzle');
      return;
    }
    const hundred = Math.floor(top / 100) * 100;
    if (before.played >= 10 && answer.delta > 0 && top > before.peak && hundred > before.peak) {
      setPassed(hundred);
      playCompleteSound();
      goodMoment('puzzle');
    }
  };
  // on a phone the button is below the board, and the answer is on the board
  const gaveUp = () => {
    setShown(true); finish('loss');
    const board = document.querySelector('.road-board');
    if (board && board.getBoundingClientRect().top < 0) board.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  const me = outcome?.delta != null ? { ...before, rating: before.rating + outcome.delta } : before;

  return (
    <>
      <Scoreboard me={me} puzzle={puzzle} stakes={stakes} called={called} outcome={outcome} theme={theme} rematch={Boolean(rematch)} />
      {reached && <NewRank rank={reached} onClose={() => setReached(null)} />}
      <ExerciseStep
        step={step} streak={before.streak} hints={!called && !outcome} reveal={shown} lookBack
        onHint={() => { hinted.current = true; setMoved(true); }}
        onMistake={() => { setMoved(true); finish('loss'); }}
        onSolved={() => { setDone(true); setShown(false); finish(hinted.current ? 'draw' : 'win'); }}
        renderLayout={({ board, text, prompt, feedback }) => (
          <div className={`road-stage ${step.title ? '' : 'is-untitled'}`}>
            <div className="road-prompt">
              {rematch && !outcome && <p className="pz-rematch"><RotateCcw size={16} /> <span>{lostWhen(rematch.lostAt)} {t('It still holds {n} of your points. Losing again costs nothing.', { n: rematch.owed })}</span></p>}
              {replay && !outcome && <p className="pz-rematch"><span>{t('You have met every puzzle here near your rating. This one is for practice, with no points.')}</span></p>}
              {prompt || text}
            </div>
            <div className="road-board">{board}</div>
            <div className="road-feedback">
              {feedback}
              {!moved && !outcome && !rematch && !replay && (
                <button type="button" className={`pz-call ${called ? 'is-on' : ''}`} aria-pressed={called} onClick={() => setCalled(!called)}>
                  <Megaphone size={18} className="flip-rtl" />
                  <span><b>{called ? t('Called. Now prove it.') : t('Call it')}</b><small>{t('Say you see it all before you move: 1.5 times the points, won or lost, and no hints.')}</small></span>
                </button>
              )}
              {done && step.note && <div className="pz-note"><b>{t('Remember')}</b><Prose text={step.note} /></div>}
              {passed > 0 && <p className="pz-passed">{t('You passed {n} for the first time.', { n: passed })}</p>}
              {done && step.source && <p className="pz-source muted" dir="auto">{step.source}</p>}
            </div>
            <div className={`road-actions pz-actions ${outcome ? '' : 'is-calm'}`}>
              {outcome && <button type="button" ref={button} disabled={busy} className={`btn btn-lg ${done ? 'btn-primary' : ''}`} onClick={onNext}>{t('Next puzzle')} <ArrowRight size={16} className="flip-rtl" /></button>}
              {outcome && !done && !shown && <button type="button" className="btn btn-lg" onClick={() => setShown(true)}><Eye size={16} /> {t('Show the answer')}</button>}
              {!outcome && <button type="button" className="btn btn-quiet btn-sm" onClick={gaveUp}><Flag size={14} /> {t('Give up and see the answer')}</button>}
            </div>
          </div>
        )}
      />
    </>
  );
}
