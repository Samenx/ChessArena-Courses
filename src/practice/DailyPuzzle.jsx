import React, { useEffect, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { api } from '../app/api.js';
import { t } from '../i18n.js';
import ExerciseStep from '../reader/ExerciseStep.jsx';

/** Puzzle of the day, taken from free course content. Solving it counts as a study day. */
export default function DailyPuzzle({ onOpenBook }) {
  const [data, setData] = useState(null);
  const [solved, setSolved] = useState(false);
  useEffect(() => { api('/api/daily-puzzle').then(setData).catch(() => {}); }, []);
  if (!data?.puzzle) return null;
  const { puzzle } = data;
  const solvedKey = `daily-puzzle-${data.date}`;
  const doneBefore = (() => { try { return localStorage.getItem(solvedKey) === '1'; } catch { return false; } })();
  const onSolved = () => {
    setSolved(true);
    try { localStorage.setItem(solvedKey, '1'); } catch { /* private mode */ }
    api('/api/daily-puzzle/solved', { method: 'POST' }).catch(() => {});
  };
  return (
    <section className="section daily-puzzle">
      <header className="section-head">
        <h2><CalendarDays size={20} /> {t('Puzzle of the day')}</h2>
        <button className="link small" onClick={() => onOpenBook?.(puzzle.bookId)}>{t('From {course}', { course: puzzle.bookTitle })}</button>
      </header>
      <ExerciseStep
        step={puzzle.step}
        solvedBefore={doneBefore && !solved}
        onSolved={onSolved}
        renderLayout={({ board, text }) => <div className="daily-stage"><div className="daily-board">{board}</div><div>{text}</div></div>}
      />
    </section>
  );
}
