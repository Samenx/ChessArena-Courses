/** A block the learner solves by moving a piece: what Road to Queen calls a puzzle. Quizzes are not. */
export function isPuzzleBlock(block) {
  if (!block || typeof block !== 'object') return false;
  if (block.type === 'exercise') return (block.exercise?.root?.children || []).some(node => node?.accepted !== false);
  return block.type === 'position' && Boolean(block.expectedMove);
}

/** How many puzzles a lesson holds. A hidden (paid) lesson carries only the number. */
export function lessonPuzzleCount(lesson) {
  if (Number.isInteger(lesson?.puzzleCount)) return lesson.puzzleCount;
  const pages = Array.isArray(lesson?.pages) && lesson.pages.length ? lesson.pages.flatMap(page => (Array.isArray(page?.blocks) ? page.blocks : [])) : null;
  return (pages || (Array.isArray(lesson?.content) ? lesson.content : [])).filter(isPuzzleBlock).length;
}
