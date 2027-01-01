import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PieceSign } from '../puzzles/Art.jsx';
import { Chess } from 'chess.js';
import { BookOpen, ChevronLeft, ChevronRight, Crown, Download, NotebookPen, RefreshCw, RotateCcw, Share2, Swords, Upload, X } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { t } from '../i18n.js';
import Board from '../ui/Board.jsx';
import { playCorrectSound, playMissSound } from '../ui/sound.js';
import { goodMoment } from '../app/moments.js';
import { formatMoney } from '../commerce/money.js';
import { cheapestPass, playPriceLabel, usePlay } from '../commerce/playBilling.js';
import SubscribeDialog from '../bots/SubscribeDialog.jsx';
import { playEngines } from '../engine/pool.js';
import { Piece } from '../puzzles/Art.jsx';
import { placeOf } from '../puzzles/ranks.js';
import { JUDGMENTS, moveMark, ratingResult, shareText, weakestTheme } from './core.js';
import { THEMES, THEME_NAMES, THEME_SENTENCES, classifyMove, themeSentence, uciMove } from './themes.js';
import { emptyNote, exportNotes, getNote, importNotes, keepNotes, listNotes, saveNote } from './notes.js';
import { fenAfterLine, terrainOf } from './terrain.js';

const MAX_CANDIDATES = 3;
const FREE_PLAYOUT = 10; // moves of Play it out without Premium
const COMPACT = '(max-width: 880px)';
const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const language = () => (document.documentElement.lang === 'ar' ? 'ar' : 'en');
const num = n => String(n);
/** The chess signs for the seven stops, Black winning to White winning. */
const SIGNS = { '-3': '−+', '-2': '∓', '-1': '⩱', 0: '=', 1: '⩲', 2: '±', 3: '+−' };
const MARK_TONE = { best: 'good', excellent: 'good', good: 'fair', inaccuracy: 'warn', mistake: 'bad' };
const SCORE = { win: '1–0', draw: '½–½', loss: '0–1', back: '1–0' };
const MARK_OF = { win: '1', draw: '½', loss: '0', back: '1' };
/** The annotator's signs for each mark. */
const GLYPH = { best: '!', excellent: '!', good: '', inaccuracy: '?!', mistake: '?' };
/** Scores keep their left-to-right order inside Arabic sentences (isolated with LRI…PDI). */
const ltr = text => `\u2066${text}\u2069`;
const signed = n => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const evalText = cp => ltr(`${cp > 0 ? '+' : cp < 0 ? '−' : ''}${(Math.abs(cp) / 100).toFixed(2)}`);
const clockText = ms => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const sanOf = (fen, uci) => { try { return new Chess(fen).move(uciMove(uci)).san; } catch { return uci; } };

/** Newsreader for the moves and scores, a math face for the evaluation signs. */
const BOOK_FONTS = [
  'https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,500..600&display=swap',
  `https://fonts.googleapis.com/css2?family=Noto+Sans+Math&display=swap&text=${encodeURIComponent('⩲⩱∓±+−=')}`,
];
function useBookFonts() {
  useEffect(() => {
    for (const href of BOOK_FONTS) {
      if (document.querySelector(`link[href="${href}"]`)) continue;
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      document.head.appendChild(link);
    }
  }, []);
}

/** A move in figurine notation, as chess books print it: ♞f5 instead of Nf5. Screen readers still hear the letter. */
const FIGURINE = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };
function Move({ san, className = '' }) {
  if (!san) return null;
  return (
    <span className={`evp-move ${className}`} dir="ltr">
      {san.split(/([KQRBN])/).map((part, i) => (FIGURINE[part]
        ? <React.Fragment key={i}><span className="evp-fig" aria-hidden="true"><PieceSign name={FIGURINE[part]} /></span><span className="sr-only">{part}</span></React.Fragment>
        : part))}
    </span>
  );
}
/** A sentence with a move inside it, e.g. "Commit ♖c8". */
const MARK = '\u2063';
function withMove(text, node) {
  const [before, after = ''] = text.split(MARK);
  return <>{before}{node}{after}</>;
}

/** The position after some moves of a line. */
function fenAfter(fen, moves, n) {
  const chess = new Chess(fen);
  let last = null;
  for (const uci of moves.slice(0, n)) { try { const m = chess.move(uciMove(uci)); last = [m.from, m.to]; } catch { break; } }
  return { fen: chess.fen(), last };
}

/** True on phones and narrow windows, where the page stacks and the steps share one dock. */
function useCompact() {
  const [on, setOn] = useState(() => typeof window !== 'undefined' && Boolean(window.matchMedia?.(COMPACT).matches));
  useEffect(() => {
    const m = window.matchMedia?.(COMPACT);
    if (!m) return undefined;
    const change = () => setOn(m.matches);
    m.addEventListener('change', change);
    return () => m.removeEventListener('change', change);
  }, []);
  return on;
}

/**
 * The page's background: a territory map of the position on the board. Contour lines rise where one side
 * controls the squares (brass for White, ink for Black); the dashed line is the front between them.
 * When the board changes (a line, the game, the plan after the reveal), the old map fades into the new.
 */
function Terrain({ fen, orientation }) {
  const [layers, setLayers] = useState([]);
  const count = useRef(0);
  const first = useRef(true);
  useEffect(() => {
    if (!fen) return undefined;
    const id = setTimeout(() => {
      const map = terrainOf(fen, { orientation });
      count.current += 1;
      const key = count.current;
      setLayers(list => [...list.slice(-1).map(l => ({ ...l, out: true })), { key, map }]);
    }, first.current ? 0 : 160);
    first.current = false;
    return () => clearTimeout(id);
  }, [fen, orientation]);
  useEffect(() => {
    if (!layers.some(l => l.out)) return undefined;
    const id = setTimeout(() => setLayers(list => list.filter(l => !l.out)), reduceMotion() ? 0 : 1500);
    return () => clearTimeout(id);
  }, [layers]);
  return (
    <div className="evp-terrain" aria-hidden="true">
      {/* each map is its own picture, so the fade between two maps runs on the graphics chip */}
      {layers.map(l => (
        <svg key={l.key} className={`evp-terrain-layer ${l.out ? 'is-out' : ''}`} viewBox="-1.5 -1.5 11 11" preserveAspectRatio="none">
          {l.map.lines.map(line => <path key={`${line.side}${line.level}`} className={`is-${line.side} is-l${line.level}`} d={line.d} />)}
        </svg>
      ))}
    </div>
  );
}

/** Your Elo for positions as a medal: the rank piece, a ring filling toward the next rank, the last results. */
function EloMedal({ player }) {
  const place = placeOf(player.rating);
  const marks = (player.history || []).slice(-8);
  const ring = 2 * Math.PI * 27;
  return (
    <div className="evp-medal">
      <span className="evp-medal-art" aria-hidden="true">
        <svg viewBox="0 0 64 64"><circle className="is-track" cx="32" cy="32" r="27" /><circle className="is-fill" cx="32" cy="32" r="27" strokeDasharray={ring} strokeDashoffset={ring * (1 - (place.next ? place.at : 1))} transform="rotate(-90 32 32)" /></svg>
        <Piece name={place.rank.key} />
      </span>
      <p className="evp-medal-words">
        <span>{t('Your Elo')} <em>{t(place.rank.name)}</em></span>
        <b dir="ltr">{num(player.rating)}</b>
        {place.next && <small>{t('{n} more to become a {rank}', { n: num(place.left), rank: t(place.next.name) })}</small>}
      </p>
      {marks.length > 0 && (
        <ol className="evp-results" aria-label={t('Your last positions')} dir="ltr">
          {marks.map((h, i) => <li key={i} className={`is-${h.result}`}>{MARK_OF[h.result] || '0'}</li>)}
        </ol>
      )}
    </div>
  );
}

/** You against this position, as in the puzzles: what it is worth before, and what it gave after. */
function Match({ player, position, outcome }) {
  const stakes = position.stakes;
  const change = outcome && outcome.delta !== null ? outcome.delta : null;
  return (
    <div className={`evp-match ${outcome ? `is-${outcome.result}` : ''}`}>
      <p className="evp-match-side"><span>{t('You')}</span><b dir="ltr">{num(player.rating)}</b></p>
      <p className="evp-match-mid" aria-live="polite">
        {outcome
          ? <><strong dir="ltr">{SCORE[outcome.result]}</strong>{change !== null && <em dir="ltr" key={change} className={change > 0 ? 'is-up' : change < 0 ? 'is-down' : ''}>{signed(change)}</em>}</>
          : stakes
            ? <><span>{t('Find it')} <b dir="ltr">{signed(stakes.win)}</b></span><span>{t('Miss it')} <b dir="ltr">{signed(stakes.loss)}</b></span></>
            : <span>{t('For practice')}</span>}
      </p>
      <p className="evp-match-side is-end"><span>{t('This position')}</span><b dir="ltr">{num(position.rating)}</b></p>
    </div>
  );
}

/** Where each judgment sits on the bar, as White's share of it. */
const SHARE = { '-3': 7, '-2': 21, '-1': 37, 0: 50, 1: 63, 2: 79, 3: 93 };
const whiteShare = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);

/**
 * The evaluation bar beside the board. Before the reveal it is a question, with your judgment marked on it;
 * after, it fills to the engine's evaluation, so your guess and the truth stand on one scale.
 */
function EvalBar({ guess, cp, orientation }) {
  const known = typeof cp === 'number';
  return (
    <div className={`evp-evalbar ${known ? 'is-known' : ''} ${orientation === 'black' ? 'is-flip' : ''}`} aria-hidden="true">
      <i className="evp-evalbar-white" style={{ '--at': `${known ? whiteShare(cp) : 50}%` }} />
      {guess !== null && <b className="evp-evalbar-guess" style={{ '--at': `${SHARE[guess]}%` }}><span>{SIGNS[guess]}</span></b>}
      <span className="evp-evalbar-n">{known ? evalText(cp) : '?'}</span>
    </div>
  );
}

/** The seven evaluation signs, Black winning to White winning: the keys an annotator would press. */
function JudgeKeys({ value, onChange }) {
  const chosen = JUDGMENTS.find(j => j.value === value);
  return (
    <div className="evp-judge">
      <div className="evp-keys" role="radiogroup" aria-label={t('Who stands better?')} dir="ltr">
        {JUDGMENTS.map(j => (
          <button key={j.value} type="button" role="radio" aria-checked={value === j.value}
            className={`evp-key ${value === j.value ? 'is-chosen' : ''}`} onClick={() => onChange(j.value)} aria-label={t(j.label)} title={t(j.label)}>
            {SIGNS[j.value]}
          </button>
        ))}
      </div>
      <div className="evp-keys-ends" aria-hidden="true" dir="ltr"><span>{t('Black')}</span><span>{t('Equal')}</span><span>{t('White')}</span></div>
      <p className="evp-keys-say" aria-live="polite">{chosen ? t(chosen.label) : t('Pick the sign that matches the position.')}</p>
    </div>
  );
}

/**
 * The time on the chess clock. It ticks on its own, so only these digits are drawn again each second,
 * not the board and the rest of the page.
 */
function ThinkTime({ clock, running }) {
  const read = () => clock.current.total + (clock.current.since ? Date.now() - clock.current.since : 0);
  const [ms, setMs] = useState(read);
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => setMs(read()), 1000);
    return () => clearInterval(id);
  }, [running]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = clockText(ms);
  return <span className={`evp-press-time ${running ? '' : 'is-stopped'}`} role="timer" aria-label={t('Thinking time {time}', { time: text })}><bdi>{text}</bdi></span>;
}

/** Notes on one position: three guided fields and free text, kept on this device only. */
function Notes({ id, fen, onSaved }) {
  const [note, setNote] = useState(null);
  const [state, setState] = useState('');
  const timer = useRef(null);
  const latest = useRef(null);
  useEffect(() => {
    let live = true;
    setNote(null);
    getNote(id).then(n => { if (live) setNote(n || emptyNote(id, fen)); }).catch(() => { if (live) { setNote(emptyNote(id, fen)); setState('error'); } });
    return () => { live = false; };
  }, [id, fen]);
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const n = latest.current;
    if (!n) return;
    latest.current = null;
    saveNote(n).then(() => { setState('saved'); onSaved?.(); }).catch(() => setState('error'));
  }, [onSaved]);
  useEffect(() => flush, [flush, id]);
  const change = (field, value) => {
    const next = { ...note, [field]: value, fen };
    setNote(next);
    latest.current = next;
    setState('typing');
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  };
  if (!note) return null;
  const field = (key, label, hint, rows = 2) => (
    <label className="evp-note-field">
      <span>{label}</span>
      <textarea rows={rows} value={note[key]} placeholder={hint} onChange={e => change(key, e.target.value)} onBlur={flush} maxLength={4000} />
    </label>
  );
  return (
    <section className="evp-notes" aria-labelledby="evp-notes-title">
      <div className="evp-notes-head">
        <h2 id="evp-notes-title">{t('Your notes')}</h2>
        <span className={`evp-notes-state is-${state}`} role="status">
          {state === 'saved' ? t('Saved on this device') : state === 'error' ? t('This browser could not save the note.') : state === 'typing' ? t('Saving…') : t('Only on this device')}
        </span>
      </div>
      <div className="evp-note-grid">
        {field('strengths', t('Strengths'), t('What is good in your position?'))}
        {field('weaknesses', t('Weaknesses'), t('Weak pawns, bad pieces, holes…'))}
        {field('plan', t('Plan'), t('Where should your pieces go?'))}
      </div>
      {field('text', t('Anything else'), t('Lines you looked at, ideas to remember'), 3)}
    </section>
  );
}

/** Every note on this device, with a small board each. */
function Notebook({ open, onClose, onOpen, onImported, notify, version }) {
  const [notes, setNotes] = useState(null);
  const file = useRef(null);
  const load = useCallback(() => { listNotes().then(setNotes).catch(() => setNotes([])); }, []);
  useEffect(() => { if (open) load(); }, [open, load, version]);
  if (!open) return null;
  const download = () => {
    const blob = new Blob([exportNotes(notes || [])], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `chess-arena-notes-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const upload = async e => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try { const n = await importNotes(await f.text()); notify(t('{n} notes added.', { n: num(n) })); load(); onImported?.(); }
    catch (error) { notify(t(error.message)); }
  };
  return (
    <section className="panel evp-notebook" aria-labelledby="evp-notebook-title">
      <div className="evp-notebook-head">
        <h2 id="evp-notebook-title"><BookOpen size={19} aria-hidden="true" /> {t('My notebook')}</h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label={t('Close the notebook')}><X size={18} /></button>
      </div>
      <p className="muted small">{t('Your notes stay in this browser and are never sent to us. Export them to keep a copy or to move them to another device.')}</p>
      <div className="evp-notebook-tools">
        <button type="button" className="btn btn-sm" onClick={download} disabled={!notes?.length}><Download size={15} aria-hidden="true" /> {t('Export notes')}</button>
        <button type="button" className="btn btn-sm" onClick={() => file.current?.click()}><Upload size={15} aria-hidden="true" /> {t('Import notes')}</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={upload} />
      </div>
      {notes === null ? <p className="muted small">{t('Loading…')}</p>
        : !notes.length ? <p className="evp-notebook-empty">{t('No notes yet. Write what you see in a position, and it will be kept here.')}</p>
          : (
            <ul className="evp-notebook-list">
              {notes.map(n => (
                <li key={n.id}>
                  <button type="button" className="evp-notebook-item" onClick={() => onOpen(n)}>
                    <span className="evp-notebook-board"><Board fen={n.fen || 'start'} movable={false} drawable={false} sound={false} coordinates={false} animation={0} label={t('Position of the note')} /></span>
                    <span className="evp-notebook-text">
                      <b>{n.plan || n.strengths || n.text || n.weaknesses}</b>
                      <small>{new Date(n.updatedAt).toLocaleDateString(language() === 'ar' ? 'ar' : undefined)}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
    </section>
  );
}

/** How often each kind of idea is found. */
function SkillMap({ player }) {
  const themes = player?.themes || {};
  const weakest = weakestTheme(themes);
  const shown = THEMES.filter(k => k !== 'improve');
  return (
    <section className="panel evp-skills" aria-labelledby="evp-skills-title">
      <h2 id="evp-skills-title">{t('Skill map')}</h2>
      <ul>
        {shown.map(k => {
          const s = themes[k] || { seen: 0, found: 0 };
          const pct = s.seen ? Math.round((s.found / s.seen) * 100) : 0;
          return (
            <li key={k} className={k === weakest ? 'is-weakest' : ''}>
              <span className="evp-skill-name">{t(THEME_NAMES[k])}</span>
              <span className="evp-skill-bar" aria-hidden="true"><i style={{ inlineSize: `${pct}%` }} /></span>
              <span className="evp-skill-n">{s.seen ? `${num(s.found)}/${num(s.seen)}` : '–'}</span>
            </li>
          );
        })}
      </ul>
      <p className="muted small">{weakest ? t('Work on: {theme}. It is the idea you find least often.', { theme: t(THEME_NAMES[weakest]) }) : t('Answer a few positions of each kind to see your weakest idea.')}</p>
    </section>
  );
}


export default function EvaluatePage({ user, go, notify, clientId }) {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [position, setPosition] = useState(null);
  const [played, setPlayed] = useState(null);
  const [judgment, setJudgment] = useState(null);
  const [judgeOpen, setJudgeOpen] = useState(false); // on phones the judged scale folds into one line
  const [candidates, setCandidates] = useState([]);
  const [chosen, setChosen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [access, setAccess] = useState(null);
  const [player, setPlayer] = useState(null);
  const [rating, setRating] = useState(null);
  const [nextError, setNextError] = useState('');
  const [view, setView] = useState(null); // { title, moves, ply }: a line shown on the board
  const [playout, setPlayout] = useState(null); // { moves, thinking }
  const [tab, setTab] = useState('result');
  const [notesOpen, setNotesOpen] = useState(false);
  const [notebook, setNotebook] = useState(false);
  const [noteVersion, setNoteVersion] = useState(0);
  const [imported, setImported] = useState(0); // notes imported from a file: the open note is read again
  const [skills, setSkills] = useState(false);
  const [settings, setSettings] = useState(null);
  const [subscribe, setSubscribe] = useState(false);
  const compact = useCompact();
  useBookFonts();
  const play = usePlay();
  const resultRef = useRef(null);
  const boardRef = useRef(null);
  const clock = useRef({ total: 0, since: null });

  useEffect(keepNotes, []);

  const startPosition = useCallback((p, answer = null) => {
    setPosition(p);
    setPlayed(answer);
    setJudgment(answer ? answer.judgment : null);
    setJudgeOpen(false);
    setCandidates(answer ? (answer.candidates || []).map(c => c.uci) : []);
    setChosen(answer ? answer.move.uci : null);
    setView(null);
    setPlayout(null);
    setRating(null);
    setNextError('');
    setTab('result');
    setNotesOpen(false);
    clock.current = { total: answer ? answer.thinkMs || 0 : 0, since: answer ? null : Date.now() };
  }, []);

  const load = useCallback(() => {
    setLoadError('');
    api(`/api/evaluate/daily?clientId=${enc(clientId || '')}`)
      .then(d => { setData(d); setAccess(d.access); setPlayer(d.player); startPosition(d.position, d.played); })
      .catch(e => setLoadError(e.message));
  }, [clientId, startPosition]);
  useEffect(load, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // the think clock: counts while the page is in view, never ends the position
  useEffect(() => {
    if (!position || played) return undefined;
    const c = clock.current;
    const pause = () => { if (c.since) { c.total += Date.now() - c.since; c.since = null; } };
    const resume = () => { if (!c.since && document.visibilityState === 'visible') c.since = Date.now(); };
    const onVisible = () => (document.visibilityState === 'visible' ? resume() : pause());
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [position, played]);
  const thinkMs = () => clock.current.total + (clock.current.since ? Date.now() - clock.current.since : 0);

  useEffect(() => {
    if (!data?.preparing) return undefined;
    const id = setTimeout(load, 120_000); // a position is on its way: check now and then, not every few seconds
    return () => clearTimeout(id);
  }, [data, load]);

  const turn = position ? position.fen.split(' ')[1] : 'w';
  const orientation = turn === 'b' ? 'black' : 'white';
  const toTop = () => window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' });
  const showBoard = () => { if (compact) requestAnimationFrame(() => boardRef.current?.scrollIntoView({ block: 'start', behavior: reduceMotion() ? 'auto' : 'smooth' })); };

  // ---------------------------------------------------------------- answering
  const judge = value => { setJudgment(value); setJudgeOpen(false); showBoard(); }; // on phones: the board and the dock fill the screen
  const onCandidate = (from, to, promotion) => {
    if (played || judgment === null) return false;
    const uci = `${from}${to}${promotion || ''}`;
    let move;
    try { move = new Chess(position.fen).move({ from, to, promotion: promotion || 'q' }); } catch { return false; }
    const full = `${move.from}${move.to}${move.promotion || ''}`;
    setCandidates(list => (list.includes(full) ? list : [...list, full].slice(-MAX_CANDIDATES)));
    setChosen(full);
    return uci.length >= 4;
  };
  const removeCandidate = uci => {
    setCandidates(list => list.filter(c => c !== uci));
    setChosen(c => (c === uci ? null : c));
  };

  const commit = async () => {
    if (!position || !chosen || judgment === null || busy) return;
    setBusy(true);
    const ms = thinkMs();
    try {
      const answer = await api(`/api/evaluate/${enc(position.id)}/answer`, {
        method: 'POST', body: { judgment, move: chosen, candidates: candidates.filter(c => c !== chosen), thinkMs: ms, clientId },
      });
      clock.current = { total: answer.thinkMs ?? ms, since: null };
      setPlayed(answer);
      setTab('result');
      if (answer.access) setAccess(answer.access);
      if (answer.player) setPlayer(answer.player);
      setRating(answer.rating || null);
      const mark = answer.move.mark;
      if (mark === 'best' || mark === 'excellent') { playCorrectSound({ delay: 0.02 }); goodMoment('evaluate'); }
      else if (mark === 'mistake') playMissSound();
      requestAnimationFrame(() => {
        resultRef.current?.focus({ preventScroll: true });
        resultRef.current?.scrollIntoView?.({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' });
      });
    } catch (e) {
      if (e.status === 402) openSubscribe();
      else notify(e.message);
    } finally { setBusy(false); }
  };

  const next = async () => {
    setBusy(true);
    setNextError('');
    try {
      const d = await api('/api/evaluate/next', { method: 'POST' });
      if (d.access) setAccess(d.access);
      startPosition(d.position);
      toTop();
    } catch (e) {
      if (e.data?.access) setAccess(e.data.access);
      if (e.status === 402) openSubscribe();
      else { setNextError(e.message); if (compact) notify(e.message); }
    } finally { setBusy(false); }
  };

  const openNote = async note => {
    if (note.id === position?.id) { setNotebook(false); toTop(); return; }
    try {
      const d = await api(`/api/evaluate/${enc(note.id)}?clientId=${enc(clientId || '')}`);
      startPosition(d.position, d.played);
      setNotebook(false);
      toTop();
    } catch (e) { notify(e.message); }
  };

  const share = async () => {
    const text = shareText({
      number: position.number || data?.number, score: played.score, judgeRight: played.judgment === played.truth,
      mark: played.move.mark, thinkMs: played.thinkMs, url: `${window.location.origin}/evaluate`,
    });
    if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(text); notify(t('Copied. Paste it in any chat.')); } catch { notify(t('Could not copy the result.')); }
  };

  const openSubscribe = () => {
    if (!user) { go('signin'); return; }
    if (settings) { setSubscribe(true); return; }
    api('/api/bot-settings').then(s => { setSettings(s); setSubscribe(true); }).catch(e => notify(e.message));
  };
  useEffect(() => {
    if (played && access && !access.pro && !settings) api('/api/bot-settings').then(setSettings).catch(() => {});
  }, [played, access, settings]);
  const proPrice = (() => {
    if (play.inApp) { const p = cheapestPass('pro', play); return p ? playPriceLabel(p, language()) : ''; }
    const plan = (settings?.plans || []).slice().sort((a, b) => a.days - b.days)[0];
    return plan ? formatMoney(plan.price, settings.currency) : '';
  })();

  // ---------------------------------------------------------------- Play it out, against the browser engine
  const playoutLimit = access?.premium ? Infinity : FREE_PLAYOUT;
  const playoutFen = playout ? fenAfter(position.fen, playout.moves, playout.moves.length) : null;
  const onPlayoutMove = (from, to, promotion) => {
    if (!playout || playout.thinking) return false;
    const now = fenAfter(position.fen, playout.moves, playout.moves.length).fen;
    let move;
    try { move = new Chess(now).move({ from, to, promotion: promotion || 'q' }); } catch { return false; }
    const moves = [...playout.moves, `${move.from}${move.to}${move.promotion || ''}`];
    setPlayout({ moves, thinking: true });
    const after = fenAfter(position.fen, moves, moves.length).fen;
    const over = new Chess(after).isGameOver();
    if (over) { setPlayout({ moves, thinking: false }); return true; }
    playEngines().analyse(after, { depth: access?.premium ? 16 : 10 })
      .then(([best]) => setPlayout(p => (p && p.moves.length === moves.length ? { moves: best ? [...moves, best.move] : moves, thinking: false } : p)))
      .catch(() => { setPlayout(p => (p ? { ...p, thinking: false } : p)); notify(t('The engine could not start in this browser.')); });
    return true;
  };
  const showLine = (title, moves) => { setPlayout(null); setView({ title, moves, ply: 1 }); showBoard(); };
  const startPlayout = () => { setView(null); setPlayout({ moves: [], thinking: false }); showBoard(); };

  // ---------------------------------------------------------------- states before a position
  const title = (
    <header className="evp-head">
      <div className="evp-title"><h1>{t('Evaluate the Position')}</h1><p className="evp-tagline">{t('Find the quiet move a master would play')}</p></div>
    </header>
  );
  const shell = body => (
    <div className="page evp">
      <Terrain fen="r1bq1rk1/pp2bppp/2n1pn2/3p4/2PP4/2N2N2/PP2BPPP/R2QKB1R w KQ - 0 9" orientation="white" />
      {title}
      {body}
    </div>
  );
  if (loadError) return shell(<div className="panel evp-state" role="alert"><p>{loadError}</p><button className="btn" onClick={load}><RefreshCw size={16} /> {t('Try again')}</button></div>);
  if (!data) return shell(<div className="evp-stage" aria-busy="true"><div className="evp-skeleton" /><div className="evp-skeleton is-panel" /></div>);
  if (!position) return shell(<div className="panel evp-state" role="status"><p>{t('Today’s position is being chosen. It will be here soon.')}</p><button className="btn" onClick={load}><RefreshCw size={16} /> {t('Check again')}</button></div>);

  // ---------------------------------------------------------------- the page
  const locked = Boolean(played);
  const lineView = view ? fenAfter(position.fen, view.moves, view.ply) : null;
  const shownFen = playoutFen?.fen || lineView?.fen || position.fen;
  const lastMove = playoutFen?.last || lineView?.last || null;
  // after the reveal the map shows where the best plan leads, until the board shows something else
  const terrainFen = playoutFen?.fen || lineView?.fen || (locked && played.lines[0]?.pv?.length ? fenAfterLine(position.fen, played.lines[0].pv, 4) : position.fen);
  const arrows = [];
  if (!view && !playout) {
    for (const c of candidates) if (c !== chosen) arrows.push({ from: c.slice(0, 2), to: c.slice(2, 4), color: 'blue' });
    if (chosen) arrows.push({ from: chosen.slice(0, 2), to: chosen.slice(2, 4), color: locked && played.move.mark === 'mistake' ? 'red' : 'yellow' });
    if (locked && played.best.uci !== chosen) arrows.push({ from: played.best.uci.slice(0, 2), to: played.best.uci.slice(2, 4), color: 'green' });
    if (locked && chosen === played.best.uci) arrows[arrows.length - 1].color = 'green';
  } else if (view && view.ply < view.moves.length) {
    const n = view.moves[view.ply];
    arrows.push({ from: n.slice(0, 2), to: n.slice(2, 4), color: 'green' });
  }
  const isDaily = position.daily;
  const markInfo = locked ? moveMark(played.move.mark) : null;
  const idea = locked ? (() => {
    const c = classifyMove(position.fen, played.best.uci, { pv: played.lines[0]?.pv || [played.best.uci] });
    const s = themeSentence({ ...c, theme: played.theme }, played.best.san);
    return played.explanation || t(THEME_SENTENCES[played.theme] ? s.text : THEME_SENTENCES.improve, { ...s.params, piece: t(s.params.piece) });
  })() : '';
  const movable = !locked && judgment !== null ? turn : false;
  const outcome = locked && player ? { result: ratingResult(played.move.mark), delta: rating ? rating.delta : played.delta ?? null } : null;
  const chosenJudgment = JUDGMENTS.find(j => j.value === judgment);
  const notes = <Notes key={`${position.id}-${imported}`} id={position.id} fen={position.fen} onSaved={() => setNoteVersion(v => v + 1)} />;
  const tabs = [
    ['result', t('Result')],
    ['lines', t('Lines')],
    played?.master ? ['game', t('The game')] : null,
    compact ? ['notes', t('Notes')] : null,
  ].filter(Boolean);
  const shownTab = tabs.some(([k]) => k === tab) ? tab : 'result';
  const onTabKey = e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const rtl = document.documentElement.dir === 'rtl';
    const step = (e.key === 'ArrowRight') !== rtl ? 1 : -1;
    const i = tabs.findIndex(([k]) => k === shownTab);
    const nextTab = tabs[(i + step + tabs.length) % tabs.length][0];
    setTab(nextTab);
    requestAnimationFrame(() => document.getElementById(`evp-tab-${nextTab}`)?.focus());
  };
  const signinPrompt = (
    <div className="evp-signin">
      <p>{t('Sign in to get your Elo for positions and climb the ranks.')}</p>
      <button type="button" className="btn btn-sm" onClick={() => go('signin')}>{t('Sign in')}</button>
    </div>
  );
  const label = position.rematch ? t('A position you missed, back again') : isDaily ? t('Daily position {n}', { n: num(position.number || data.number) }) : t('Extra position');
  const primary = access?.pro
    ? <button className="btn btn-primary btn-lg btn-block" onClick={next} disabled={busy || access.left <= 0}>{busy ? t('Finding a position…') : t('Next position')}</button>
    : <button className="btn btn-primary btn-lg btn-block" onClick={openSubscribe}>{!user ? t('Sign in to get Pro') : proPrice ? t('Get Pro, from {price}', { price: proPrice }) : t('Get Pro')}</button>;

  const fullmove = Number(position.fen.split(' ')[5]) || 1;
  const moveNo = turn === 'w' ? `${fullmove}.` : `${fullmove}…`;
  const tone = locked ? MARK_TONE[played.move.mark] : '';
  const judgeRight = locked && played.judgment === played.truth;
  const truthJudgment = locked ? JUDGMENTS.find(j => j.value === played.truth) : null;
  const pressClock = (
    <button type="button" className="evp-press" onClick={commit} disabled={busy || !chosen || judgment === null}>
      <ThinkTime key={`${position.id}-${locked}`} clock={clock} running={!locked} />
      <span className="evp-press-say">{busy ? t('Checking…') : chosen ? withMove(t('Commit {move}', { move: MARK }), <Move san={sanOf(position.fen, chosen)} />) : t('Commit your move')}</span>
    </button>
  );

  return (
    <div className={`page evp ${compact ? 'is-compact' : ''} ${compact && locked ? 'has-actbar' : ''} ${locked ? `is-revealed is-${tone}` : ''}`}>
      <Terrain fen={terrainFen} orientation={orientation} />
      <header className="evp-head">
        <div className="evp-title">
          <p className="evp-kicker">{label}</p>
          <h1>{t('Evaluate the Position')}</h1>
          <p className="evp-tagline">{t('Find the quiet move a master would play')}</p>
        </div>
        {player ? <EloMedal player={player} /> : !compact && signinPrompt}
      </header>

      <div className="evp-bar">
        <span className={`evp-turn is-${turn}`}><span aria-hidden="true" />{turn === 'w' ? t('White to move') : t('Black to move')}</span>
        {locked && <span className="evp-bar-time">{t('Found in {time}.', { time: clockText(played.thinkMs || 0) })}</span>}
        <span className="evp-bar-tools">
          <button type="button" className={`evp-tool ${notebook ? 'is-on' : ''}`} onClick={() => setNotebook(o => !o)} aria-expanded={notebook} aria-label={compact ? t('Notebook') : undefined}><BookOpen size={16} aria-hidden="true" /><span className="evp-btn-text">{t('Notebook')}</span></button>
          {player && <button type="button" className={`evp-tool ${skills ? 'is-on' : ''}`} onClick={() => setSkills(o => !o)} aria-expanded={skills}>{t('Skill map')}</button>}
        </span>
      </div>

      <Notebook open={notebook} onClose={() => setNotebook(false)} onOpen={openNote} onImported={() => setImported(v => v + 1)} notify={notify} version={noteVersion} />
      {skills && player && <SkillMap player={player} />}

      <div className="evp-stage">
        <div className="evp-board-col" ref={boardRef}>
          {player && <Match player={player} position={position} outcome={outcome} />}
          <div className="evp-boardwrap">
            <EvalBar guess={judgment} cp={locked ? played.evalCp : null} orientation={orientation} />
            <div className="evp-board">
              <Board fen={shownFen} orientation={orientation} lastMove={lastMove} arrows={arrows} animation={160}
                movable={playout ? (playout.thinking || playout.moves.length >= playoutLimit * 2 ? false : turn) : movable}
                onMove={playout ? onPlayoutMove : onCandidate}
                label={t('The position to evaluate')} />
            </div>
          </div>
          {view && (
            <div className="evp-viewer" dir="ltr">
              <span className="evp-viewer-title">{view.title}</span>
              <button type="button" className="evp-ctl" onClick={() => setView(v => ({ ...v, ply: Math.max(0, v.ply - 1) }))} disabled={view.ply === 0} aria-label={t('Previous move')}><ChevronLeft size={20} /></button>
              <span className="evp-viewer-n"><bdi>{num(view.ply)}</bdi> / <bdi>{num(view.moves.length)}</bdi></span>
              <button type="button" className="evp-ctl" onClick={() => setView(v => ({ ...v, ply: Math.min(v.moves.length, v.ply + 1) }))} disabled={view.ply >= view.moves.length} aria-label={t('Next move')}><ChevronRight size={20} /></button>
              <button type="button" className="evp-link" onClick={() => setView(null)}><RotateCcw size={14} aria-hidden="true" /> {t('Back to the position')}</button>
            </div>
          )}
          {playout && (
            <div className="evp-viewer" role="status">
              <span className="evp-viewer-title">{playout.thinking ? t('The engine is thinking…') : playout.moves.length >= playoutLimit * 2 ? t('That is {n} moves. Premium plays on as long as you like.', { n: num(FREE_PLAYOUT) }) : t('Your move. The engine answers.')}</span>
              <button type="button" className="evp-link" onClick={() => setPlayout(null)}><RotateCcw size={14} aria-hidden="true" /> {t('Back to the position')}</button>
            </div>
          )}
          {!compact && notes}
        </div>

        <div className="evp-panel-col">
          {!locked && (
            <section className="evp-desk" aria-label={t('Your answer')}>
              {compact && judgment !== null && !judgeOpen ? (
                <div className="evp-judged">
                  <span className="evp-step-n" aria-hidden="true">1</span>
                  <p><span>{t('Your judgment')}</span><b><span className="evp-sign" dir="ltr">{SIGNS[judgment]}</span> {t(chosenJudgment.label)}</b></p>
                  <button type="button" className="evp-link" onClick={() => setJudgeOpen(true)}>{t('Change')}</button>
                </div>
              ) : (
                <div className={`evp-step ${judgment !== null ? 'is-done' : ''}`}>
                  <h2><span className="evp-step-n" aria-hidden="true">1</span>{t('Who stands better?')}</h2>
                  <JudgeKeys value={judgment} onChange={judge} />
                </div>
              )}
              <div className={`evp-step ${judgment === null ? 'is-waiting' : ''}`}>
                <h2><span className="evp-step-n" aria-hidden="true">2</span>{t('Find the best move')}</h2>
                <p className="evp-hint">{judgment === null ? t('Judge the position first. Then the board opens.') : t('Play the moves you are thinking about, up to three. They stay as arrows. Pick one and commit it.')}</p>
                <ol className="evp-sheet" aria-label={t('Your moves')}>
                  {[0, 1, 2].map(i => {
                    const c = candidates[i];
                    return (
                      <li key={i} className={c ? (chosen === c ? 'is-chosen' : '') : 'is-empty'}>
                        <span className="evp-sheet-no" dir="ltr">{moveNo}</span>
                        {c ? (
                          <>
                            <button type="button" className="evp-sheet-move" onClick={() => setChosen(c)} aria-pressed={chosen === c} ><Move san={sanOf(position.fen, c)} /></button>
                            <button type="button" className="evp-sheet-x" onClick={() => removeCandidate(c)} aria-label={t('Remove {move}', { move: sanOf(position.fen, c) })}><X size={14} /></button>
                          </>
                        ) : <span className="evp-sheet-blank" aria-hidden="true" />}
                      </li>
                    );
                  })}
                </ol>
                {pressClock}
              </div>
            </section>
          )}

          {!locked && compact && (
            <>
              <button type="button" className="evp-link evp-notes-toggle" aria-expanded={notesOpen} onClick={() => setNotesOpen(o => !o)}>
                <NotebookPen size={16} aria-hidden="true" /> {notesOpen ? t('Hide your notes') : t('Write notes on this position')}
              </button>
              {notesOpen && notes}
            </>
          )}

          {locked && (
            <section className={`evp-result is-${tone}`} ref={resultRef} tabIndex={-1} aria-live="polite">
              <header className="evp-verdict">
                <div>
                  <p className="evp-verdict-move" dir="ltr"><span>{moveNo}</span><Move san={played.move.san} /><em>{GLYPH[played.move.mark]}</em></p>
                  <p className="evp-verdict-word">{t(markInfo.label)}</p>
                </div>
                <p className="evp-verdict-score" dir="ltr"><b>{num(played.score)}</b><span>/{num(100)}</span></p>
                {played.points && (
                  <dl className="evp-points">
                    <div><dt>{t('Judgment')}</dt><dd>{num(played.points.judge)}</dd></div>
                    <div><dt>{t('Move')}</dt><dd>{num(played.points.move)}</dd></div>
                    <div><dt>{t('Speed')}</dt><dd>{num(played.points.speed)}</dd></div>
                  </dl>
                )}
                {outcome && outcome.delta !== null && (
                  <p className={`evp-delta ${outcome.delta > 0 ? 'is-up' : outcome.delta < 0 ? 'is-down' : ''}`}>{t('Your Elo')} <b dir="ltr">{num(player.rating)}</b> <em dir="ltr">{signed(outcome.delta)}</em></p>
                )}
              </header>

              <div className="evp-tabs" role="tablist" aria-label={t('The answer')}>
                {tabs.map(([k, name]) => (
                  <button key={k} type="button" role="tab" id={`evp-tab-${k}`} aria-selected={shownTab === k} aria-controls="evp-tabpanel" tabIndex={shownTab === k ? 0 : -1}
                    className={`evp-tab ${shownTab === k ? 'is-on' : ''}`} onClick={() => setTab(k)} onKeyDown={onTabKey}>{name}</button>
                ))}
              </div>

              <div className="evp-tabpanel" id="evp-tabpanel" role="tabpanel" aria-labelledby={`evp-tab-${shownTab}`}>
                {shownTab === 'result' && (
                  <>
                    <blockquote className="evp-comment">
                      <p className="evp-comment-move" dir="ltr"><span>{moveNo}</span><Move san={played.best.san} /><em>!</em></p>
                      <p className="evp-comment-theme">{t(THEME_NAMES[played.theme] || THEME_NAMES.improve)}</p>
                      <p className="evp-comment-text">{idea}</p>
                      {played.right.length > 1 && <p className="evp-comment-also">{withMove(t('also good: {moves}', { moves: MARK }), played.right.filter(r => r.uci !== played.best.uci).map((r, i) => <React.Fragment key={r.uci}>{i ? ', ' : ''}<Move san={r.san} /></React.Fragment>))}</p>}
                    </blockquote>
                    <dl className="evp-judgments">
                      <div className={judgeRight ? 'is-right' : ''}><dt>{t('Your judgment')}</dt><dd><span className="evp-sign" dir="ltr">{SIGNS[played.judgment]}</span>{t(JUDGMENTS.find(j => j.value === played.judgment)?.label || 'Equal')}</dd></div>
                      <div><dt>{t('The engine')}</dt><dd><span className="evp-sign" dir="ltr">{SIGNS[played.truth]}</span>{t(truthJudgment?.label || 'Equal')} <small dir="ltr">{evalText(played.evalCp)}</small></dd></div>
                    </dl>
                    {candidates.length > 1 && (
                      <div className="evp-yours">
                        <h3>{t('Your moves')}</h3>
                        <ul>
                          {candidates.map(c => {
                            const info = c === played.move.uci ? played.move : played.candidates.find(x => x.uci === c);
                            return <li key={c} className={`is-${info ? MARK_TONE[info.mark] : ''} ${chosen === c ? 'is-chosen' : ''}`}><b dir="ltr"><Move san={sanOf(position.fen, c)} />{info ? GLYPH[info.mark] : ''}</b>{info && <small>{t(moveMark(info.mark).label)}</small>}</li>;
                          })}
                        </ul>
                      </div>
                    )}
                    {played.crowd?.total > 1 && (
                      <div className="evp-crowd">
                        <h3>{t('What others played')}</h3>
                        <ul>
                          {played.crowd.moves.map(m => (
                            <li key={m.uci}><Move san={m.san} /><span className="evp-crowd-bar" aria-hidden="true"><i style={{ inlineSize: `${m.pct}%` }} /></span><span dir="ltr">{num(m.pct)}%</span></li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                )}

                {shownTab === 'lines' && (
                  <>
                    <p className="evp-hint">{t('Tap a line to play it on the board.')}</p>
                    <ol className="evp-lines">
                      {played.lines.map((l, i) => (
                        <li key={l.uci}>
                          <button type="button" className={view?.moves === l.pv ? 'is-on' : ''} onClick={() => showLine(t('Line {n}', { n: num(i + 1) }), l.pv)}>
                            <span className="evp-line-eval" dir="ltr">{evalText(l.cp)}</span>
                            <span className="evp-line-moves" dir="ltr">{l.line.map((m, j) => <React.Fragment key={j}>{j ? ' ' : ''}<Move san={m} /></React.Fragment>)}</span>
                          </button>
                        </li>
                      ))}
                    </ol>
                    <button type="button" className="evp-outline" onClick={startPlayout} disabled={Boolean(playout)}>
                      <Swords size={16} aria-hidden="true" /> {t('Play it out against the engine')}
                    </button>
                  </>
                )}

                {shownTab === 'game' && played.master && (
                  <div className="evp-master">
                    <p className="evp-master-names"><b dir="auto">{played.master.white}</b> {played.master.whiteElo ? <span>{num(played.master.whiteElo)}</span> : null}<i aria-hidden="true">–</i><b dir="auto">{played.master.black}</b> {played.master.blackElo ? <span>{num(played.master.blackElo)}</span> : null}</p>
                    <p className="evp-hint" dir="auto">{[played.master.event, played.master.year && !String(played.master.event || '').includes(String(played.master.year)) ? played.master.year : null].filter(Boolean).join(', ')}</p>
                    <p>{withMove(t('The game went {move}.', { move: MARK }), <Move san={played.master.san} />)} {played.master.engineAgrees ? t('The engine agrees.') : withMove(t('The engine prefers {move}.', { move: MARK }), <Move san={played.best.san} />)}</p>
                    {played.master.next?.length > 1 && (
                      <button type="button" className="evp-outline" onClick={() => showLine(t('The game'), played.master.next)}>{t('Show how the game went on')}</button>
                    )}
                  </div>
                )}

                {shownTab === 'notes' && notes}
              </div>
            </section>
          )}

          {locked && (
            <section className="evp-after">
              {!access?.pro && (
                <div className="evp-offer">
                  <h3><Crown size={18} aria-hidden="true" /> {t('Want another position?')}</h3>
                  <p>{t('Your free position for today is done. Pro gives you as many as you like, with a positional rating and a skill map.')}</p>
                  {!compact && primary}
                </div>
              )}
              {!compact && (
                <div className="evp-after-row">
                  {isDaily && <button className="evp-outline" onClick={share}><Share2 size={17} aria-hidden="true" /> {t('Share your result')}</button>}
                  {access?.pro && primary}
                </div>
              )}
              {!compact && nextError && <p className="callout small" role="alert">{nextError}</p>}
            </section>
          )}

          {!player && compact && signinPrompt}
        </div>
      </div>

      {compact && locked && (
        <div className="evp-actbar">
          {isDaily && <button type="button" className="evp-outline evp-actbar-share" onClick={share} aria-label={t('Share your result')}><Share2 size={18} aria-hidden="true" /></button>}
          {primary}
        </div>
      )}

      {subscribe && settings && (
        <SubscribeDialog settings={settings} initialTier="pro" notify={notify} onClose={() => setSubscribe(false)}
          onSent={d => { setSubscribe(false); notify(d?.activated ? t('Pro is active. Enjoy the positions.') : t('Thanks. We will unlock it as soon as the payment is confirmed.')); load(); }} />
      )}
    </div>
  );
}
