/**
 * Minutes left for a bot build, from progress samples [{ at: ms, progress: 0-100 }] observed while polling.
 * Uses the rate over the samples seen so far; null until there is enough movement to say anything useful.
 */
export function minutesLeft(samples = []) {
  if (samples.length < 2) return null;
  const first = samples[0];
  const last = samples.at(-1);
  const gained = last.progress - first.progress;
  const elapsed = last.at - first.at;
  if (gained < 2 || elapsed < 20_000 || last.progress >= 100) return null;
  const minutes = ((100 - last.progress) / gained) * elapsed / 60_000;
  return Math.max(1, Math.round(minutes));
}

/**
 * Minutes a build should take on this device before it starts: positions the kind of bot analyses ×
 * engine seconds per position (measured on a laptop core; phones' cores are about 2.5× slower) ÷ engines.
 * Fast and In-depth use the quick-then-deep search; Master analyses its newest 200 games fully and gives
 * older games a quick tactical check.
 */
const WORK = { fast: 1300 * 0.07, deep: 2100 * 0.22, master: 8300 * 0.32 + 12500 * 0.011 }; // engine seconds on a laptop core
export function estimateMinutes(tier, { engines = 2, mobile = false } = {}) {
  return Math.max(1, Math.round(((WORK[tier] || WORK.deep) * (mobile ? 2.5 : 1)) / Math.max(1, engines) / 60));
}

/** "about 3 min" / "about 2 h" */
export function durationLabel(minutes, t) {
  if (minutes < 90) return t('about {n} min', { n: minutes });
  return t('about {n} h', { n: Math.round(minutes / 60) });
}
