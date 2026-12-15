import React, { useMemo, useState } from 'react';
import { Play } from 'lucide-react';
import { parseElo } from '../import/puzzleText.js';
import { PALETTE } from '../puzzles/Art.jsx';
import { MAX_THEMES } from '../puzzles/themes.js';
import { localizeStep } from '../puzzles/text.js';
import ExerciseStep from '../reader/ExerciseStep.jsx';
import Prose from '../ui/Prose.jsx';
import MiniBoard from '../ui/MiniBoard.jsx';
import { Dialog } from '../ui/common.jsx';

/* What the Studio's puzzle screens share: one puzzle in a list, trying it, and changing its Elo and sub-categories. */
export const count = (n, one, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

/** Plays one puzzle exactly as a learner meets it, in either language. Nothing is scored. */
export function TryPuzzle({ puzzle, catalog, onClose, onNext }) {
  const [language, setLanguage] = useState(puzzle.language === 'ar' ? 'ar' : 'en');
  const [done, setDone] = useState(false);
  const [turn, setTurn] = useState(0);
  const step = useMemo(() => localizeStep(puzzle.step, language), [puzzle, language]);
  return (
    <Dialog wide title={step.title || 'Puzzle without a title'} onClose={onClose} footer={<>
      {puzzle.language === 'both' && <button className="btn btn-quiet" onClick={() => { setLanguage(language === 'en' ? 'ar' : 'en'); setDone(false); }}>{language === 'en' ? 'Read it in Arabic' : 'Read it in English'}</button>}
      <button className="btn" onClick={() => { setTurn(turn + 1); setDone(false); }}>Start again</button>
      {onNext && <button className="btn btn-primary" onClick={onNext}>Next puzzle</button>}
    </>}>
      <p className="muted small">{puzzle.themes.map(key => catalog.theme(key)?.name).join(', ')} · Elo {puzzle.min}–{puzzle.max}</p>
      <ExerciseStep key={`${turn}-${language}`} step={step} lookBack onSolved={() => setDone(true)} renderLayout={({ board, prompt, text, feedback }) => (
        <div className="try-puzzle">
          <div>{board}</div>
          <div className="stack" dir={language === 'ar' ? 'rtl' : 'ltr'}>
            {prompt || text}{feedback}
            {done && step.note && <div className="pz-note"><b>Remember</b><Prose text={step.note} /></div>}
            {done && step.source && <p className="pz-source muted" dir="auto">{step.source}</p>}
          </div>
        </div>
      )} />
    </Dialog>
  );
}

const PAGE = 40;
const answerOf = step => step.exercise.root.children.filter(node => node.accepted !== false)[0]?.san;
export const nameOf = puzzle => puzzle.title.split('||')[0].trim() || puzzle.step.explanation.split('||')[0].trim() || 'Find the best move';

/** One puzzle in a list: its board, what it is, and what can be done with it. `lead` stands before the board. */
export function PuzzleRow({ puzzle, catalog, onTry, lead = null, className = '', children }) {
  return (
    <li className={`${puzzle.hidden ? 'is-hidden' : ''} ${className}`}>
      {lead}
      <span className="import-thumb"><MiniBoard fen={puzzle.step.exercise.startingFen} flipped={puzzle.step.exercise.userColor === 'b'} /></span>
      <span className="pack-main">
        <b dir="auto">{nameOf(puzzle)}</b>
        <small className="muted">{puzzle.themes.map(key => catalog.theme(key)?.name).filter(Boolean).join(', ')} · Elo {puzzle.min}–{puzzle.max} · answer {answerOf(puzzle.step)}{puzzle.plays ? ` · solved ${puzzle.wins} of ${puzzle.plays}, rating ${puzzle.rating}` : ''}{puzzle.hidden ? ' · hidden' : ''}</small>
      </span>
      <span className="inline-form"><button className="btn btn-sm" onClick={onTry}><Play size={14} /> Try it</button>{children}</span>
    </li>
  );
}

/** Puzzles as a list of small boards, filtered by category. `actions` adds controls to each row. */
export function PuzzleList({ puzzles, catalog, actions = null }) {
  const [theme, setTheme] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [trying, setTrying] = useState(null);
  const shown = theme ? puzzles.filter(puzzle => puzzle.themes.includes(theme)) : puzzles;
  const used = catalog.themes.filter(item => puzzles.some(puzzle => puzzle.themes.includes(item.key)));
  const at = trying ? shown.findIndex(puzzle => puzzle.key === trying) : -1;
  return (
    <section>
      <div className="inline-form pack-filter">
        <label>Sub-category <select className="select" value={theme} onChange={event => { setTheme(event.target.value); setLimit(PAGE); }}>
          <option value="">All ({puzzles.length})</option>
          {used.map(item => <option key={item.key} value={item.key}>{item.name} ({puzzles.filter(puzzle => puzzle.themes.includes(item.key)).length})</option>)}
        </select></label>
      </div>
      <ul className="pack-list">
        {shown.slice(0, limit).map(puzzle => (
          <PuzzleRow key={puzzle.key} puzzle={puzzle} catalog={catalog} onTry={() => setTrying(puzzle.key)}>{actions?.(puzzle)}</PuzzleRow>
        ))}
      </ul>
      {shown.length > limit && <button className="btn" onClick={() => setLimit(limit + PAGE)}>Show more ({shown.length - limit} left)</button>}
      {at >= 0 && <TryPuzzle key={trying} puzzle={shown[at]} catalog={catalog} onClose={() => setTrying(null)} onNext={shown[at + 1] ? () => setTrying(shown[at + 1].key) : null} />}
    </section>
  );
}

export function EditPuzzle({ puzzle, catalog, onClose, onSave }) {
  const [elo, setElo] = useState(`${puzzle.min}-${puzzle.max}`);
  const [themes, setThemes] = useState(puzzle.themes);
  const [error, setError] = useState('');
  const range = parseElo(elo);
  const toggle = key => setThemes(list => (list.includes(key) ? list.filter(item => item !== key) : [...list, key]));
  const submit = async event => {
    event.preventDefault();
    if (!range) { setError('Write a range like 300-400.'); return; }
    if (!themes.length || themes.length > MAX_THEMES) { setError('Choose one to four sub-categories.'); return; }
    try { await onSave({ ...range, themes }); } catch (problem) { setError(problem.message); }
  };
  return (
    <Dialog wide title="Elo and sub-categories" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label className="field"><span className="field-label">Elo</span><input className="input" value={elo} onChange={event => setElo(event.target.value)} /><span className="field-hint">A range like 300-400. Players near it meet this puzzle.</span></label>
        <fieldset className="field pack-themes"><legend className="field-label">Sub-categories <i>one to four; the first one you tick is the main one</i></legend>
          {catalog.categories.filter(category => category.themes.length).map(category => (
            <div key={category.key}><b><span className="lib-dot" style={{ background: PALETTE[category.color][0] }} /> {category.name}</b>
              {category.themes.map(theme => <label key={theme.key}><input type="checkbox" checked={themes.includes(theme.key)} onChange={() => toggle(theme.key)} /> {theme.name}{themes[0] === theme.key ? <i className="muted"> main</i> : null}</label>)}
            </div>
          ))}
        </fieldset>
        {error && <p className="field-error">{error}</p>}
        <div className="dialog-actions"><button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button><button className="btn btn-primary">Save</button></div>
      </form>
    </Dialog>
  );
}

