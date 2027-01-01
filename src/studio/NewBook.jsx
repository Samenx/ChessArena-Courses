import React, { useState } from 'react';
import { ArrowLeft, FileText, FileUp, ListTree, PenLine } from 'lucide-react';
import { api } from '../app/api.js';
import { Dialog } from '../ui/common.jsx';
import PgnImport from './PgnImport.jsx';
import { t } from '../i18n.js';

const WAYS = [
  ['pgn', FileUp, 'From a Lichess study or PGN file', 'The quickest way. Your notes, variations and arrows come with it.'],
  ['blank', PenLine, 'Write it here', 'An empty first lesson, ready for your text and moves.'],
  ['outline', ListTree, 'From a ready outline', 'Chapters and lesson titles to fill in, for an opening, tactics or an endgame.'],
  ['text', FileText, 'From a text file', 'For a whole book written with our template.'],
];
const OUTLINES = [['opening', 'An opening', 'Openings'], ['tactics', 'Tactics', 'Tactics'], ['endgame', 'An endgame', 'Endgames']];
const CATEGORIES = ['Openings', 'Middlegame', 'Tactics', 'Strategy', 'Endgames'];

/** How a book begins: first the way, then only what that way needs. `onCreated(id, lessonId?)`, `onText()`: the template importer, for admins. */
export default function NewBook({ user, startPgn = '', onClose, onCreated, onText, notify }) {
  const arabic = document.documentElement.lang === 'ar';
  const [way, setWay] = useState(startPgn ? 'pgn' : '');
  const [form, setForm] = useState({ title: '', author: user?.name || '', category: 'Openings', language: arabic ? 'ar' : 'en', outline: 'opening' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key, value) => setForm(old => ({ ...old, [key]: value }));
  const submit = async event => {
    event.preventDefault();
    if (!form.title.trim()) { setError(t('Give your book a title.')); return; }
    setBusy(true); setError('');
    const outline = way === 'outline' ? form.outline : 'blank';
    try {
      const made = await api('/api/books', { method: 'POST', body: {
        title: form.title.trim(), author: form.author.trim(), language: form.language, outline, status: 'draft', objectives: [],
        category: way === 'outline' ? OUTLINES.find(([key]) => key === outline)[2] : form.category,
      } });
      await onCreated(made.id, made.lessonId);
    } catch (e) { setError(e.message); setBusy(false); }
  };
  const back = <button type="button" className="btn btn-quiet btn-sm nb-back" onClick={() => { setWay(''); setError(''); }}><ArrowLeft size={15} className="flip-rtl" aria-hidden="true" /> {t('Other ways to start')}</button>;
  const language = (
    <label className="field"><span className="field-label">{t('Language of the book')}</span>
      <select className="select" value={form.language} onChange={e => set('language', e.target.value)}><option value="ar">العربية</option><option value="en">English</option></select></label>
  );
  return (
    <Dialog wide={way === 'pgn'} title={way ? t(WAYS.find(([key]) => key === way)[2]) : t('How do you want to start?')} onClose={onClose}>
      {!way && (
        <div className="nb-ways">
          {WAYS.filter(([key]) => key !== 'text' || user?.role === 'admin').map(([key, Icon, label, hint], i) => (
            <button key={key} type="button" className={`kind-option ${i ? '' : 'is-first'}`} onClick={() => (key === 'text' ? onText() : setWay(key))}>
              <Icon size={20} aria-hidden="true" /><span><b>{t(label)}</b><small>{t(hint)}</small></span>
            </button>
          ))}
        </div>
      )}
      {way === 'pgn' && <div className="nb-pgn stack">{back}<PgnImport bare startPgn={startPgn} startLanguage={form.language} notify={notify} onCreated={onCreated} /></div>}
      {(way === 'blank' || way === 'outline') && (
        <form onSubmit={submit} className="stack">
          <div>{back}</div>
          {way === 'outline' && (
            <div className="segmented" role="radiogroup" aria-label={t('The book is about')}>
              {OUTLINES.map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={form.outline === key} className={form.outline === key ? 'is-on' : ''} onClick={() => set('outline', key)}>{t(label)}</button>)}
            </div>
          )}
          <label className="field"><span className="field-label">{t('Title')}</span><input className="input input-lg" dir="auto" value={form.title} onChange={e => set('title', e.target.value)} placeholder={t('e.g. The Vienna Game for Club Players')} maxLength={180} /></label>
          <div className="field-row">
            {language}
            {way === 'blank' && <label className="field"><span className="field-label">{t('Category')}</span><select className="select" value={form.category} onChange={e => set('category', e.target.value)}>{CATEGORIES.map(c => <option key={c} value={c}>{t(c)}</option>)}</select></label>}
          </div>
          <label className="field"><span className="field-label">{t('Author')}</span><input className="input" dir="auto" value={form.author} onChange={e => set('author', e.target.value)} /></label>
          <p className="muted small">{t('You can change all of this later.')}</p>
          {error && <p className="field-error" role="alert">{t(error)}</p>}
          <div className="dialog-actions"><button type="button" className="btn btn-quiet" onClick={onClose}>{t('Cancel')}</button><button className="btn btn-primary" disabled={busy}>{busy ? t('Creating…') : t('Create and start writing')}</button></div>
        </form>
      )}
    </Dialog>
  );
}
