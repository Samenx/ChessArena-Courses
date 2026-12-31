import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { stepKind } from '../courses/steps.js';
import { fenAfter, lastMoveSquares, makeGame, moveLabel, START_FEN, turnOf } from '../lib/chess.js';
import { t } from '../i18n.js';
import Board from '../ui/Board.jsx';
import Prose from '../ui/Prose.jsx';
import { SideDot } from '../ui/common.jsx';
import ExplanationText from '../ui/StepMedia.jsx';
import ExerciseStep from './ExerciseStep.jsx';
import QuizStep from './QuizStep.jsx';
import { youtubeEmbedUrl, youtubeId } from '../courses/youtube.js';

/** Two-column stage when there is a board, one reading column when there is not. */
export function StageLayout({ board, text, footer, lead }) {
  return (
    <div className={`stage ${board ? 'stage-board' : 'stage-text'}`}>
      {board && <div className="stage-left">{board}</div>}
      <div className="stage-right">
        {lead}
        <div className="stage-copy">{text}</div>
        {footer && <div className="stage-footer">{footer}</div>}
      </div>
    </div>
  );
}

function LineStep({ step, renderLayout }) {
  const moves = step.moves || [];
  const start = step.fen || START_FEN;
  const [ply, setPly] = useState(0);
  const [orientation, setOrientation] = useState(step.userColor === 'b' ? 'black' : 'white');
  const [nudge, setNudge] = useState('');
  useEffect(() => { setPly(0); setNudge(''); setOrientation(step.userColor === 'b' ? 'black' : 'white'); }, [step.id]);
  useEffect(() => {
    const flip = () => setOrientation(o => (o === 'white' ? 'black' : 'white'));
    window.addEventListener('chessarena:flip', flip);
    return () => window.removeEventListener('chessarena:flip', flip);
  }, []);

  useEffect(() => {
    if (!moves.length) return undefined;
    const onKey = event => {
      if (event.shiftKey || event.target.closest?.('input,textarea,select,[contenteditable]')) return;
      if (event.key === 'ArrowRight') { setPly(p => Math.min(moves.length, p + 1)); setNudge(''); }
      if (event.key === 'ArrowLeft') { setPly(p => Math.max(0, p - 1)); setNudge(''); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moves.length]);

  const fen = moves.length ? fenAfter(start, moves, ply) : start;
  const current = ply > 0 ? moves[ply - 1] : null;
  const go = next => { setPly(Math.max(0, Math.min(moves.length, next))); setNudge(''); };
  // The learner plays their own side; the other side's moves are played automatically.
  const learner = step.userColor === 'b' ? 'b' : 'w';
  const [autoFrom, setAutoFrom] = useState(() => (moves[0] && moves[0].color !== learner ? 0 : null));
  useEffect(() => {
    if (autoFrom === null) return undefined;
    if (autoFrom !== ply || !moves[ply] || moves[ply].color === learner) { setAutoFrom(null); return undefined; }
    const id = setTimeout(() => { setPly(ply + 1); setAutoFrom(null); }, 450);
    return () => clearTimeout(id);
  }, [autoFrom, ply]);
  const tryMove = (from, to, promotion) => {
    const expected = moves[ply];
    if (!expected) return false;
    try {
      const played = makeGame(fenAfter(start, moves, ply)).move({ from, to, promotion });
      if (played?.san === expected.san) {
        go(ply + 1);
        if (moves[ply + 1] && moves[ply + 1].color !== learner) setAutoFrom(ply + 1);
        return true;
      }
    } catch { /* illegal */ }
    setNudge(t('That is not the move in this line. Use the arrow to see it.'));
    return false;
  };

  // On phones the board comes before the text, so the guide and the move's note sit above the board.
  const guideRef = useRef(null);
  useEffect(() => {
    const node = guideRef.current;
    if (!node || !ply || !window.matchMedia('(max-width: 920px)').matches) return;
    if (node.getBoundingClientRect().top < 56) node.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [ply]);
  const nextIcon = <span className="line-guide-key" aria-hidden="true"><ChevronRight size={14} /></span>;
  const guide = moves.length > 0 && (
    <div className="line-guide" ref={guideRef} aria-live="polite">
      {ply === 0 ? (
        <p className="line-guide-start">
          {t('Tap')} {nextIcon} {t('under the board to see the moves one by one.')}{' '}
          <span className="muted">{learner === 'w' ? t('You can also play White’s moves on the board.') : t('You can also play Black’s moves on the board.')}</span>
        </p>
      ) : (
        <div className={`note-card ${current?.explanation ? '' : 'is-bare'}`} key={ply}>
          <span className="note-move" dir="ltr">{moveLabel(start, ply - 1, current.san).text} <span className="note-count">{ply} / {moves.length}</span></span>
          {current?.explanation
            ? <Prose text={current.explanation} />
            : <p className="muted small">{ply < moves.length ? <>{t('Tap')} {nextIcon} {t('for the next move.')}</> : t('That is the end of the line.')}</p>}
        </div>
      )}
      {nudge && <p className="nudge" role="status">{nudge}</p>}
    </div>
  );

  // The author's arrows and circles: the step's at the start, then each move's own.
  const drawing = ply > 0 ? moves[ply - 1] : step;
  const board = (
    <>
      {guide}
      <Board fen={fen} orientation={orientation} arrows={drawing?.arrows} circles={drawing?.circles} lastMove={lastMoveSquares(start, moves, ply)} movable={moves.length && ply < moves.length && autoFrom === null && turnOf(fen) === learner ? learner : false} onMove={moves.length ? tryMove : undefined} label={t('Lesson board')} />
      <div className="board-bar">
        {moves.length > 0 && (
          <>
            <button className="icon-btn" disabled={!ply} onClick={() => go(0)} aria-label={t('First move')}><ChevronsLeft size={18} /></button>
            <button className="icon-btn" disabled={!ply} onClick={() => go(ply - 1)} aria-label={t('Previous move')}><ChevronLeft size={18} /></button>
            <span className="ply-count" dir="ltr">{ply} / {moves.length}</span>
            <button className={`icon-btn icon-btn-strong ${ply === 0 ? 'is-cue' : ''}`} disabled={ply >= moves.length} onClick={() => go(ply + 1)} aria-label={t('Next move')}><ChevronRight size={18} /></button>
            <button className="icon-btn" disabled={ply >= moves.length} onClick={() => go(moves.length)} aria-label={t('Last move')}><ChevronsRight size={18} /></button>
          </>
        )}
        <span className="board-bar-spacer" />
        <button className="btn btn-quiet btn-sm" onClick={() => setOrientation(o => (o === 'white' ? 'black' : 'white'))}>{t('Flip board')}</button>
      </div>
    </>
  );

  const text = (
    <>
      <div className="step-kicker"><SideDot color={turnOf(start)} /> {moves.length ? t('Play through the moves') : t('Study the position')}</div>
      {step.title && <h2 className="step-title" dir="auto">{t(step.title)}</h2>}
      <ExplanationText text={step.explanation} media={step.media || []} />
      {moves.length > 0 && (
        <>
          <div className="movetext" dir="ltr" aria-label={t('Moves')}>
            {moves.map((move, index) => {
              const label = moveLabel(start, index, move.san);
              return (
                <button key={index} className={`mv ${index === ply - 1 ? 'is-current' : ''} ${move.explanation ? 'has-note' : ''}`} onClick={() => go(index + 1)}>
                  {label.isWhite || index === 0 ? <span className="mv-num">{label.isWhite ? `${label.number}.` : `${label.number}…`}</span> : null}
                  {move.san}
                </button>
              );
            })}
          </div>
          <div className="wide-only">
          {current?.explanation
            ? <div className="note-card"><span className="note-move" dir="ltr">{moveLabel(start, ply - 1, current.san).text}</span><Prose text={current.explanation} /></div>
            : ply === 0 ? <p className="muted small">{learner === 'w' ? t('Play White’s moves on the board — Black answers automatically. Or press → to watch.') : t('Play Black’s moves on the board — White answers automatically. Or press → to watch.')}</p> : null}
          {nudge && <p className="nudge" role="status">{nudge}</p>}
          </div>
        </>
      )}
    </>
  );
  return renderLayout({ board, text });
}

function MediaStep({ step, renderLayout }) {
  const ytId = step.type === 'youtube' ? youtubeId(step.url) : '';
  let media = null;
  const look = step.display || {};
  const frame = { width: look.width ? `${look.width}%` : undefined, borderRadius: look.radius != null ? `${look.radius}px` : undefined, marginInline: look.align === 'start' ? '0 auto' : look.align === 'end' ? 'auto 0' : 'auto' };
  const frameClass = `media ${look.border ? 'has-border' : ''} ${look.shadow ? 'has-shadow' : ''}`;
  if (step.type === 'video') media = <video className={frameClass} style={frame} src={step.url} controls={look.controls !== false} autoPlay={look.autoplay === true} loop={look.loop === true} muted={look.muted === true || look.autoplay === true} playsInline />;
  else if (step.type === 'image') media = <img className={frameClass} style={frame} src={step.url} alt={t(step.title || '')} />;
  else if (step.type === 'lichess' && step.url) {
    const src = `${step.url.split(/[?#]/)[0]}${step.url.includes('/study/') ? '?embed=1' : ''}`;
    media = <iframe className="media media-embed" title={step.title || 'Lichess'} src={src} allow="fullscreen" />;
  } else if (ytId) {
    media = <iframe className={`${frameClass} media-embed media-youtube`} style={frame} title={t(step.title || 'YouTube video')} src={youtubeEmbedUrl(ytId)} allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" loading="lazy" />;
  }
  return renderLayout({
    board: null,
    text: (
      <>
        {step.title && <h2 className="step-title" dir="auto">{t(step.title)}</h2>}
        {media ? <figure className="media-figure">{media}</figure> : <p className="muted">{t('This media is not available.')}</p>}
        <Prose text={step.explanation} />
      </>
    ),
  });
}

/** Renders any lesson step. `footer` holds the step navigation supplied by the reader or preview. */
export default function StepView({ step, footer, lead, solvedBefore, onSolved, onMistake, onHint }) {
  const renderLayout = ({ board, text }) => <StageLayout board={board} text={text} footer={footer} lead={lead} />;
  if (!step) return renderLayout({ board: null, text: <p className="muted">{t('This lesson has no content yet.')}</p> });
  const kind = stepKind(step);
  if (kind === 'exercise') return <ExerciseStep key={step.id} step={step} solvedBefore={solvedBefore} onSolved={onSolved} onMistake={onMistake} onHint={onHint} renderLayout={renderLayout} />;
  if (kind === 'quiz') return <QuizStep key={step.id} step={step} solvedBefore={solvedBefore} onSolved={onSolved} onMistake={onMistake} onHint={onHint} renderLayout={renderLayout} />;
  if (kind === 'media') return <MediaStep step={step} renderLayout={renderLayout} />;
  if (step.type === 'text' || !step.fen) {
    return renderLayout({ board: null, text: <>{step.title && <h2 className="step-title" dir="auto">{t(step.title)}</h2>}<ExplanationText text={step.explanation} media={step.media || []} /></> });
  }
  return <LineStep key={step.id} step={step} renderLayout={renderLayout} />;
}
