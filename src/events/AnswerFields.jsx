import React from 'react';
import { t } from '../i18n.js';
import { AGE_GROUPS, FORM_FIELD_LABEL } from './validate.js';

/** The organizer's extra sign-up questions (FIDE ID, rating, club…), all optional. */
export default function AnswerFields({ fields = [], answers, onAnswer, fieldError = () => null }) {
  if (!fields.length) return null;
  return (
    <div className="field-row">
      {fields.map(field => (
        <label key={field} className={`field ${field === 'note' ? 'is-wide' : ''}`}>
          <span className="field-label">{t(FORM_FIELD_LABEL[field])} <i>{t('optional')}</i></span>
          {field === 'ageGroup' ? (
            <select className="select" value={answers.ageGroup || ''} onChange={e => onAnswer('ageGroup', e.target.value)}>
              <option value="">—</option>{AGE_GROUPS.map(g => <option key={g} value={g}>{t(g)}</option>)}
            </select>
          ) : field === 'note' ? (
            <textarea className="input" rows={3} value={answers.note || ''} onChange={e => onAnswer('note', e.target.value)} />
          ) : (
            <input className="input" dir={field === 'club' ? 'auto' : 'ltr'} inputMode={field === 'rating' || field === 'fideId' ? 'numeric' : undefined} value={answers[field] || ''} onChange={e => onAnswer(field, e.target.value)} />
          )}
          {fieldError(field)}
        </label>
      ))}
    </div>
  );
}
