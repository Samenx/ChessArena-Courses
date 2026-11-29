/**
 * Spaced repetition for saved lines. A clean recall pushes the next review further out
 * (1, 3, 7, 14, 30, 60 days); any mistake brings the line back tomorrow and restarts the streak.
 */
export const INTERVAL_DAYS = [1, 3, 7, 14, 30, 60];

/** Returns { streak, days } for the review just finished. */
export function nextReview(streak = 0, mistakes = 0) {
  const clean = !(Number(mistakes) > 0);
  const nextStreak = clean ? Math.max(0, Number(streak) || 0) + 1 : 0;
  const days = clean ? INTERVAL_DAYS[Math.min(nextStreak, INTERVAL_DAYS.length) - 1] : 1;
  return { streak: nextStreak, days };
}

/** A line is due when it has never been reviewed or its review date has passed. */
export function isDue(line, now = new Date()) {
  if (!line?.nextReviewAt) return true;
  return new Date(line.nextReviewAt) <= now;
}

/** All due lines across folders, oldest due first (never-reviewed lines first of all). */
export function dueLines(folders = [], now = new Date()) {
  return folders
    .flatMap(folder => (folder.lines || []).map(line => ({ ...line, folderName: folder.name })))
    .filter(line => isDue(line, now))
    .sort((a, b) => (a.nextReviewAt ? new Date(a.nextReviewAt) : 0) - (b.nextReviewAt ? new Date(b.nextReviewAt) : 0));
}
