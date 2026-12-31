import React, { useEffect, useState } from 'react';
import { Check, Lightbulb, X } from 'lucide-react';
import { gradeQuiz, quizIssues } from '../courses/quiz.js';
import { t } from '../i18n.js';
import Board from '../ui/Board.jsx';
import { playCorrectSound } from '../ui/sound.js';
import Prose from '../ui/Prose.jsx';

/** Multiple-choice question. One correct answer: click to answer. Several: select, then check. */
export default function QuizStep({ step, solvedBefore = false, onSolved, onMistake, onHint, renderLayout }) {
  const multiple = (step.correct || []).length > 1;
  const [picked, setPicked] = useState([]);
  const [wrong, setWrong] = useState([]); // option ids already tried and wrong (single-answer)
  const [result, setResult] = useState(null); // { correct, feedback }
  const [mistakes, setMistakes] = useState(0);
  const [hint, setHint] = useState(false);
  useEffect(() => { setPicked([]); setWrong([]); setResult(null); setMistakes(0); setHint(false); }, [step.id]);

  const issues = quizIssues(step);
  if (issues.length) {
    return renderLayout({ board: null, text: <div className="callout callout-bad"><X size={16} /><div><b>{t('This question is not ready yet.')}</b><p>{issues.join(' ')}</p></div></div> });
  }
  const solved = result?.correct;
  const submit = ids => {
    const graded = gradeQuiz(step, ids);
    setResult(graded);
    if (graded.correct) { playCorrectSound({ delay: 0 }); onSolved?.(step.id, mistakes === 0); }
    else {
      setMistakes(m => m + 1);
      onMistake?.(step.id);
      if (!multiple) setWrong(old => [...new Set([...old, ...ids])]);
    }
  };
  const choose = id => {
    if (solved) return;
    if (multiple) { setPicked(old => (old.includes(id) ? old.filter(x => x !== id) : [...old, id])); setResult(null); return; }
    if (wrong.includes(id)) return;
    setPicked([id]);
    submit([id]);
  };

  const options = step.options.filter(o => o.text.trim());
  const text = (
    <>
      <div className="step-kicker">{t('Quiz')}{multiple ? ` · ${t('choose all that apply')}` : ''}</div>
      {step.title && <h2 className="step-title" dir="auto">{t(step.title)}</h2>}
      <Prose text={step.explanation} />
      <div className="quiz-options" role={multiple ? 'group' : 'radiogroup'} aria-label={t('Answers')}>
        {options.map((option, index) => {
          const isPicked = picked.includes(option.id);
          const isCorrect = solved && step.correct.includes(option.id);
          const isWrong = wrong.includes(option.id) || (result && !result.correct && multiple && isPicked && !step.correct.includes(option.id));
          return (
            <button
              key={option.id}
              role={multiple ? 'checkbox' : 'radio'}
              aria-checked={isPicked}
              className={`quiz-option ${isPicked ? 'is-picked' : ''} ${isCorrect ? 'is-correct' : ''} ${isWrong && !solved ? 'is-wrong' : ''}`}
              disabled={solved || (!multiple && wrong.includes(option.id))}
              onClick={() => choose(option.id)}
            >
              <span className="quiz-letter">{isCorrect ? <Check size={14} strokeWidth={3} /> : isWrong && !solved ? <X size={14} strokeWidth={3} /> : String.fromCharCode(65 + index)}</span>
              <span dir="auto">{option.text}</span>
            </button>
          );
        })}
      </div>
      {multiple && !solved && <button className="btn btn-primary quiz-check" disabled={!picked.length} onClick={() => submit(picked)}>{t('Check answer')}</button>}
      <div aria-live="polite" className="feedback-slot">
        {result && !result.correct && (
          <div className="callout callout-bad"><X size={18} /><div><b>{t('Not quite')}</b>{result.feedback ? <Prose text={t(result.feedback)} /> : null}<p className="callout-extra">{t('Try again.')}</p></div></div>
        )}
        {solved && (
          <div className="callout callout-good callout-solved"><Check size={20} /><div><b>{mistakes === 0 ? t('Correct on the first try') : t('Correct')}</b>{result.feedback ? <Prose text={result.feedback} /> : <p>{t('Continue when you are ready.')}</p>}</div></div>
        )}
        {!result && solvedBefore && <p className="muted small"><Check size={14} /> {t('You answered this before. Answer again or continue.')}</p>}
      </div>
      {step.hint && !solved && (hint
        ? <div className="callout callout-hint"><Lightbulb size={16} /><Prose text={step.hint} /></div>
        : <button className="btn btn-quiet btn-sm hint-btn" onClick={() => { setHint(true); onHint?.(step.id); }}><Lightbulb size={15} /> {t('Show a hint')}</button>)}
    </>
  );
  const board = step.fen ? <Board fen={step.fen} orientation={step.userColor === 'b' ? 'black' : 'white'} label={t('Quiz position')} /> : null;
  return renderLayout({ board, text, solved });
}
