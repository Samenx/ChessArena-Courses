/*
 * A realistic study-time estimate for a book, from what is in it.
 * Used by the importer to warn about HOURS: values that are far from the content.
 * Rates: careful reading ~190 words a minute; each move of a line is played and its note read;
 * an exercise takes about a minute (think, play, read the feedback, one retry on average); a quiz about 25 seconds.
 * The total is multiplied by 1.5 for replaying lines and reviewing, which is how beginners really study.
 */
const words = text => String(text || '').split(/\s+/).filter(Boolean).length;
const READ = 3.2; // words per second

export function estimateMinutes(chapters) {
  let sec = 0;
  for (const chapter of chapters) {
    for (const lesson of chapter.lessons) {
      sec += 10;
      for (const step of lesson.steps) {
        if (step.type === 'text') sec += words(step.explanation) / READ + 5;
        else if (step.type === 'line') {
          sec += 8 + words(step.explanation) / READ;
          for (const move of step.moves || []) sec += 6 + words(move.explanation) / READ;
        } else if (step.type === 'position') sec += 12 + words(step.explanation) / READ;
        else if (step.type === 'exercise') sec += 60 + words(step.explanation) / READ;
        else if (step.type === 'quiz') sec += 25 + (words(step.explanation) + (step.options || []).reduce((n, o) => n + words(o.text), 0)) / READ;
        else sec += 10;
      }
    }
  }
  return (sec * 1.5) / 60;
}

/** Estimated hours, rounded to the nearest half hour (never below 0.5). */
export function estimateHours(chapters) {
  return Math.max(0.5, Math.round((estimateMinutes(chapters) / 60) * 2) / 2);
}
