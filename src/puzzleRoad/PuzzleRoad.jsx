import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Check, Flag, Lock, Play, RotateCcw, Share2, Star, Timer, X } from 'lucide-react';
import { t, tn } from '../i18n.js';
import { goodMoment } from '../app/moments.js';
import { lessonPuzzleCount } from '../courses/puzzleCount.js';
import ExerciseStep from '../reader/ExerciseStep.jsx';
import { celebrate } from '../ui/celebrate.js';
import { Dialog } from '../ui/common.jsx';
import { playCompleteSound, playMissSound, playTickSound } from '../ui/sound.js';
import { CLEAN, RUN, SOLVED, clock, ghostAt, isPlayable, nextOnRoad, nextRecord, openPuzzles, roadStatus, runOrder, totalPuzzles } from './core.js';
import { Piece, nextText, pieceName } from './pieces.jsx';
import RoadTrack from './RoadTrack.jsx';
import useRoad from './useRoad.js';

/*
 * Road to Queen: all the puzzles of one book. The lobby shows the road and every puzzle as a square of
 * a board; from there the learner plays in book order, races three minutes, survives on three lives, or
 * goes back to the puzzles that went wrong.
 */

const modeName = mode => (mode === 'three_lives' ? t('Three lives') : t('Three minutes'));

function shareBar(percent) {
  const full = Math.floor(percent / 10);
  return '🟩'.repeat(full) + '⬜'.repeat(10 - full);
}

export default function PuzzleRoad({ book, user, notify, onBack, onSignIn, onOpenLesson, onShare }) {
  const all = useMemo(() => openPuzzles(book), [book]);
  const puzzles = useMemo(() => all.filter(isPlayable), [all]);
  const total = useMemo(() => totalPuzzles(book) - (all.length - puzzles.length), [book, all, puzzles]);
  const { road, change, send, latest } = useRoad(book.id, user?.id);
  const status = useMemo(() => roadStatus(puzzles, road.results, total), [puzzles, road.results, total]);
  const [play, setPlay] = useState(null); // null: the lobby. { kind: 'road'|'again'|'run'|'over', … }
  const [combo, setCombo] = useState(0);
  const [promotion, setPromotion] = useState(null);
  const turn = useRef(0);

  // The phone's Back button leaves a game for the lobby, not for the book.
  const enter = next => {
    turn.current += 1;
    setCombo(0);
    if (!play) window.history.pushState({ ...(window.history.state || {}), roadPlay: true }, '');
    setPlay({ ...next, turn: turn.current });
    window.scrollTo({ top: 0 });
  };
  const leave = () => (window.history.state?.roadPlay ? window.history.back() : setPlay(null));
  useEffect(() => {
    const onPop = event => { if (!event.state?.roadPlay) { setPlay(null); window.scrollTo({ top: 0 }); } };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  /** Saves one try. Returns the rank just reached, if the learner was promoted. */
  const record = useCallback((key, outcome) => {
    const before = roadStatus(puzzles, latest.current.results, total);
    const now = change(old => ({ ...old, results: { ...old.results, [key]: nextRecord(old.results[key], outcome) }, pending: { ...old.pending, [key]: 1 } }));
    const after = roadStatus(puzzles, now.results, total);
    return after.rankIndex > before.rankIndex ? after.rank : null;
  }, [puzzles, total, change, latest]);

  const promote = rank => {
    if (!rank) return;
    setPromotion(rank);
    playCompleteSound();
    celebrate(rank === 'queen' ? { particles: 240, duration: 3600 } : { particles: 90, duration: 2000 });
    goodMoment('puzzle');
  };

  const share = async text => {
    onShare?.();
    const message = `${text}\n${window.location.origin}/courses/${encodeURIComponent(book.id)}`;
    if (navigator.share) {
      try { await navigator.share({ text: message }); return; } catch (error) { if (error?.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(message); notify(t('Copied. Paste it in any chat.')); } catch { notify(t('Could not copy the result.')); }
  };
  const shareRoad = () => share(`${t('Road to Queen')} · ${book.title}\n${t('{piece}. {n} of {total} puzzles solved.', { piece: pieceName(status.rank), n: status.solved, total })}\n${shareBar(status.percent)}`);

  const startRoad = key => { const puzzle = puzzles.find(p => p.key === key) || nextOnRoad(puzzles, road.results); enter({ kind: 'road', key: (puzzle || puzzles[0]).key }); };
  const startAgain = keys => { if (keys.length) enter({ kind: 'again', key: keys[0], keys }); };

  const finishRun = result => {
    const best = latest.current.runs[result.mode]?.best ?? null;
    const record_ = { best: result.score, timeline: result.timeline };
    if (best === null || result.score > best) change(old => ({ ...old, runs: { ...old.runs, [result.mode]: record_ } }));
    send({ mode: result.mode, score: result.score, timeline: result.timeline });
    const isBest = result.score > 0 && (best === null || result.score > best);
    if (result.promoted) promote(result.promoted);
    else if (isBest) { playCompleteSound(); celebrate({ particles: 120 }); goodMoment('puzzle'); }
    setPlay({ kind: 'over', ...result, best, isBest, turn: turn.current });
    window.scrollTo({ top: 0 });
  };

  let screen;
  if (!play) {
    screen = <Lobby book={book} user={user} puzzles={puzzles} road={road} status={status} onBack={onBack} onSignIn={onSignIn} onShare={shareRoad} onRoad={startRoad} onAgain={() => startAgain(status.again.map(p => p.key))} onRun={mode => enter({ kind: 'run', mode })} />;
  } else if (play.kind === 'run') {
    screen = <Run key={play.turn} mode={play.mode} puzzles={puzzles} best={road.runs[play.mode]} record={record} onLeave={leave} onOver={finishRun} />;
  } else if (play.kind === 'over') {
    screen = (
      <Over result={play} puzzles={puzzles} onLeave={leave} onPlay={() => enter({ kind: 'run', mode: play.mode })} onMissed={() => startAgain(play.missed)}
        onShare={() => share(`${t('Road to Queen')} · ${book.title}\n${modeName(play.mode)}: ${tn(play.score, '{n} puzzle solved', '{n} puzzles solved')}`)} />
    );
  } else {
    const again = play.kind === 'again';
    const puzzle = puzzles.find(p => p.key === play.key);
    const waiting = again ? play.keys.filter(key => road.results[key]?.a) : [];
    const next = again
      ? waiting.find(key => key !== play.key && play.keys.indexOf(key) > play.keys.indexOf(play.key)) || waiting.find(key => key !== play.key) || waiting[0] || null
      : nextOnRoad(puzzles, road.results, play.key)?.key || null;
    const goNext = () => {
      if (!next) { leave(); if (again) notify(t('Second chances cleared.')); return; }
      turn.current += 1;
      setPlay({ ...play, key: next, turn: turn.current });
      window.scrollTo({ top: 0 });
    };
    screen = (
      <RoadPlay
        key={play.turn} puzzle={puzzle} again={again} left={waiting.length} status={status} combo={combo} solvedBefore={road.results[puzzle.key]?.s >= SOLVED}
        hasNext={Boolean(next)} onLeave={leave} onNext={goNext} onOpenLesson={() => onOpenLesson(puzzle.lessonIndex, puzzle.stepIndex)}
        onMiss={() => { setCombo(0); record(puzzle.key, { solved: false }); send(); }}
        onSolved={clean => { setCombo(n => (clean ? n + 1 : 0)); const rank = record(puzzle.key, { solved: true, clean }); send(); if (rank) setTimeout(() => promote(rank), 650); }}
      />
    );
  }
  return (
    <div className="page road">
      {screen}
      {promotion && (
        <Dialog
          title={promotion === 'queen' ? t('You are a queen') : t('Promoted')} onClose={() => setPromotion(null)}
          footer={<>{promotion === 'queen' && <button className="btn" onClick={shareRoad}><Share2 size={15} /> {t('Share')}</button>}<button className="btn btn-primary" onClick={() => setPromotion(null)}>{promotion === 'queen' ? t('Done') : t('Keep going')}</button></>}
        >
          <div className="road-promotion">
            <span className="road-promotion-square"><Piece id={promotion} size={92} /></span>
            <p className="road-promotion-name">{pieceName(promotion)}</p>
            <p className="muted">{nextText(status)}</p>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/* ---------- The lobby ---------- */

function Lobby({ book, user, puzzles, road, status, onBack, onSignIn, onShare, onRoad, onAgain, onRun }) {
  const next = nextOnRoad(puzzles, road.results);
  const started = Object.keys(road.results).length > 0;
  const locked = status.total - puzzles.length;
  return (
    <>
      <button type="button" className="link-quiet road-back" onClick={onBack}><ArrowLeft size={15} className="flip-rtl" /> <span dir="auto">{book.title}</span></button>
      <header className="road-head">
        <h1>{t('Road to Queen')}</h1>
        <p className="lede">{nextText(status)}</p>
      </header>
      <RoadTrack status={status} />
      <div className="road-start">
        <button type="button" className="btn btn-primary btn-lg" onClick={() => onRoad(next?.key)}>
          <Play size={17} className="flip-rtl" /> {!next ? t('Walk the road again') : started ? t('Continue from puzzle {n}', { n: next.number }) : t('Take the first step')}
        </button>
        {started && <button type="button" className="btn btn-lg" onClick={onShare}><Share2 size={16} /> {t('Share')}</button>}
      </div>
      {!next && locked > 0 && (
        <div className="callout callout-good road-more"><Check size={18} /><div><b>{t('You solved every free puzzle.')}</b><p>{t('Puzzles waiting in the full course: {n}', { n: locked })}</p><button type="button" className="btn btn-sm" onClick={onBack}>{t('See the course')}</button></div></div>
      )}
      {!user && started && (
        <p className="road-signin muted">{t('Your road is saved on this device.')} <button type="button" className="link" onClick={onSignIn}>{t('Sign in to keep it everywhere')}</button></p>
      )}

      <ul className="road-modes">
        <Mode icon={<Timer size={20} />} name={t('Three minutes')} text={t('Solve as many as you can. A wrong move costs 10 seconds, five in a row wins 5 back.')} best={road.runs.three_minutes} onClick={() => onRun('three_minutes')} />
        <Mode icon={<span className="road-mode-pawns"><Piece id="pawn" size={17} /><Piece id="pawn" size={17} /><Piece id="pawn" size={17} /></span>} name={t('Three lives')} text={t('No clock. The puzzles climb through the book, and the third wrong move ends the run.')} best={road.runs.three_lives} onClick={() => onRun('three_lives')} />
        <li>
          <button type="button" className="road-mode" disabled={!status.again.length} onClick={onAgain}>
            <span className="road-mode-icon"><RotateCcw size={20} /></span>
            <b>{t('Second chances')}</b>
            <span className="road-mode-text">{t('Puzzles you missed or needed help with wait here until you solve them clean.')}</span>
            <span className="road-mode-best">{status.again.length ? t('Waiting: {n}', { n: status.again.length }) : t('Nothing waiting')}</span>
          </button>
        </li>
      </ul>

      <PuzzleMap book={book} puzzles={puzzles} results={road.results} nextKey={next?.key} status={status} onPick={onRoad} />
    </>
  );
}

function Mode({ icon, name, text, best, onClick }) {
  return (
    <li>
      <button type="button" className="road-mode" onClick={onClick}>
        <span className="road-mode-icon">{icon}</span>
        <b>{name}</b>
        <span className="road-mode-text">{text}</span>
        <span className="road-mode-best">{best ? t('Your best: {n}', { n: best.best }) : t('Not played yet')}</span>
      </button>
    </li>
  );
}

const squareState = record => (record?.s === CLEAN ? 'clean' : record?.s === SOLVED ? 'solved' : record ? 'tried' : 'open');
const squareText = state => ({ clean: t('solved clean'), solved: t('solved'), tried: t('missed'), open: t('not solved yet') })[state];

/** Every puzzle of the book as a square, chapter by chapter. Locked squares belong to the full course. */
function PuzzleMap({ book, puzzles, results, nextKey, status, onPick }) {
  const byLesson = useMemo(() => {
    const out = {};
    for (const puzzle of puzzles) (out[puzzle.lessonId] ||= []).push(puzzle);
    return out;
  }, [puzzles]);
  const chapters = (book.chapterList || []).map((chapter, index) => {
    const squares = [];
    for (const lesson of chapter.lessons || []) {
      const open = byLesson[lesson.id] || [];
      if (lesson.puzzleCount === undefined) squares.push(...open);
      else for (let i = 0; i < lessonPuzzleCount(lesson); i++) squares.push(open.find(puzzle => puzzle.at === i) || null);
    }
    return { id: chapter.id || index, title: chapter.title, squares };
  }).filter(chapter => chapter.squares.length);
  return (
    <section className="road-map" aria-labelledby="road-map-title">
      <header className="section-head">
        <h2 id="road-map-title">{t('Your board')}</h2>
        <span className="road-legend">
          <span><i className="road-key is-clean"><Star size={11} /></i>{t('Clean: {n}', { n: status.clean })}</span>
          <span><i className="road-key is-solved"><Check size={11} /></i>{t('With help: {n}', { n: status.solved - status.clean })}</span>
          <span><i className="road-key is-tried"><X size={11} /></i>{t('Missed')}</span>
        </span>
      </header>
      <div className="road-chapters">
        {chapters.map(chapter => {
          const done = chapter.squares.filter(p => p && results[p.key]?.s >= SOLVED).length;
          return (
            <section key={chapter.id} className="road-chapter">
              <h3><span dir="auto">{chapter.title}</span> <small dir="ltr">{done}/{chapter.squares.length}</small></h3>
              <div className="road-squares">
                {chapter.squares.map((puzzle, i) => {
                  const dark = (Math.floor(i / 8) + (i % 8)) % 2 === 1 ? 'is-dark' : '';
                  if (!puzzle) return <span key={i} className={`road-square is-locked ${dark}`} title={t('In the full course')}><Lock size={12} aria-label={t('In the full course')} /></span>;
                  const state = squareState(results[puzzle.key]);
                  return (
                    <button key={puzzle.key} type="button" className={`road-square is-${state} ${dark} ${puzzle.key === nextKey ? 'is-next' : ''}`} onClick={() => onPick(puzzle.key)} title={puzzle.lessonTitle}
                      aria-label={`${t('Puzzle {n}', { n: puzzle.number })}, ${squareText(state)}`}>
                      {state === 'clean' ? <Star size={15} fill="currentColor" /> : state === 'solved' ? <Check size={16} strokeWidth={3} /> : state === 'tried' ? <X size={16} strokeWidth={3} /> : <span>{puzzle.number}</span>}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </section>
  );
}

/* ---------- Playing ---------- */

const Combo = ({ n }) => (n >= 2 ? <span key={n} className="road-combo">{t('{n} in a row', { n })}</span> : <span className="road-combo is-empty" aria-hidden="true" />);

/** Where the puzzle sits on screen: prompt, board, then what came of the move. Phones read top to bottom. */
function Stage({ step, board, prompt, feedback, actions, more }) {
  return (
    <div className={`road-stage ${step.title ? '' : 'is-untitled'}`}>
      <div className="road-prompt">{prompt}</div>
      <div className="road-board">{board}</div>
      <div className="road-feedback">{feedback}</div>
      <div className="road-actions">{actions}</div>
      {more && <div className="road-more-row">{more}</div>}
    </div>
  );
}

/** One puzzle of the road, at the learner's own pace: hints, explanations, and as many tries as it takes. */
function RoadPlay({ puzzle, again, left, status, combo, solvedBefore, hasNext, onLeave, onNext, onOpenLesson, onMiss, onSolved }) {
  const slip = useRef(false);
  const missed = useRef(false);
  const finished = useRef(false);
  const nextButton = useRef(null);
  const [done, setDone] = useState(false);
  const [clean, setClean] = useState(false);
  useEffect(() => { if (done) nextButton.current?.focus({ preventScroll: true }); }, [done]);
  return (
    <>
      <div className="road-bar">
        <button type="button" className="btn btn-quiet btn-sm" onClick={onLeave}><ArrowLeft size={15} className="flip-rtl" /> {t('The board')}</button>
        <span className="road-where">{again ? <>{t('Second chances')} <b>{t('Waiting: {n}', { n: left })}</b></> : <>{t('Puzzle {n}', { n: puzzle.number })} <small>/ {status.total}</small></>}</span>
        <Combo n={combo} />
      </div>
      <RoadTrack status={status} small />
      <ExerciseStep
        step={puzzle.step} solvedBefore={solvedBefore && !again} streak={combo}
        onHint={() => { slip.current = true; }}
        onMistake={() => { slip.current = true; if (!missed.current && !finished.current) { missed.current = true; onMiss(); } }}
        onSolved={() => {
          if (finished.current) return;
          finished.current = true;
          setClean(!slip.current);
          setDone(true);
          onSolved(!slip.current);
        }}
        renderLayout={({ board, prompt, text, feedback }) => (
          <Stage step={puzzle.step} board={board} prompt={prompt || text} feedback={feedback}
            actions={<>
              <button type="button" ref={nextButton} className={`btn btn-lg ${done ? 'btn-primary' : ''}`} onClick={onNext}>{done ? (hasNext ? t('Next puzzle') : t('Finish')) : hasNext ? t('Skip for now') : t('Back to the board')} <ArrowRight size={16} className="flip-rtl" /></button>
            </>}
            more={<>
              {done && !clean && <p className="muted small road-note">{t('It waits in second chances until you solve it clean.')}</p>}
              {puzzle.lessonOpen && <button type="button" className="btn btn-quiet btn-sm road-lesson" onClick={onOpenLesson}><BookOpen size={14} /> <span dir="auto">{t('Open the lesson: {title}', { title: puzzle.lessonTitle })}</span></button>}
            </>} />
        )}
      />
    </>
  );
}

const SOLVED_PAUSE = 700, MISS_PAUSE = 1500;

/** A run against the clock or on three lives. The first wrong move ends a puzzle and shows the answer. */
function Run({ mode, puzzles, best, record, onLeave, onOver }) {
  const timed = mode === 'three_minutes';
  const order = useMemo(() => runOrder(puzzles, mode), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [index, setIndex] = useState(0);
  const [locked, setLocked] = useState(false);
  const [missing, setMissing] = useState(false);
  const [left, setLeft] = useState(RUN.ms);
  const [elapsed, setElapsed] = useState(0);
  const [flash, setFlash] = useState('');
  const run = useRef({ elapsed: 0, budget: RUN.ms, lives: RUN.lives, combo: 0, longest: 0, timeline: [], missed: [], paused: false, over: false, promoted: null });
  const timers = useRef([]);
  const over = useRef(onOver);
  over.current = onOver;

  const finish = useCallback(() => {
    const r = run.current;
    if (r.over) return;
    r.over = true;
    timers.current.forEach(clearTimeout);
    over.current({ mode, score: r.timeline.length, timeline: r.timeline, missed: r.missed, longest: r.longest, promoted: r.promoted, cleared: r.timeline.length + r.missed.length >= order.length });
  }, [mode, order.length]);

  // Only thinking time counts: the clock stands still while an answer is shown.
  useEffect(() => {
    let last = performance.now();
    let second = null;
    const id = setInterval(() => {
      const now = performance.now();
      const r = run.current;
      if (!r.paused && !r.over) r.elapsed += now - last;
      last = now;
      setElapsed(r.elapsed);
      if (!timed) return;
      const rest = r.budget - r.elapsed;
      setLeft(rest);
      const whole = Math.ceil(rest / 1000);
      if (whole <= 10 && whole > 0 && whole !== second) { second = whole; playTickSound({ pitch: 1 - whole / 10 }); }
      if (rest <= 0) finish();
    }, 100);
    return () => { clearInterval(id); timers.current.forEach(clearTimeout); run.current.over = true; };
  }, [timed, finish]);

  const advance = pause => {
    timers.current.push(setTimeout(() => {
      const r = run.current;
      if (r.over) return;
      if ((timed && r.budget - r.elapsed <= 0) || r.lives <= 0 || index + 1 >= order.length) { finish(); return; }
      r.paused = false;
      setLocked(false); setMissing(false); setFlash('');
      setIndex(index + 1);
    }, pause));
  };
  const puzzle = order[index];
  const settle = () => { run.current.paused = true; setLocked(true); };
  const solved = () => {
    const r = run.current;
    if (r.paused || r.over) return;
    settle();
    r.combo += 1;
    r.longest = Math.max(r.longest, r.combo);
    r.timeline.push(Math.round(r.elapsed));
    if (timed && r.combo % RUN.bonusEvery === 0) { r.budget += RUN.bonusMs; setFlash('+5'); }
    r.promoted = record(puzzle.key, { solved: true, clean: true }) || r.promoted;
    advance(SOLVED_PAUSE);
  };
  const miss = () => {
    const r = run.current;
    if (r.paused || r.over) return;
    settle();
    setMissing(true);
    playMissSound();
    r.combo = 0;
    r.missed.push(puzzle.key);
    if (timed) { r.budget -= RUN.missMs; setFlash('−10'); } else r.lives -= 1;
    record(puzzle.key, { solved: false });
    advance(MISS_PAUSE);
  };

  const r = run.current;
  const score = r.timeline.length;
  const ghost = best?.timeline?.length ? ghostAt(best.timeline, elapsed) : null;
  const scale = Math.max(best?.best || 0, score, 10);
  return (
    <>
      <div className="road-bar">
        <button type="button" className="btn btn-quiet btn-sm" onClick={onLeave}><X size={15} /> {t('Leave')}</button>
        {timed
          ? <span className={`road-clock ${left <= 10_000 ? 'is-low' : ''}`} dir="ltr" role="timer" aria-label={t('Time left')}>{clock(left)}{flash && <em key={r.budget} className={flash[0] === '+' ? 'is-plus' : 'is-minus'}>{flash}</em>}</span>
          : <span className="road-lives" role="img" aria-label={t('Lives left: {n}', { n: r.lives })}>{[0, 1, 2].map(i => <Piece key={i} id="pawn" size={26} className={i < r.lives ? '' : 'is-lost'} />)}</span>}
        <Combo n={r.combo} />
      </div>
      <div className="road-race">
        <span className="road-score"><b>{score}</b> {t('solved')}</span>
        <span className="road-lane" aria-hidden="true">
          {ghost !== null && <span className="road-runner is-ghost" style={{ '--at': ghost / scale }}><Piece id="knight" size={24} /></span>}
          <span className="road-runner" style={{ '--at': score / scale }}><Piece id="knight" size={24} /></span>
        </span>
        <span className="road-pace muted small">{ghost === null ? t('First run: set the pace') : score > ghost ? t('{n} ahead of your best', { n: score - ghost }) : score < ghost ? t('{n} behind your best', { n: ghost - score }) : t('Level with your best')}</span>
      </div>
      <ExerciseStep
        key={puzzle.key} step={puzzle.step} quick locked={locked} reveal={missing} streak={r.combo} onSolved={solved} onMistake={miss}
        renderLayout={({ board, prompt, text, answer }) => (
          <Stage step={puzzle.step} board={board} prompt={prompt || text}
            feedback={<div aria-live="polite" className="road-verdict">{missing && answer ? <p className="is-miss"><X size={17} /> {t('The move was')} <strong dir="ltr">{answer.san}</strong></p> : locked && !missing ? <p className="is-right"><Check size={17} /> {t('Correct.')}</p> : null}</div>}
            actions={<button type="button" className="btn btn-quiet btn-sm" disabled={locked} onClick={() => { settle(); finish(); }}><Flag size={14} /> {t('End the run')}</button>} />
        )}
      />
    </>
  );
}

/** What the run came to, and the way back to what went wrong. */
function Over({ result, puzzles, onLeave, onPlay, onMissed, onShare }) {
  const missed = result.missed.map(key => puzzles.find(p => p.key === key)).filter(Boolean);
  return (
    <div className="road-over">
      <p className="road-over-mode">{modeName(result.mode)}</p>
      <h1><span className="road-over-score">{result.score}</span> {result.isBest ? t('Your new best') : result.cleared ? t('You played the whole book') : t('puzzles solved')}</h1>
      <dl className="road-over-stats">
        <div><dt>{t('Best')}</dt><dd>{Math.max(result.best ?? 0, result.score)}</dd></div>
        <div><dt>{t('Longest streak')}</dt><dd>{result.longest}</dd></div>
        <div><dt>{t('Missed')}</dt><dd>{missed.length}</dd></div>
      </dl>
      <div className="road-over-actions">
        {missed.length > 0 && <button type="button" className="btn btn-primary btn-lg" onClick={onMissed}><RotateCcw size={16} /> {t('Fix what you missed')}</button>}
        <button type="button" className={`btn btn-lg ${missed.length ? '' : 'btn-primary'}`} onClick={onPlay}><Play size={16} className="flip-rtl" /> {t('Play again')}</button>
        <button type="button" className="btn btn-lg" onClick={onShare}><Share2 size={16} /> {t('Share')}</button>
        <button type="button" className="btn btn-quiet" onClick={onLeave}>{t('Back to the board')}</button>
      </div>
    </div>
  );
}
