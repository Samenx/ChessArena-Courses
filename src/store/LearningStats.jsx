import React, { useEffect, useState } from 'react';
import { Flame } from 'lucide-react';
import { api } from '../app/api.js';
import { t, tn } from '../i18n.js';
import { streakStats, weekDays } from '../progress/streak.js';

const WEEKDAY_KEYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const EMPTY = { days: [], today: new Date().toISOString().slice(0, 10) };

/** Streak, this week against the weekly goal, and learning totals. `compact` shows the streak and week only. */
export default function LearningStats({ compact = false, notify = () => {} }) {
  const [loaded, setStats] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { api('/api/stats').then(setStats).catch(() => setFailed(true)); }, []);
  if (failed) return null;
  const stats = loaded || EMPTY; // hidden until it loads, but already in its place so the page does not jump

  const streak = streakStats(stats.days, stats.today);
  const week = weekDays(stats.days, stats.today);
  const studied = week.filter(day => day.studied).length;
  const goal = stats.weeklyGoal || 3;
  const setGoal = async value => {
    try { const saved = await api('/api/stats/goal', { method: 'PUT', body: { weeklyGoal: value } }); setStats({ ...stats, ...saved }); } catch (e) { notify(e.message); }
  };

  return (
    <section style={loaded ? undefined : { visibility: 'hidden' }} className={`learning-stats ${compact ? 'is-compact' : ''}`} aria-label={t('Your learning')}>
      <div className="streak">
        <Flame size={compact ? 20 : 26} className={streak.current ? 'is-lit' : ''} aria-hidden="true" />
        <div>
          <b>{streak.current ? tn(streak.current, '{n}-day streak', '{n}-day streak') : t('No streak yet')}</b>
          <small className="muted">
            {streak.current && !streak.studiedToday ? t('Study today to keep it going.') : streak.current ? t('You studied today.') : t('Solve one exercise or step to start a streak.')}
            {!compact && streak.longest > 1 ? ` ${t('Best: {n} days', { n: streak.longest })}` : ''}
          </small>
        </div>
      </div>
      <div className="week">
        <ol className="week-dots" aria-label={t('This week')}>
          {week.map((day, i) => (
            <li key={day.date} className={`${day.studied ? 'is-done' : ''} ${day.date === stats.today ? 'is-today' : ''} ${day.future ? 'is-future' : ''}`} title={day.date}>
              <span aria-hidden="true" />
              <small>{t(WEEKDAY_KEYS[i])}</small>
              <span className="sr-only">{day.studied ? t('studied') : t('not studied')}</span>
            </li>
          ))}
        </ol>
        <small className="muted">
          {studied >= goal ? t('Weekly goal reached. Well done!') : t('{n} of {goal} days this week', { n: studied, goal })}
          {!compact && (
            <> · <label className="goal-pick">{t('Goal')}{' '}
              <select className="select select-sm" value={goal} onChange={event => setGoal(Number(event.target.value))}>
                {[1, 2, 3, 4, 5, 6, 7].map(n => <option key={n} value={n}>{tn(n, '{n} day a week', '{n} days a week')}</option>)}
              </select>
            </label></>
          )}
        </small>
      </div>
      {!compact && (
        <dl className="totals">
          <div><dt>{t('Lessons completed')}</dt><dd>{stats.lessonsCompleted}</dd></div>
          <div><dt>{t('Exercises solved')}</dt><dd>{stats.exercisesSolved}</dd></div>
          <div><dt>{t('Line reviews')}</dt><dd>{stats.linesReviewed}</dd></div>
          <div><dt>{t('Courses finished')}</dt><dd>{stats.coursesCompleted}</dd></div>
        </dl>
      )}
    </section>
  );
}
