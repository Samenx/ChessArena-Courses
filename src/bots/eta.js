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
