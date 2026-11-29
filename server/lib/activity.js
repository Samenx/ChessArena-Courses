/** The learner's IANA time zone from the X-Time-Zone header, so "today" means their today. */
export function timeZoneOf(req) {
  const zone = String(req.headers['x-time-zone'] || '');
  if (!zone || zone.length > 64) return 'UTC';
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return zone;
  } catch {
    return 'UTC';
  }
}

/** Marks today as a study day for the learner. Never fails the request it is part of. */
export async function recordActivity(database, userId, req) {
  try {
    await database.query(
      `INSERT INTO learning_days(user_id,day) VALUES($1,(NOW() AT TIME ZONE $2)::date)
       ON CONFLICT(user_id,day) DO UPDATE SET actions=learning_days.actions+1`,
      [userId, timeZoneOf(req)],
    );
  } catch (error) {
    console.error('Could not record study activity:', error.message);
  }
}
