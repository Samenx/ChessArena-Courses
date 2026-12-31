import React, { useMemo, useState } from 'react';
import { Play } from 'lucide-react';
import { parseElo } from '../import/puzzleText.js';
import { PALETTE } from '../puzzles/Art.jsx';
import { MAX_THEMES, wordsOf } from '../puzzles/themes.js';
import { localizeStep, pickLanguage } from '../puzzles/text.js';
import ExerciseStep from '../reader/ExerciseStep.jsx';
import Prose from '../ui/Prose.jsx';
import MiniBoard from '../ui/MiniBoard.jsx';
import { Dialog } from '../ui/common.jsx';
import { dateLocale, t, translate } from '../i18n.js';

/* What the Studio's puzzle screens share: one puzzle in a list, trying it, and changing its Elo and sub-categories. */
export const count = (n, one, many = `${one}s`) => t(`{n} ${n === 1 ? one : many}`, { n: n.toLocaleString('en') });

/** Plays one puzzle exactly as a learner meets it, in either language. Nothing is scored. */
export function TryPuzzle({ puzzle, catalog, onClose, onNext }) {
  const [language, setLanguage] = useState(puzzle.language === 'ar' ? 'ar' : 'en');
  const [done, setDone] = useState(false);
  const [turn, setTurn] = useState(0);
  const step = useMemo(() => localizeStep(puzzle.step, language), [puzzle, language]);
  return (
    <Dialog wide title={step.title || t('Puzzle without a title')} onClose={onClose} footer={<>
      {puzzle.language === 'both' && <button className="btn btn-quiet" onClick={() => { setLanguage(language === 'en' ? 'ar' : 'en'); setDone(false); }}>{language === 'en' ? t('Read it in Arabic') : t('Read it in English')}</button>}
      <button className="btn" onClick={() => { setTurn(turn + 1); setDone(false); }}>{t('Start again')}</button>
      {onNext && <button className="btn btn-primary" onClick={onNext}>{t('Next puzzle')}</button>}
    </>}>
      <p className="muted small">{t('{v} · Elo {min}–{max}', { v: puzzle.themes.map(key => themeName(catalog.theme(key))).join(', '), min: puzzle.min, max: puzzle.max })}</p>
      <ExerciseStep key={`${turn}-${language}`} step={step} lookBack onSolved={() => setDone(true)} renderLayout={({ board, prompt, text, feedback }) => (
        <div className="try-puzzle">
          <div>{board}</div>
          <div className="stack" dir={language === 'ar' ? 'rtl' : 'ltr'}>
            {prompt || text}{feedback}
            {done && step.note && <div className="pz-note"><b>{t('Remember')}</b><Prose text={step.note} /></div>}
            {done && step.source && <p className="pz-source muted" dir="auto">{step.source}</p>}
          </div>
        </div>
      )} />
    </Dialog>
  );
}

const PAGE = 40;
const answerOf = step => step.exercise.root.children.filter(node => node.accepted !== false)[0]?.san;
const language = () => dateLocale() || 'en';
export const nameOf = puzzle => pickLanguage(puzzle.title, language()) || pickLanguage(puzzle.step.explanation, language()) || t('Find the best move');
/** The name of a category or sub-category in the reader's language. */
export const themeName = item => (item ? wordsOf(item, 'name', language(), translate) : '');

/** One puzzle in a list: its board, what it is, and what can be done with it. `lead` stands before the board. */
export function PuzzleRow({ puzzle, catalog, onTry, lead = null, className = '', children }) {
  return (
    <li className={`${puzzle.hidden ? 'is-hidden' : ''} ${className}`}>
      {lead}
      <span className="import-thumb"><MiniBoard fen={puzzle.step.exercise.startingFen} flipped={puzzle.step.exercise.userColor === 'b'} /></span>
      <span className="pack-main">
        <b dir="auto">{nameOf(puzzle)}</b>
        <small className="muted">{puzzle.plays ? puzzle.hidden ? t('{v} · Elo {min}–{max} · answer {step} · solved {wins} of {plays}, rating {rating} · hidden', { v: puzzle.themes.map(key => themeName(catalog.theme(key))).filter(Boolean).join(', '), min: puzzle.min, max: puzzle.max, step: answerOf(puzzle.step), wins: puzzle.wins, plays: puzzle.plays, rating: puzzle.rating }) : t('{v} · Elo {min}–{max} · answer {step} · solved {wins} of {plays}, rating {rating}', { v: puzzle.themes.map(key => themeName(catalog.theme(key))).filter(Boolean).join(', '), min: puzzle.min, max: puzzle.max, step: answerOf(puzzle.step), wins: puzzle.wins, plays: puzzle.plays, rating: puzzle.rating }) : puzzle.hidden ? t('{v} · Elo {min}–{max} · answer {step} · hidden', { v: puzzle.themes.map(key => themeName(catalog.theme(key))).filter(Boolean).join(', '), min: puzzle.min, max: puzzle.max, step: answerOf(puzzle.step) }) : t('{v} · Elo {min}–{max} · answer {step}', { v: puzzle.themes.map(key => themeName(catalog.theme(key))).filter(Boolean).join(', '), min: puzzle.min, max: puzzle.max, step: answerOf(puzzle.step) })}</small>
      </span>
      <span className="inline-form"><button className="btn btn-sm" onClick={onTry}><Play size={14} /> {t('Try it')}</button>{children}</span>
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
        <label>{t('Sub-category')} <select className="select" value={theme} onChange={event => { setTheme(event.target.value); setLimit(PAGE); }}>
          <option value="">{t('All ({n})', { n: puzzles.length })}</option>
          {used.map(item => <option key={item.key} value={item.key}>{themeName(item)} ({puzzles.filter(puzzle => puzzle.themes.includes(item.key)).length})</option>)}
        </select></label>
      </div>
      <ul className="pack-list">
        {shown.slice(0, limit).map(puzzle => (
          <PuzzleRow key={puzzle.key} puzzle={puzzle} catalog={catalog} onTry={() => setTrying(puzzle.key)}>{actions?.(puzzle)}</PuzzleRow>
        ))}
      </ul>
      {shown.length > limit && <button className="btn" onClick={() => setLimit(limit + PAGE)}>{t('Show more ({n} left)', { n: shown.length - limit })}</button>}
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
    if (!range) { setError(t('Write a range like 300-400.')); return; }
    if (!themes.length || themes.length > MAX_THEMES) { setError(t('Choose one to four sub-categories.')); return; }
    try { await onSave({ ...range, themes }); } catch (problem) { setError(problem.message); }
  };
  return (
    <Dialog wide title={t('Elo and sub-categories')} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label className="field"><span className="field-label">{t('Elo')}</span><input className="input" value={elo} onChange={event => setElo(event.target.value)} /><span className="field-hint">{t('A range like 300-400. Players near it meet this puzzle.')}</span></label>
        <fieldset className="field pack-themes"><legend className="field-label">{t('Sub-categories')} <i>{t('one to four; the first one you tick is the main one')}</i></legend>
          {catalog.categories.filter(category => category.themes.length).map(category => (
            <div key={category.key}><b><span className="lib-dot" style={{ background: PALETTE[category.color][0] }} /> {themeName(category)}</b>
              {category.themes.map(theme => <label key={theme.key}><input type="checkbox" checked={themes.includes(theme.key)} onChange={() => toggle(theme.key)} /> {themeName(theme)}{themes[0] === theme.key ? <i className="muted"> {t('main')}</i> : null}</label>)}
            </div>
          ))}
        </fieldset>
        {error && <p className="field-error">{t(error)}</p>}
        <div className="dialog-actions"><button type="button" className="btn btn-quiet" onClick={onClose}>{t('Cancel')}</button><button className="btn btn-primary">{t('Save')}</button></div>
      </form>
    </Dialog>
  );
}

