/*
 * One puzzle, two languages: an author writes "English || العربية" in any text of the template, and the
 * reader sees their side. Text with one language is shown as it is.
 */
export function pickLanguage(text, language) {
  const value = String(text ?? '');
  const at = value.indexOf('||');
  if (at < 0) return value;
  const first = value.slice(0, at).trim(), second = value.slice(at + 2).trim();
  const arabicFirst = /[؀-ۿ]/.test(first) && !/[؀-ۿ]/.test(second);
  const [en, ar] = arabicFirst ? [second, first] : [first, second];
  return (language === 'ar' ? ar || en : en || ar);
}
export const hasBoth = text => String(text ?? '').includes('||');

/** A puzzle's step with every text in the reader's language. */
export function localizeStep(step, language) {
  const pick = text => pickLanguage(text, language);
  const walk = nodes => (nodes || []).map(node => ({ ...node, explanation: pick(node.explanation), feedback: pick(node.feedback), children: walk(node.children) }));
  const { exercise } = step;
  return {
    ...step, title: pick(step.title), explanation: pick(step.explanation), solution: pick(step.solution), note: pick(step.note),
    exercise: { ...exercise, hint: pick(exercise.hint), incorrectFeedback: pick(exercise.incorrectFeedback), root: { ...exercise.root, children: walk(exercise.root.children) } },
  };
}
