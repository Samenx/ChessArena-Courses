import React, { useState } from 'react';
import { ImageUp, Link2 } from 'lucide-react';
import { uploadFile } from '../app/api.js';
import { AutoTextarea } from './fields.jsx';

export default function MediaEditor({ step, onChange }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [source, setSource] = useState(step.type === 'lichess' ? 'lichess' : 'upload');

  const upload = async file => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const media = await uploadFile(file);
      onChange({ ...step, type: media.mediaType.startsWith('video/') ? 'video' : 'image', url: media.url });
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="editor-stage editor-stage-single">
      <div className="editor-right">
        <div className="segmented" role="radiogroup" aria-label="Media source">
          <button className={source === 'upload' ? 'is-on' : ''} onClick={() => { setSource('upload'); if (step.type === 'lichess') onChange({ ...step, type: 'image', url: '' }); }}><ImageUp size={15} /> Upload image or video</button>
          <button className={source === 'lichess' ? 'is-on' : ''} onClick={() => { setSource('lichess'); if (step.type !== 'lichess') onChange({ ...step, type: 'lichess', url: '' }); }}><Link2 size={15} /> Lichess study</button>
        </div>
        {source === 'upload' ? (
          <div className="dropzone">
            {step.url && step.type === 'image' && <img src={step.url} alt="" />}
            {step.url && step.type === 'video' && <video src={step.url} controls playsInline />}
            <label className="btn">
              {busy ? 'Uploading…' : step.url ? 'Replace file' : 'Choose a file'}
              <input type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={e => upload(e.target.files?.[0])} />
            </label>
            <span className="field-hint">JPG, PNG, WebP, GIF, MP4 or WebM, up to 25 MB.</span>
            {error && <p className="field-error">{error}</p>}
          </div>
        ) : (
          <label className="field">
            <span className="field-label">Lichess study or analysis link</span>
            <input className="input" dir="ltr" value={step.url || ''} onChange={e => onChange({ ...step, url: e.target.value.trim() })} placeholder="https://lichess.org/study/…" />
            {step.url && !/^https?:\/\/(www\.)?lichess\.org\/(study|analysis)\//i.test(step.url) && <span className="field-error">Paste a lichess.org study or analysis link.</span>}
          </label>
        )}
        <label className="field">
          <span className="field-label">Heading <i>optional</i></span>
          <input className="input input-lg" value={step.title || ''} onChange={e => onChange({ ...step, title: e.target.value })} maxLength={180} />
        </label>
        <label className="field">
          <span className="field-label">Caption or explanation</span>
          <AutoTextarea value={step.explanation || ''} onChange={value => onChange({ ...step, explanation: value })} rows={3} serif placeholder="What should the student take from this?" />
        </label>
      </div>
    </div>
  );
}
