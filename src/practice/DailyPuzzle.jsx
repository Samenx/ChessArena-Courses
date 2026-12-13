import React, { useEffect, useState } from 'react';
import { CalendarDays, Check, Flame } from 'lucide-react';
import { api } from '../app/api.js';
import { t } from '../i18n.js';
import { goodMoment } from '../app/moments.js';
import ExerciseStep from '../reader/ExerciseStep.jsx';

const solvedKey = date => `daily-puzzle-${date}`;
const wasSolved = date => { try { return localStorage.getItem(solvedKey(date)) === '1'; } catch { return false; } };
const dayLabel = date => {
  try { return new Intl.DateTimeFormat(document.documentElement.lang === 'ar' ? 'ar' : 'en', { weekday: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`)); } catch { return date; }
};

/**
 * Puzzle of the day, taken from free course content, with the week's earlier puzzles to catch up on.
 * Solving one counts as a study day, so it keeps the learning streak going.
 */
export default function DailyPuzzle({ onOpenBook }) {
  const [data, setData] = useState(null);
  const [date, setDate] = useState(null); // the puzzle on the board: today, or an earlier day
  const [solved, setSolved] = useState({});
  useEffect(() => { api('/api/daily-puzzle').then(setData).catch(() => {}); }, []);
  if (!data?.puzzle) return null;
  const all = [data.puzzle, ...(data.recent || [])];
  const puzzle = all.find(item => item.date === date) || data.puzzle;
  const isToday = puzzle.date === data.date;
  const streak = data.streak;
  const onSolved = () => {
    const first = !solved[puzzle.date] && !wasSolved(puzzle.date);
    setSolved(old => ({ ...old, [puzzle.date]: true }));
    try { localStorage.setItem(solvedKey(puzzle.date), '1'); } catch { /* private mode */ }
    if (!first) return;
    goodMoment('puzzle');
    api('/api/daily-puzzle/solved', { method: 'POST' }).catch(() => {});
    // today now counts: the streak grows by one if it had not yet
    if (streak && !streak.studiedToday) setData(old => ({ ...old, streak: { ...old.streak, current: old.streak.current + 1, studiedToday: true } }));
  };
  return (
    <section className="section daily-puzzle">
      <header className="section-head">
        <h2><CalendarDays size={20} /> {isToday ? t('Puzzle of the day') : t('Puzzle from {day}', { day: dayLabel(puzzle.date) })}</h2>
        {streak?.current > 0 && (
          <span className={`daily-streak ${streak.studiedToday ? 'is-done' : ''}`} title={streak.studiedToday ? t('You studied today.') : t('Solve a puzzle today to keep your streak.')}>
            <Flame size={15} aria-hidden="true" /> {t('{n}-day streak', { n: streak.current })}
          </span>
        )}
      </header>
      <ExerciseStep
        key={puzzle.step.id}
        step={puzzle.step}
        solvedBefore={wasSolved(puzzle.date) && !solved[puzzle.date]}
        onSolved={onSolved}
        renderLayout={({ board, text }) => (
          <div className="daily-stage">
            <div className="daily-board">{board}</div>
            <div>
              {text}
              <button className="link small daily-source" onClick={() => onOpenBook?.(puzzle.bookId)}>{t('From {course}', { course: puzzle.bookTitle })}</button>
            </div>
          </div>
        )}
      />
      {all.length > 1 && (
        <nav className="daily-archive" aria-label={t('Earlier puzzles')}>
          <span className="muted small">{t('Earlier puzzles')}</span>
          {all.map(item => {
            const done = solved[item.date] || wasSolved(item.date);
            return (
              <button key={item.date} type="button" className={`chip ${item.date === puzzle.date ? 'is-on' : ''}`} aria-pressed={item.date === puzzle.date} onClick={() => setDate(item.date)}>
                {done && <Check size={12} aria-hidden="true" />} {item.date === data.date ? t('Today') : dayLabel(item.date)}
              </button>
            );
          })}
        </nav>
      )}
    </section>
  );
}
