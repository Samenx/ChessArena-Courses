/**
 * Runs all background jobs together, one after the other.
 *
 * A hosted database that sleeps (Neon) stays awake for minutes after each query, and that time is what
 * its plan counts. Separate timers woke it up to 12 times an hour on an empty site. So: while people
 * use the site the jobs run hourly, right after a request, when the database is awake anyway; on an
 * empty site they wake it only every `idleEvery`. That is still inside the 4-hour evening window of the
 * daily reminder.
 */
const HOUR = 3_600_000;

export function createUpkeep({ jobs, activeEvery = HOUR, idleEvery = 2 * HOUR, now = () => Date.now() }) {
  let last = now(), running = null;
  const run = () => (running ||= (async () => {
    last = now();
    for (const [name, job] of Object.entries(jobs))
      try { await job(); } catch (error) { console.error(`${name} failed:`, error.message); }
  })().finally(() => { running = null; }));
  return {
    run,
    /** A request just used the database. */
    touch: () => (now() - last >= activeEvery ? run() : null),
    /** Called by a timer; asks nothing of the database until a run is due. */
    tick: () => (now() - last >= idleEvery ? run() : null),
  };
}
