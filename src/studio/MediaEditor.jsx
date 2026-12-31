import React, { useState } from 'react';
import { ImageUp, Link2, Youtube } from 'lucide-react';
import { uploadFile } from '../app/api.js';
import { AutoTextarea } from './fields.jsx';
import { youtubeEmbedUrl, youtubeId } from '../courses/youtube.js';
import { t } from '../i18n.js';

export default function MediaEditor({ step, onChange }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [source, setSource] = useState(step.type === 'lichess' || step.type === 'youtube' ? step.type : 'upload');
  const ytId = step.type === 'youtube' ? youtubeId(step.url) : '';
  const look = step.display || {};
  const setLook = changes => onChange({ ...step, display: { ...look, ...changes } });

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
        <div className="segmented" role="radiogroup" aria-label={t('Media source')}>
          <button className={source === 'upload' ? 'is-on' : ''} onClick={() => { setSource('upload'); if (step.type === 'lichess' || step.type === 'youtube') onChange({ ...step, type: 'image', url: '' }); }}><ImageUp size={15} /> {t('Upload image or video')}</button>
          <button className={source === 'lichess' ? 'is-on' : ''} onClick={() => { setSource('lichess'); if (step.type !== 'lichess') onChange({ ...step, type: 'lichess', url: '' }); }}><Link2 size={15} /> {t('Lichess study')}</button>
          <button className={source === 'youtube' ? 'is-on' : ''} onClick={() => { setSource('youtube'); if (step.type !== 'youtube') onChange({ ...step, type: 'youtube', url: '' }); }}><Youtube size={15} /> {t('YouTube video')}</button>
        </div>
        {source === 'upload' ? (
          <div className="dropzone">
            {step.url && step.type === 'image' && <img src={step.url} alt="" />}
            {step.url && step.type === 'video' && <video src={step.url} controls playsInline />}
            <label className="btn">
              {busy ? t('Uploading…') : step.url ? t('Replace file') : t('Choose a file')}
              <input type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={e => upload(e.target.files?.[0])} />
            </label>
            <span className="field-hint">{t('JPG, PNG, WebP, GIF, MP4 or WebM, up to 25 MB.')}</span>
            {error && <p className="field-error">{t(error)}</p>}
            {step.url && (
              <div className="media-settings" onClick={e => e.stopPropagation()}>
                <div className="media-settings-row">
                  <span className="field-label">{t('Size')} <i>{t('{width}% of the page width', { width: look.width || 100 })}</i></span>
                  <span className="inline-form">
                    <input type="range" min="10" max="100" value={look.width || 100} onChange={e => setLook({ width: Number(e.target.value) })} aria-label={t('Width')} />
                    {[50, 75, 100].map(w => <button key={w} type="button" className={`btn btn-sm ${(look.width || 100) === w ? 'btn-primary' : 'btn-quiet'}`} onClick={() => setLook({ width: w })}>{w}%</button>)}
                  </span>
                </div>
                <div className="media-settings-row">
                  <span className="field-label">{t('Alignment and frame')}</span>
                  <span className="inline-form">
                    <select className="select select-sm" value={look.align || 'center'} onChange={e => setLook({ align: e.target.value })} aria-label={t('Alignment')}><option value="start">{t('Left')}</option><option value="center">{t('Centre')}</option><option value="end">{t('Right')}</option></select>
                    <label className="inline-select">{t('Corners')} <input type="range" min="0" max="40" value={look.radius ?? 6} onChange={e => setLook({ radius: Number(e.target.value) })} aria-label={t('Corner radius')} /></label>
                    <label className="check"><input type="checkbox" checked={look.border === true} onChange={e => setLook({ border: e.target.checked })} /> {t('Border')}</label>
                    <label className="check"><input type="checkbox" checked={look.shadow === true} onChange={e => setLook({ shadow: e.target.checked })} /> {t('Shadow')}</label>
                  </span>
                </div>
                {step.type === 'video' && (
                  <div className="media-settings-row">
                    <span className="field-label">{t('Playback')}</span>
                    <span className="inline-form">
                      <label className="check"><input type="checkbox" checked={look.controls !== false} onChange={e => setLook({ controls: e.target.checked })} /> {t('Show controls')}</label>
                      <label className="check"><input type="checkbox" checked={look.autoplay === true} onChange={e => setLook({ autoplay: e.target.checked })} /> {t('Play automatically (muted)')}</label>
                      <label className="check"><input type="checkbox" checked={look.loop === true} onChange={e => setLook({ loop: e.target.checked })} /> {t('Loop')}</label>
                      <label className="check"><input type="checkbox" checked={look.muted === true || look.autoplay === true} disabled={look.autoplay === true} onChange={e => setLook({ muted: e.target.checked })} /> {t('Muted')}</label>
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : source === 'youtube' ? (
          <div className="field">
            <label className="field">
              <span className="field-label">{t('YouTube video link')}</span>
              <input className="input" dir="ltr" value={step.url || ''} onChange={e => onChange({ ...step, url: e.target.value.trim() })} placeholder="https://www.youtube.com/watch?v=…" />
            </label>
            {step.url && !ytId && <span className="field-error">{t('Paste a link to one YouTube video, such as https://youtu.be/… or https://www.youtube.com/watch?v=…')}</span>}
            {!step.url && <span className="field-hint">{t('Upload the video to YouTube first (it can be public or unlisted), then paste its link here.')}</span>}
            {ytId && <iframe className="media media-embed media-youtube" title={t('YouTube preview')} src={youtubeEmbedUrl(ytId)} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
          </div>
        ) : (
          <label className="field">
            <span className="field-label">{t('Lichess study or analysis link')}</span>
            <input className="input" dir="ltr" value={step.url || ''} onChange={e => onChange({ ...step, url: e.target.value.trim() })} placeholder="https://lichess.org/study/…" />
            {step.url && !/^https?:\/\/(www\.)?lichess\.org\/(study|analysis)\//i.test(step.url) && <span className="field-error">{t('Paste a lichess.org study or analysis link.')}</span>}
          </label>
        )}
        <label className="field">
          <span className="field-label">{t('Heading')} <i>{t('optional')}</i></span>
          <input className="input input-lg" value={step.title || ''} onChange={e => onChange({ ...step, title: e.target.value })} maxLength={180} />
        </label>
        <label className="field">
          <span className="field-label">{t('Caption or explanation')}</span>
          <AutoTextarea value={step.explanation || ''} onChange={value => onChange({ ...step, explanation: value })} rows={3} serif placeholder={t('What should the student take from this?')} />
        </label>
      </div>
    </div>
  );
}
