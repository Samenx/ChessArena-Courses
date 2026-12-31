import React, { useEffect, useMemo, useState } from 'react';
import { Medal, Trash2 } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { badgeStatus, DEFAULT_BADGE } from '../courses/badge.js';
import { stepsFromLesson } from '../courses/steps.js';
import { BadgeArt } from '../ui/Badge.jsx';
import { useAutosave } from './useAutosave.js';
import { t } from '../i18n.js';

/** The optional completion badge at the end of a book: add it, configure it, or remove it. */
export default function BadgeEditor({ book, brand, onSaved, onSaveState, notify }) {
  const [settings, setSettings] = useState(() => (book.badge ? { ...DEFAULT_BADGE, ...book.badge } : null));
  const [busy, setBusy] = useState(false);
  const lessons = useMemo(() => (book.lessons || []).map(lesson => ({ id: lesson.id, blocks: stepsFromLesson(lesson) })), [book.lessons]);
  const quizCount = lessons.reduce((n, lesson) => n + lesson.blocks.filter(block => block.type === 'quiz').length, 0);
  const finalTitle = badgeStatus(lessons, {}, { requireFinal: true }).finalQuizTitle;
  const markedFinal = lessons.some(lesson => lesson.blocks.some(block => block.type === 'quiz' && block.final));

  const autosave = useAutosave(settings, async value => {
    if (!value) return;
    if (!value.name.trim()) throw new Error(t('Give the badge a name.'));
    await api(`/api/books/${enc(book.id)}`, { method: 'PATCH', body: { badge: value } });
    onSaved(value);
  });
  useEffect(() => { onSaveState?.(autosave.status, autosave.error, autosave.flush); }, [autosave.status, autosave.error]);
  const set = patch => { setSettings(old => ({ ...old, ...patch })); autosave.markDirty(); };

  const add = async () => {
    setBusy(true);
    const value = { ...DEFAULT_BADGE, name: `${book.title}`.length <= 40 ? t('{title} Graduate', { title: book.title }) : DEFAULT_BADGE.name };
    try { await api(`/api/books/${enc(book.id)}`, { method: 'PATCH', body: { badge: value } }); setSettings(value); onSaved(value); notify?.(t('A completion badge was added to the end of this book.')); } catch (e) { notify?.(e.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!window.confirm(t('Remove the completion badge from this book? Badges learners already earned are kept.'))) return;
    setBusy(true);
    try { await api(`/api/books/${enc(book.id)}`, { method: 'PATCH', body: { badge: null } }); setSettings(null); onSaved(null); notify?.(t('The badge was removed from this book.')); } catch (e) { notify?.(e.message); } finally { setBusy(false); }
  };

  if (!settings) {
    return (
      <div className="badge-editor is-empty">
        <Medal size={34} />
        <h2>{t('No completion badge')}</h2>
        <p className="muted">{t('Add a badge to the end of this book. Learners who finish it — and pass its quizzes — receive the badge with their name and the book title, and can save it as an image. Books without a badge simply end with “Course complete”.')}</p>
        <button className="btn btn-primary btn-lg" disabled={busy} onClick={add}><Medal size={17} /> {t('Add a completion badge')}</button>
      </div>
    );
  }

  const sample = { id: '', learnerName: t('Learner’s name'), bookTitle: book.title, badgeName: settings.name, badgeColor: settings.color, quizScore: settings.threshold, issuedAt: new Date().toISOString() };
  return (
    <div className="badge-editor">
      <div className="badge-editor-form">
        <header><span className="eyebrow">{t('End of the book')}</span><h2>{t('Completion badge')}</h2></header>
        <label className="field"><span className="field-label">{t('Badge name')}</span><input className="input input-lg" maxLength={60} value={settings.name} onChange={e => set({ name: e.target.value })} placeholder={t('e.g. Endgame Master')} dir="auto" /></label>
        <label className="field"><span className="field-label">{t('Ribbon colour')}</span><input className="input color-input" type="color" value={settings.color} onChange={e => set({ color: e.target.value })} /></label>
        <h3 className="section-title">{t('Who earns it')}</h3>
        <p className="muted small">{t('Learners must finish every lesson of the book, plus:')}</p>
        {quizCount > 0 ? (
          <>
            <label className="field range-field">
              <span className="field-label">{t('Quizzes answered correctly')} <i>{settings.threshold === 0 ? t('not required') : t('at least {threshold}% of {quizCount}', { threshold: settings.threshold, quizCount })}</i></span>
              <input type="range" min="0" max="100" step="5" value={settings.threshold} onChange={e => set({ threshold: Number(e.target.value) })} />
            </label>
            <label className="check final-quiz-check">
              <input type="checkbox" checked={settings.requireFinal} onChange={e => set({ requireFinal: e.target.checked })} />
              <span><b>{t('Pass the final quiz')}</b><small className="muted">{finalTitle ? markedFinal ? t('Marked as final: “{v}”. Mark another quiz as final in its quiz editor.', { v: finalTitle.slice(0, 80) }) : t('The last quiz of the book: “{v}”. Mark another quiz as final in its quiz editor.', { v: finalTitle.slice(0, 80) }) : markedFinal ? ` ${t('Mark another quiz as final in its quiz editor.')}` : ` ${t('Mark another quiz as final in its quiz editor.')}`}</small></span>
            </label>
          </>
        ) : <p className="callout">{t('This book has no quizzes yet, so finishing every lesson earns the badge. Add quizzes to make it a real test.')}</p>}
        <section className="danger-zone">
          <div><b>{t('Remove the badge')}</b><p className="muted small">{t('The book ends without a badge. Badges already earned stay with the learners.')}</p></div>
          <button className="btn danger-text" disabled={busy} onClick={remove}><Trash2 size={15} /> {t('Remove badge')}</button>
        </section>
      </div>
      <aside className="badge-editor-preview">
        <span className="field-label">{t('What learners receive')}</span>
        <BadgeArt badge={sample} brandName={brand?.name} accent={brand?.primary} />
      </aside>
    </div>
  );
}
