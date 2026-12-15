import React, { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Check, Medal, PlayCircle, Target } from 'lucide-react';
import { categoriesOf, formatHours } from '../courses/metadata.js';
import { firstPreviewLesson, recommendBooks } from '../courses/recommend.js';
import { t, tn } from '../i18n.js';
import { BookCover, EmptyState, Price } from '../ui/common.jsx';
import ExerciseStep from '../reader/ExerciseStep.jsx';
import { LEVEL_PUZZLES, levelFromScore } from '../courses/levelCheck.js';

/** Five quick puzzles; the number solved on the first try (without hints) suggests a level. */
function LevelCheck({ onDone, onCancel }) {
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState({}); // id -> true (clean) | false
  const [hinted, setHinted] = useState({});
  const step = LEVEL_PUZZLES[index];
  // Stable per puzzle: a new object would make the board start the puzzle over.
  const shownStep = useMemo(() => (step ? { ...step, title: t(step.title), exercise: { ...step.exercise, hint: t(step.exercise.hint), incorrectFeedback: t(step.exercise.incorrectFeedback) } } : null), [step]);
  const finished = index >= LEVEL_PUZZLES.length;
  const score = Object.values(results).filter(Boolean).length;
  if (finished) {
    const level = levelFromScore(score);
    return (
      <section className="onboard-card">
        <h1>{t('Suggested level: {level}', { level: t(level) })}</h1>
        <p className="muted">{t('You solved {n} of {total} puzzles on the first try.', { n: score, total: LEVEL_PUZZLES.length })}</p>
        <div className="onboard-actions"><button className="btn btn-primary btn-lg" onClick={() => onDone(level)}>{t('Use this level')} <ArrowRight size={17} className="flip-rtl" /></button><button className="btn btn-quiet" onClick={onCancel}>{t('Choose myself')}</button></div>
      </section>
    );
  }
  const solved = step.id in results;
  return (
    <section className="onboard-card level-check">
      <p className="muted small">{t('Puzzle {n} of {total}', { n: index + 1, total: LEVEL_PUZZLES.length })}</p>
      <ExerciseStep
        key={step.id}
        step={shownStep}
        onSolved={(id, clean) => setResults(old => ({ ...old, [id]: clean && !hinted[id] }))}
        onHint={id => setHinted(old => ({ ...old, [id]: true }))}
        renderLayout={({ board, text }) => <div className="level-check-stage"><div className="level-check-board">{board}</div><div>{text}</div></div>}
      />
      <div className="onboard-actions">
        <button className={`btn ${solved ? 'btn-primary' : ''}`} onClick={() => { if (!solved) setResults(old => ({ ...old, [step.id]: false })); setIndex(index + 1); }}>
          {solved ? t('Next puzzle') : t('Skip this one')} <ArrowRight size={16} className="flip-rtl" />
        </button>
        <button className="btn btn-quiet" onClick={onCancel}>{t('Stop the check')}</button>
      </div>
    </section>
  );
}

const LEVELS = [
  ['Beginner', 'I know how the pieces move', 'You are learning the rules, basic tactics and simple checkmates.'],
  ['Intermediate', 'I play regularly', 'You know opening principles and want to plan and calculate better.'],
  ['Advanced', 'I play tournaments', 'You want deep opening work, complex middlegames and technical endgames.'],
];

/** A clear first session: what the site offers → level and interests → matching courses with a free sample. */
export default function GetStarted({ books, prefs, setPrefs, user, go, openBook, tryLesson, track }) {
  const [stage, setStage] = useState(prefs?.level ? 2 : 0);
  const [checking, setChecking] = useState(false);
  const [level, setLevel] = useState(prefs?.level || '');
  const [interests, setInterests] = useState(prefs?.interests || []);
  const categories = useMemo(() => [...new Set(['Openings', 'Middlegame', 'Tactics', 'Strategy', 'Endgames', ...books.filter(b => b.status === 'published').flatMap(categoriesOf)])], [books]);
  const picks = useMemo(() => recommendBooks(books, { level, interests }, 3), [books, level, interests]);
  const toggle = name => setInterests(list => (list.includes(name) ? list.filter(x => x !== name) : [...list, name]));
  const confirm = () => { setPrefs({ level, interests }); track?.('onboarding_pick'); setStage(2); };

  return (
    <div className="page page-narrow get-started">
      <ol className="onboard-steps" aria-label={t('Getting started')}>
        {[t('What you get'), t('Your level'), t('Your first course')].map((label, i) => (
          <li key={label} className={i === stage ? 'is-on' : i < stage ? 'is-done' : ''}><span>{i < stage ? <Check size={13} strokeWidth={3} /> : i + 1}</span>{label}</li>
        ))}
      </ol>

      {stage === 0 && (
        <section className="onboard-card">
          <h1>{t('Welcome. Here is how it works.')}</h1>
          <div className="onboard-offer">
            <div><BookOpen size={22} /><b>{t('Interactive books')}</b><p>{t('Each lesson explains an idea next to a live board, one step at a time.')}</p></div>
            <div><Target size={22} /><b>{t('You make the moves')}</b><p>{t('Exercises and quizzes answer every move — right or wrong — like a coach would.')}</p></div>
            <div><PlayCircle size={22} /><b>{t('Try before you commit')}</b><p>{t('Many courses have free sample lessons you can open without paying.')}</p></div>
            <div><Medal size={22} /><b>{t('Progress that counts')}</b><p>{t('Track topics completed and earn a badge with your name when you finish a course.')}</p></div>
          </div>
          <div className="onboard-actions"><button className="btn btn-primary btn-lg" onClick={() => setStage(1)}>{t('Find my course')} <ArrowRight size={17} className="flip-rtl" /></button><button className="btn btn-quiet" onClick={() => go('store')}>{t('Just browse')}</button></div>
        </section>
      )}

      {stage === 1 && checking && <LevelCheck onDone={value => { setLevel(value); setChecking(false); track?.('level_check_done', { level: value }); }} onCancel={() => setChecking(false)} />}

      {stage === 1 && !checking && (
        <section className="onboard-card">
          <h1>{t('Where are you in chess?')}</h1>
          <p className="muted">{t('Not sure?')} <button className="link" onClick={() => setChecking(true)}>{t('Take a 2-minute level check (5 puzzles)')}</button></p>
          <div className="level-picks" role="radiogroup">
            {LEVELS.map(([value, title, text]) => (
              <button key={value} role="radio" aria-checked={level === value} className={`level-pick ${level === value ? 'is-on' : ''}`} onClick={() => setLevel(value)}>
                <b>{t(title)}</b><small>{t(text)}</small><span className="badge">{t(value)}</span>
              </button>
            ))}
          </div>
          <h2>{t('What do you want to get better at?')} <small className="muted">{t('choose any')}</small></h2>
          <div className="chips">{categories.map(name => <button key={name} className={`chip ${interests.includes(name) ? 'is-on' : ''}`} aria-pressed={interests.includes(name)} onClick={() => toggle(name)}>{t(name)}</button>)}</div>
          <div className="onboard-actions"><button className="btn btn-primary btn-lg" disabled={!level} onClick={confirm}>{t('Show my courses')} <ArrowRight size={17} className="flip-rtl" /></button><button className="btn btn-quiet" onClick={() => setStage(0)}>{t('Back')}</button></div>
        </section>
      )}

      {stage === 2 && (
        <section className="onboard-card">
          <h1>{t('Courses that fit you')}</h1>
          <p className="muted">{level ? `${t(level)}${interests.length ? ` · ${interests.map(name => t(name)).join('، ')}` : ''}` : ''} <button className="link" onClick={() => setStage(1)}>{t('Change')}</button></p>
          {picks.length ? (
            <ul className="onboard-picks">
              {picks.map((book, i) => {
                const sample = firstPreviewLesson(book);
                return (
                  <li key={book.id} className={i === 0 ? 'is-top' : ''}>
                    <button className="cover-btn" onClick={() => openBook(book)}><BookCover book={book} size="sm" /></button>
                    <div>
                      {i === 0 && <span className="eyebrow">{t('Best match')}</span>}
                      <b><bdi>{book.title}</bdi></b>
                      <small className="muted">{t(book.level)} · {tn(book.lessons.length, '{n} lesson', '{n} lessons')}{formatHours(book.expectedHours) ? ` · ${formatHours(book.expectedHours)}` : ''}</small>
                      <Price book={book} />
                    </div>
                    <div className="onboard-pick-actions">
                      {sample ? <button className="btn btn-primary" onClick={() => tryLesson(book, sample.index)}><PlayCircle size={16} /> {t('Try a free lesson')}</button> : null}
                      <button className={`btn ${sample ? '' : 'btn-primary'}`} onClick={() => openBook(book)}>{t('See the course')}</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : <EmptyState title={t('No courses yet')}>{t('New courses will appear here soon.')}</EmptyState>}
          <div className="onboard-next">
            <b>{t('Next step')}:</b> {picks.some(firstPreviewLesson) ? t('open the free lesson. When you finish it, you can add the course to your library in one click.') : t('open a course page, check its contents, then add it to your library.')}
            {!user && <> {t('Create a free account so your progress is saved.')} <button className="link" onClick={() => go('signup')}>{t('Create an account')}</button></>}
          </div>
        </section>
      )}
    </div>
  );
}
