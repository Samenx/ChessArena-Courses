import React, { useRef, useState } from 'react';
import { FileUp, Loader2 } from 'lucide-react';
import { api } from '../app/api.js';

/** Create a draft course from a PGN file or a public Lichess study: one lesson per game or chapter. */
export default function PgnImport({ notify, onCreated }) {
  const [studyUrl, setStudyUrl] = useState('');
  const [pgn, setPgn] = useState('');
  const [fileName, setFileName] = useState('');
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState('en');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const fileRef = useRef(null);
  const source = () => ({ ...(pgn.trim() ? { pgn } : { studyUrl: studyUrl.trim() }), title: title.trim(), language });
  const ready = Boolean(pgn.trim() || studyUrl.trim());

  const run = async create => {
    setBusy(create ? 'create' : 'preview'); setError('');
    try {
      const result = await api('/api/books/import-pgn', { method: 'POST', body: { ...source(), preview: !create } });
      if (create) { notify(`Imported ${result.stats.lessons} lessons as a draft.`); onCreated(result.id); }
      else { setPreview(result); if (!title.trim()) setTitle(result.title); }
    } catch (e) { setError(e.message); } finally { setBusy(''); }
  };
  const readFile = file => {
    if (!file) return;
    if (file.size > 5_000_000) { setError('Choose a PGN file smaller than 5 MB.'); return; }
    const reader = new FileReader();
    reader.onload = () => { setPgn(String(reader.result || '')); setFileName(file.name); setPreview(null); };
    reader.readAsText(file);
  };

  return (
    <section className="panel pgn-import">
      <header className="panel-head"><div><h3>Import from PGN or a Lichess study</h3><p className="muted small">Each game or study chapter becomes a lesson. Main lines and variations become playable lines, and PGN comments become move notes. The course is created as a draft for you to edit.</p></div></header>
      <div className="field-row">
        <label className="field"><span className="field-label">Lichess study address</span><input className="input" dir="ltr" placeholder="https://lichess.org/study/AbCdEfGh" value={studyUrl} disabled={Boolean(pgn.trim())} onChange={e => { setStudyUrl(e.target.value); setPreview(null); }} /></label>
        <div className="field"><span className="field-label">or a PGN file</span>
          <span className="inline-form">
            <button type="button" className="btn" onClick={() => fileRef.current?.click()}><FileUp size={15} /> {fileName || 'Choose a .pgn file'}</button>
            {pgn && <button type="button" className="btn btn-quiet btn-sm" onClick={() => { setPgn(''); setFileName(''); setPreview(null); }}>Clear</button>}
          </span>
          <input ref={fileRef} type="file" accept=".pgn,text/plain,application/x-chess-pgn" hidden onChange={e => readFile(e.target.files?.[0])} />
        </div>
      </div>
      {!fileName && <label className="field"><span className="field-label">or paste PGN <i>optional</i></span><textarea className="input textarea" rows={4} dir="ltr" value={pgn} onChange={e => { setPgn(e.target.value); setPreview(null); }} placeholder={'[Event "My opening"]\n\n1. e4 e5 2. Nf3 { The main idea… } *'} /></label>}
      <div className="field-row">
        <label className="field"><span className="field-label">Course title <i>optional</i></span><input className="input" value={title} maxLength={180} onChange={e => setTitle(e.target.value)} placeholder="Taken from the study name if empty" /></label>
        <label className="field"><span className="field-label">Language</span><select className="select" value={language} onChange={e => setLanguage(e.target.value)}><option value="en">English</option><option value="ar">Arabic</option></select></label>
      </div>
      {error && <p className="callout callout-bad" role="alert">{error}</p>}
      {preview && (
        <div className="callout">
          <div>
            <b>{preview.stats.lessons} lessons, {preview.stats.steps} steps</b> from {preview.stats.games} games.
            <ol className="pgn-lessons">{preview.lessons.slice(0, 12).map((name, i) => <li key={i}>{name}</li>)}{preview.lessons.length > 12 && <li>… and {preview.lessons.length - 12} more</li>}</ol>
            {preview.problems.length > 0 && <p className="small"><b>Left out:</b> {preview.problems.slice(0, 5).map(p => `${p.title || `game ${p.game}`}: ${p.message}`).join(' · ')}</p>}
          </div>
        </div>
      )}
      <div className="inline-form">
        <button className="btn" disabled={!ready || Boolean(busy)} onClick={() => run(false)}>{busy === 'preview' && <Loader2 size={14} className="spin" />} Check</button>
        <button className="btn btn-primary" disabled={!ready || Boolean(busy) || !preview} onClick={() => run(true)}>{busy === 'create' && <Loader2 size={14} className="spin" />} Create draft course</button>
      </div>
    </section>
  );
}
