/*
 * Multiple-choice quiz step.
 * { id, type: 'quiz', title, explanation (the question), fen?, userColor?,
 *   options: [{ id, text, feedback }], correct: [optionId…], successMessage, wrongFeedback, hint }
 * More than one correct id makes it a "choose all that apply" question.
 */
const MAX_OPTIONS = 10;

export function createEmptyQuiz(id) {
  return {
    id, type: 'quiz', title: '', explanation: '',
    options: [{ id: 'a', text: '', feedback: '' }, { id: 'b', text: '', feedback: '' }],
    correct: [], successMessage: '', wrongFeedback: '', hint: '',
  };
}

/** Problems that stop a quiz from working (for authors). Empty list = ready. */
export function quizIssues(quiz) {
  const issues = [];
  const options = Array.isArray(quiz?.options) ? quiz.options : [];
  if (!String(quiz?.explanation || '').trim()) issues.push('Write the question.');
  const filled = options.filter(option => String(option.text || '').trim());
  if (filled.length < 2) issues.push('Add at least two answers.');
  const correct = Array.isArray(quiz?.correct) ? quiz.correct : [];
  if (!correct.some(id => filled.some(option => option.id === id))) issues.push('Mark the correct answer.');
  return issues;
}

/** Structural limits checked by the server (completeness is reported to authors, not enforced). */
export function validateQuizShape(quiz) {
  if (!Array.isArray(quiz.options) || quiz.options.length > MAX_OPTIONS) throw new Error(`A quiz can have at most ${MAX_OPTIONS} answers.`);
  const ids = new Set();
  for (const option of quiz.options) {
    if (!option || typeof option.id !== 'string' || !option.id || option.id.length > 40 || ids.has(option.id)) throw new Error('Every quiz answer needs a unique id.');
    ids.add(option.id);
    if (typeof option.text !== 'string' || option.text.length > 500) throw new Error('Quiz answers must be text up to 500 characters.');
    if (option.feedback !== undefined && (typeof option.feedback !== 'string' || option.feedback.length > 2000)) throw new Error('Quiz answer feedback must be text up to 2000 characters.');
  }
  if (!Array.isArray(quiz.correct) || quiz.correct.some(id => !ids.has(id))) throw new Error('Quiz correct answers must refer to existing answers.');
  for (const key of ['successMessage', 'wrongFeedback', 'hint']) {
    if (quiz[key] !== undefined && (typeof quiz[key] !== 'string' || quiz[key].length > 5000)) throw new Error(`Quiz ${key} is too long.`);
  }
  return quiz;
}

/** Grade a selection. Returns { correct, feedback }. */
export function gradeQuiz(quiz, selectedIds) {
  const want = new Set(quiz.correct || []);
  const got = new Set(selectedIds || []);
  const correct = want.size > 0 && want.size === got.size && [...want].every(id => got.has(id));
  if (correct) return { correct: true, feedback: quiz.successMessage || '' };
  const wrongPick = (quiz.options || []).find(option => got.has(option.id) && !want.has(option.id) && option.feedback);
  return { correct: false, feedback: wrongPick?.feedback || quiz.wrongFeedback || '' };
}
