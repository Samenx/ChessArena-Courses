import React, { useEffect, useRef, useState } from 'react';
import { FileUp, Loader2 } from 'lucide-react';
import { api } from '../app/api.js';
import { t, tn } from '../i18n.js';

/**
 * Create a draft course from a PGN file or a public Lichess study: one lesson per game or chapter.
 * `book`: add the lessons to this book as a new chapter instead. `bare`: inside a dialog that has its own title.
 */
export default function PgnImport({ notify, onCreated, book = null, bare = false, startPgn = '', startLanguage = 'en' }) {
  const [studyUrl, setStudyUrl] = useState('');
  const [pgn, setPgn] = useState(startPgn);
  const [fileName, setFileName] = useState('');
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState(startLanguage);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const fileRef = useRef(null);
  const source = () => ({ ...(pgn.trim() ? { pgn } : { studyUrl: studyUrl.trim() }), title: title.trim(), language, ...(book ? { bookId: book.id } : {}) });
  const ready = Boolean(pgn.trim() || studyUrl.trim());

  const run = async create => {
    setBusy(create ? 'create' : 'preview'); setError('');
    try {
      const result = await api('/api/books/import-pgn', { method: 'POST', body: { ...source(), preview: !create } });
      if (create) { notify(book ? tn(result.stats.lessons, 'The lesson is added.', 'Added {n} lessons.') : tn(result.stats.lessons, 'Your draft is ready, with one lesson.', 'Your draft is ready, with {n} lessons.')); await onCreated(result.id); }
      else { setPreview(result); if (!title.trim()) setTitle(result.title); }
    } catch (e) { setError(e.message); } finally { setBusy(''); }
  };
  useEffect(() => { if (startPgn) run(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const readFile = file => {
    if (!file) return;
    if (file.size > 5_000_000) { setError(t('Choose a PGN file smaller than 5 MB.')); return; }
    const reader = new FileReader();
    reader.onload = () => { setPgn(String(reader.result || '')); setFileName(file.name); setPreview(null); };
    reader.readAsText(file);
  };

  return (
    <section className="panel pgn-import">
      {!bare && <header className="panel-head"><div><h3>{t('Import from PGN or a Lichess study')}</h3><p className="muted small">{t('Each game or study chapter becomes a lesson. Main lines and variations become playable lines, and PGN comments become move notes. The course is created as a draft for you to edit.')}</p></div></header>}
      <div className="field-row">
        <label className="field"><span className="field-label">{t('Lichess study address')}</span><input className="input" dir="ltr" placeholder="https://lichess.org/study/AbCdEfGh" value={studyUrl} disabled={Boolean(pgn.trim())} onChange={e => { setStudyUrl(e.target.value); setPreview(null); }} /></label>
        <div className="field"><span className="field-label">{t('or a PGN file')}</span>
          <span className="inline-form">
            <button type="button" className="btn" onClick={() => fileRef.current?.click()}><FileUp size={15} /> {fileName || t('Choose a .pgn file')}</button>
            {pgn && <button type="button" className="btn btn-quiet btn-sm" onClick={() => { setPgn(''); setFileName(''); setPreview(null); }}>{t('Clear')}</button>}
          </span>
          <input ref={fileRef} type="file" accept=".pgn,text/plain,application/x-chess-pgn" hidden onChange={e => readFile(e.target.files?.[0])} />
        </div>
      </div>
      {!fileName && <label className="field"><span className="field-label">{t('or paste PGN')} <i>{t('optional')}</i></span><textarea className="input textarea" rows={4} dir="ltr" value={pgn} onChange={e => { setPgn(e.target.value); setPreview(null); }} placeholder={'[Event "My opening"]\n\n1. e4 e5 2. Nf3 { The main idea… } *'} /></label>}
      <div className="field-row">
        <label className="field"><span className="field-label">{book ? t('Chapter title') : t('Course title')} <i>{t('optional')}</i></span><input className="input" value={title} maxLength={180} onChange={e => setTitle(e.target.value)} placeholder={t('Taken from the study name if empty')} /></label>
        {!book && <label className="field"><span className="field-label">{t('Language')}</span><select className="select" value={language} onChange={e => setLanguage(e.target.value)}><option value="en">{t('English')}</option><option value="ar">{t('Arabic')}</option></select></label>}
      </div>
      {error && <p className="callout callout-bad" role="alert">{t(error)}</p>}
      {preview && (
        <div className="callout">
          <div>
            <b>{t('{lessons} lessons, {steps} steps', { lessons: preview.stats.lessons, steps: preview.stats.steps })}</b> {t('from {games} games.', { games: preview.stats.games })}
            <ol className="pgn-lessons">{preview.lessons.slice(0, 12).map((name, i) => <li key={i}>{name}</li>)}{preview.lessons.length > 12 && <li>{t('… and {n} more', { n: preview.lessons.length - 12 })}</li>}</ol>
            {preview.problems.length > 0 && <p className="small"><b>{t('Left out:')}</b> {preview.problems.slice(0, 5).map(p => `${p.title || t('game {n}', { n: p.game })}: ${t(p.message)}`).join(' · ')}</p>}
          </div>
        </div>
      )}
      <div className="inline-form">
        <button className="btn" disabled={!ready || Boolean(busy)} onClick={() => run(false)}>{busy === 'preview' && <Loader2 size={14} className="spin" />} {t('Check')}</button>
        <button className="btn btn-primary" disabled={!ready || Boolean(busy) || !preview} onClick={() => run(true)}>{busy === 'create' && <Loader2 size={14} className="spin" />} {book ? t('Add to the book') : t('Create draft course')}</button>
      </div>
    </section>
  );
}
