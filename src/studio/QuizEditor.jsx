import React, { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { positionProblem, START_FEN, turnOf } from '../lib/chess.js';
import Board from '../ui/Board.jsx';
import PositionSetup from './PositionSetup.jsx';
import { AutoTextarea } from './fields.jsx';
import { t } from '../i18n.js';

const nextId = options => {
  for (let i = 0; i < 26; i++) { const id = String.fromCharCode(97 + i); if (!options.some(o => o.id === id)) return id; }
  return `o${options.length}`;
};

/** Quiz step: a question, answers (one or several correct), feedback, and an optional board. */
export default function QuizEditor({ step, onChange, previousFen }) {
  const [editBoard, setEditBoard] = useState(false);
  const options = step.options || [];
  const correct = step.correct || [];
  const set = patch => onChange({ ...step, ...patch });
  const setOption = (id, patch) => set({ options: options.map(o => (o.id === id ? { ...o, ...patch } : o)) });
  const toggleCorrect = id => set({ correct: correct.includes(id) ? correct.filter(x => x !== id) : [...correct, id] });

  return (
    <div className="editor-stage">
      <div className="editor-left">
        {step.fen ? (
          <div className="board-editor">
            {editBoard
              ? <PositionSetup fen={step.fen} onChange={fen => set({ fen, userColor: turnOf(fen) })} orientation={step.userColor === 'b' ? 'black' : 'white'} />
              : <Board fen={step.fen} orientation={step.userColor === 'b' ? 'black' : 'white'} label={t('Quiz position')} />}
            <div className="inline-form">
              <button className="btn btn-sm" onClick={() => setEditBoard(v => !v)} disabled={editBoard && Boolean(positionProblem(step.fen))}>{editBoard ? t('Done') : t('Edit position')}</button>
              <button className="btn btn-quiet btn-sm danger-text" onClick={() => { const { fen, userColor, ...rest } = step; onChange(rest); setEditBoard(false); }}>{t('Remove board')}</button>
            </div>
          </div>
        ) : (
          <div className="board-placeholder">
            <span className="board-placeholder-glyph" aria-hidden="true">?</span>
            <p>{t('A quiz can show a position next to the question.')}</p>
            <button className="btn" onClick={() => { const fen = previousFen || START_FEN; set({ fen, userColor: turnOf(fen) }); }}>{previousFen ? t('Show the position from the previous step') : t('Add a board')}</button>
          </div>
        )}
      </div>
      <div className="editor-right">
        <label className="field"><span className="field-label">{t('Heading')} <i>{t('optional')}</i></span><input className="input input-lg" value={step.title || ''} onChange={e => set({ title: e.target.value })} maxLength={180} /></label>
        <label className="field"><span className="field-label">{t('Question')}</span><AutoTextarea value={step.explanation || ''} onChange={value => set({ explanation: value })} rows={2} serif placeholder={t('e.g. Which piece should White develop next?')} /></label>
        <div className="script">
          <h4>{t('Answers')} <span className="muted">{t('— tick every correct one')}</span></h4>
          {options.map((option, index) => {
            const isCorrect = correct.includes(option.id);
            return (
              <div key={option.id} className={`answer ${isCorrect ? 'is-correct' : 'is-wrong'}`}>
                <div className="answer-head">
                  <button className="answer-verdict" onClick={() => toggleCorrect(option.id)} title={isCorrect ? t('Correct — click to mark wrong') : t('Wrong — click to mark correct')}>{isCorrect ? <Check size={14} strokeWidth={3} /> : String.fromCharCode(65 + index)}</button>
                  <input className="input" value={option.text} onChange={e => setOption(option.id, { text: e.target.value })} placeholder={t('Answer {n}', { n: String.fromCharCode(65 + index) })} maxLength={500} />
                  <button className="icon-btn icon-btn-sm" disabled={options.length <= 2} onClick={() => set({ options: options.filter(o => o.id !== option.id), correct: correct.filter(id => id !== option.id) })} aria-label={t('Delete answer')}><Trash2 size={14} /></button>
                </div>
                {!isCorrect && <AutoTextarea value={option.feedback || ''} onChange={value => setOption(option.id, { feedback: value })} rows={1} placeholder={t('Optional message when the student picks this answer')} />}
              </div>
            );
          })}
          {options.length < 10 && <button className="btn btn-sm" onClick={() => set({ options: [...options, { id: nextId(options), text: '', feedback: '' }] })}><Plus size={14} /> {t('Add an answer')}</button>}
          {correct.length > 1 && <p className="field-hint">{t('Several correct answers: students choose all that apply, then check.')}</p>}
        </div>
        <label className="field"><span className="field-label">{t('After the correct answer')}</span><AutoTextarea value={step.successMessage || ''} onChange={value => set({ successMessage: value })} rows={2} placeholder={t('Explain why it is right.')} /></label>
        <label className="field"><span className="field-label">{t('For other wrong answers')}</span><AutoTextarea value={step.wrongFeedback || ''} onChange={value => set({ wrongFeedback: value })} rows={1} placeholder={t('e.g. Not quite — think about the centre.')} /></label>
        <label className="field"><span className="field-label">{t('Hint')} <i>{t('optional')}</i></span><AutoTextarea value={step.hint || ''} onChange={value => set({ hint: value })} rows={1} /></label>
        <label className="check final-quiz-check">
          <input type="checkbox" checked={step.final === true} onChange={e => { const { final, ...rest } = step; onChange(e.target.checked ? { ...rest, final: true } : rest); }} />
          <span><b>{t('This is the final quiz of the book')}</b><small className="muted">{t('When the book has a completion badge, learners can be required to pass this quiz to earn it. If no quiz is marked, the last quiz of the book counts as the final quiz.')}</small></span>
        </label>
      </div>
    </div>
  );
}
