/**
 * The daily reminder: one notification each evening (18:00–22:00 on the learner's own clock) to
 * people who turned it on, and only on days they have not studied yet.
 * What it says, in order:
 *   - a streak of 2+ days that ends tonight → keep the streak (opens the puzzle of the day)
 *   - otherwise, on alternate days, the course they were last reading, or the puzzle of the day
 *   - nothing to suggest → a general nudge
 * On Sundays the weekly summary takes its place (sent even after studying that day).
 */
import { translate } from '../../src/i18n.arabic.js';
import { streakStats, weekDays } from '../../src/progress/streak.js';
import { dayIndex, puzzleOfTheDay } from '../../src/courses/dailyPuzzle.js';
import { pushToUsers } from './push.js';

export const SEND_FROM_HOUR = 18;
export const SEND_UNTIL_HOUR = 22;

/** The local date ('YYYY-MM-DD') and hour (0–23) in a time zone. */
export function localTime(zone, now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(now).map(p => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) % 24 };
}

/** Whether it is time to send for someone whose last reminder went out on `sent` (a date or null). */
export const dueNow = ({ date, hour }, sent) => hour >= SEND_FROM_HOUR && hour < SEND_UNTIL_HOUR && (!sent || String(sent) < date);

/**
 * The message for one learner, or null when they already studied today.
 * `course`: { id, title, lessonIndex } last read and not finished; `puzzle`: today's puzzle or null.
 */
export function dailyMessage({ date, days = [], course = null, puzzle = null }, language = 'en') {
  const tr = (text, params) => translate(text, language, params);
  const streak = streakStats(days, date);
  if (streak.studiedToday) return null;
  const base = { tag: 'daily-reminder' };
  if (streak.current >= 2) return { ...base, title: tr('Keep your {n}-day streak', { n: streak.current }), body: tr('One puzzle today keeps it going.'), url: '/review' };
  const coursePick = course && (!puzzle || dayIndex(date, 2) === 0);
  if (coursePick) return { ...base, title: tr('Continue {course}', { course: course.title }), body: tr('Your next lesson is waiting. Ten minutes is enough.'), url: `/learn/${encodeURIComponent(course.id)}/${(Number(course.lessonIndex) || 0) + 1}` };
  if (puzzle) return { ...base, title: tr('Today’s puzzle is ready'), body: tr('Find the best move. It takes a minute.'), url: '/review' };
  return { ...base, title: tr('Time for some chess'), body: tr('Play a game against a bot or open a lesson.'), url: '/' };
}

export const isSunday = date => new Date(`${date}T00:00:00Z`).getUTCDay() === 0;

/** Sunday evening: the week so far against the weekly goal. `lessons`: lessons finished in the last 7 days. */
export function weeklyMessage({ date, days = [], goal = 3, lessons = 0 }, language = 'en') {
  const tr = (text, params) => translate(text, language, params);
  const studied = weekDays(days, date).filter(day => day.studied).length;
  const base = { tag: 'weekly-summary', url: '/account' };
  if (!studied) return { ...base, title: tr('A new week starts tomorrow'), body: tr('Ten minutes a day is enough. Your goal is {goal} days a week.', { goal }), url: '/review' };
  const title = studied >= goal ? tr('Weekly goal reached: {n} of {goal} days', { n: studied, goal }) : tr('This week: {n} of {goal} days', { n: studied, goal });
  const body = lessons ? tr('You finished {lessons} lessons. See your progress.', { lessons }) : tr('See your progress and plan next week.');
  return { ...base, title, body };
}

/**
 * Every hour or two (server/lib/upkeep.js): sends the reminder to everyone whose evening it is and who has not had today's yet.
 * `books()` gives the public catalogue (for the puzzle of the day). Returns how many were sent.
 */
export async function sendDailyReminders(db, { books, now = new Date() } = {}) {
  const { rows } = await db.query(`
    SELECT DISTINCT ON (s.user_id) s.user_id, s.time_zone, u.daily_reminder_sent::text AS sent
    FROM push_subscriptions s JOIN users u ON u.id = s.user_id
    WHERE u.daily_reminder
    ORDER BY s.user_id, s.updated_at DESC`);
  let catalogue = null;
  let count = 0;
  for (const row of rows) {
    const local = localTime(row.time_zone, now);
    if (!dueNow(local, row.sent)) continue;
    // claim today first, so two servers (or a slow run) never send twice
    const { rowCount } = await db.query(
      'UPDATE users SET daily_reminder_sent=$2::date WHERE id=$1 AND (daily_reminder_sent IS NULL OR daily_reminder_sent < $2::date)',
      [row.user_id, local.date],
    );
    if (!rowCount) continue;
    const { rows: days } = await db.query("SELECT day::text AS day FROM learning_days WHERE user_id=$1 AND day > $2::date - 90", [row.user_id, local.date]);
    const { rows: [course] } = await db.query(
      `SELECT b.id, b.title, c.lesson_index AS "lessonIndex" FROM course_progress c JOIN books b ON b.id = c.book_id
       WHERE c.user_id=$1 AND c.progress < 100 AND b.status='published' ORDER BY c.updated_at DESC LIMIT 1`,
      [row.user_id],
    );
    catalogue ||= books ? await books().catch(() => []) : [];
    const puzzle = puzzleOfTheDay(catalogue, local.date);
    const input = { date: local.date, days: days.map(d => d.day), course: course || null, puzzle };
    let message = lang => dailyMessage(input, lang);
    if (isSunday(local.date)) {
      const { rows: [week] } = await db.query(
        "SELECT weekly_goal AS goal,(SELECT COUNT(*)::int FROM lesson_progress WHERE user_id=$1 AND completed_at > NOW() - INTERVAL '7 days') AS lessons FROM users WHERE id=$1",
        [row.user_id],
      );
      const weekly = { ...input, goal: week?.goal || 3, lessons: week?.lessons || 0 };
      message = lang => weeklyMessage(weekly, lang);
    }
    if (!message('en')) continue;
    count += (await pushToUsers(db, [row.user_id], message, { ttl: 4 * 3600 })) ? 1 : 0;
  }
  return count;
}
