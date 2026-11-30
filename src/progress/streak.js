/**
 * Learning streaks from the list of local dates ('YYYY-MM-DD') on which a learner studied.
 * A streak survives until the end of today: studying yesterday but not yet today keeps it alive.
 */
const DAY = 86_400_000;
const toTime = date => Date.parse(`${date}T00:00:00Z`);
const toDate = time => new Date(time).toISOString().slice(0, 10);

export function streakStats(dates = [], today = toDate(Date.now())) {
  const days = [...new Set(dates)].filter(Boolean).sort();
  const set = new Set(days);
  let longest = 0;
  let run = 0;
  let previous = null;
  for (const date of days) {
    run = previous !== null && toTime(date) - toTime(previous) === DAY ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = date;
  }
  let cursor = set.has(today) ? toTime(today) : toTime(today) - DAY;
  let current = 0;
  while (set.has(toDate(cursor))) { current += 1; cursor -= DAY; }
  return { current, longest, studiedToday: set.has(today) };
}

/** The seven dates of the week containing `today` (Monday first), each with whether it was studied. */
export function weekDays(dates = [], today = toDate(Date.now())) {
  const set = new Set(dates);
  const time = toTime(today);
  const weekday = (new Date(time).getUTCDay() + 6) % 7; // Monday = 0
  return Array.from({ length: 7 }, (_, i) => {
    const date = toDate(time + (i - weekday) * DAY);
    return { date, studied: set.has(date), future: date > today };
  });
}
