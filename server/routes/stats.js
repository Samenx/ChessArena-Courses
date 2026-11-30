import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { timeZoneOf } from '../lib/activity.js';

/** Learning streaks, weekly goal and totals for the signed-in learner. */
export async function handleStatsRoute(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/stats') {
    const user = await requireUser(req, res);
    if (!user) return;
    const zone = timeZoneOf(req);
    const [{ rows: days }, { rows: [totals] }, { rows: [today] }] = await Promise.all([
      pool.query(`SELECT to_char(day,'YYYY-MM-DD') AS day FROM learning_days WHERE user_id=$1 AND day > CURRENT_DATE - 400 ORDER BY day`, [user.id]),
      pool.query(
        `SELECT
          (SELECT COUNT(*) FROM lesson_progress WHERE user_id=$1 AND completed_at IS NOT NULL)::int AS "lessonsCompleted",
          (SELECT COALESCE(SUM(jsonb_array_length(CASE WHEN jsonb_typeof(completed_exercises)='array' THEN completed_exercises ELSE '[]'::jsonb END)),0) FROM lesson_progress WHERE user_id=$1)::int AS "exercisesSolved",
          (SELECT COALESCE(SUM(review_count),0) FROM study_lines WHERE user_id=$1)::int AS "linesReviewed",
          (SELECT COUNT(*) FROM course_progress WHERE user_id=$1 AND progress>=100)::int AS "coursesCompleted",
          (SELECT weekly_goal FROM users WHERE id=$1)::int AS "weeklyGoal"`,
        [user.id],
      ),
      pool.query(`SELECT to_char((NOW() AT TIME ZONE $1)::date,'YYYY-MM-DD') AS day`, [zone]),
    ]);
    return send(res, 200, { ...totals, today: today.day, days: days.map(row => row.day) });
  }
  if (req.method === 'PUT' && url.pathname === '/api/stats/goal') {
    const user = await requireUser(req, res);
    if (!user) return;
    const goal = Number((await body(req)).weeklyGoal);
    if (!Number.isInteger(goal) || goal < 1 || goal > 7) return send(res, 400, { error: 'Choose between 1 and 7 days a week.' });
    await pool.query('UPDATE users SET weekly_goal=$2 WHERE id=$1', [user.id, goal]);
    return send(res, 200, { weeklyGoal: goal });
  }
  return NOT_HANDLED;
}
