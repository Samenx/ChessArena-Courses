import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ExternalLink, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { api, uploadFile } from '../app/api.js';
import { MAX_PARTNERS, normalizePartners, PARTNER_LIMITS, posterFor } from '../partners/core.js';
import { PALETTE, Piece } from '../puzzles/Art.jsx';
import { AutoTextarea } from './fields.jsx';
import { moveItem } from './dragReorder.js';
import { t } from '../i18n.js';

const newId = () => `p-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const blank = () => ({ id: newId(), name: '', image: '', link: '', info: '', infoAr: '' });

/** Site settings → Partners: who is on the partners page, in what order, and whether visitors see the page. */
export default function PartnersSettings({ visible, setVisible, notify }) {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState([]);
  const [open, setOpen] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const list = useRef(null);
  const load = () => { setError(''); api('/api/partners').then(data => { setSaved(data.items); setDraft(data.items); setVisible(data.visible); }).catch(e => setError(e.message)); };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps

  const changed = saved !== null && JSON.stringify(saved) !== JSON.stringify(draft);
  const patch = (id, next) => { setError(''); setDraft(all => all.map(item => (item.id === id ? { ...item, ...next } : item))); };
  const add = () => {
    const item = blank();
    setDraft(all => [...all, item]);
    setOpen(item.id);
    requestAnimationFrame(() => list.current?.querySelector('li:last-child input:not([hidden])')?.focus());
  };
  const remove = item => {
    if (item.name && !window.confirm(t('Remove {name} from the partners?', { name: item.name }))) return;
    setDraft(all => all.filter(other => other.id !== item.id));
  };
  const upload = async (id, file) => {
    if (!file) return;
    setError(''); setBusy(id);
    try {
      if (!file.type.startsWith('image/')) throw new Error(t('Choose a JPG, PNG, WebP or GIF image.'));
      const media = await uploadFile(file);
      if (media) patch(id, { image: media.url });
    } catch (e) { setError(e.message); }
    setBusy('');
  };
  const save = async () => {
    let items;
    try { items = normalizePartners(draft); } catch (e) {
      setError(t(e.message));
      if (draft[e.index]) setOpen(draft[e.index].id);
      return;
    }
    setBusy('save');
    try {
      const data = await api('/api/partners', { method: 'PUT', body: { items } });
      setSaved(data.items); setDraft(data.items); setError('');
      notify('Partners saved.');
    } catch (e) { setError(e.message); }
    setBusy('');
  };
  // Showing or hiding takes effect at once; it does not wait for the list to be saved.
  const show = async next => {
    setBusy('visible');
    try {
      const data = await api('/api/partners', { method: 'PUT', body: { visible: next } });
      setVisible(data.visible);
      notify(data.visible ? 'The partners page is on the website.' : 'The partners page is hidden.');
    } catch (e) { notify(e.message); }
    setBusy('');
  };

  if (saved === null) {
    return (
      <section className="panel">
        <header className="panel-head"><div><h3>{t('Partners')}</h3></div></header>
        {error ? <p className="field-error">{error} <button className="btn btn-sm" onClick={load}>{t('Try again')}</button></p> : <p className="muted">{t('Loading')}</p>}
      </section>
    );
  }
  return (
    <section className="panel">
      <header className="panel-head">
        <div><h3>{t('Partners')}</h3><p className="muted small">{t('Everyone is on the page at once, in this order. Each partner gets a chess piece and a colour of their own.')}</p></div>
        <span className="inline-form">
          {changed && <button className="btn btn-quiet btn-sm" onClick={() => { setDraft(saved); setError(''); }}>{t('Discard changes')}</button>}
          <button className="btn btn-primary" disabled={!changed || Boolean(busy)} onClick={save}>{busy === 'save' ? t('Saving…') : t('Save partners')}</button>
        </span>
      </header>

      <div className={`pts-show ${visible ? 'is-on' : ''}`}>
        {visible ? <Eye size={18} aria-hidden="true" /> : <EyeOff size={18} aria-hidden="true" />}
        <div>
          <b>{visible ? t('Visitors can see the page') : t('The page is hidden')}</b>
          <p className="muted small">{visible ? t('“Our partners” is in the top menu (inside Events on smaller screens) and in the footer.') : t('There is no button on the website, and only admins can open the page.')}</p>
        </div>
        <span className="inline-form">
          <a className="btn btn-sm btn-quiet" href="/partners" target="_blank" rel="noopener noreferrer"><ExternalLink size={14} aria-hidden="true" /> {t('Open the page')}</a>
          <button className={`btn btn-sm ${visible ? '' : 'btn-primary'}`} disabled={busy === 'visible' || (!visible && !saved.length)} onClick={() => show(!visible)}>{visible ? t('Hide from the website') : t('Show on the website')}</button>
        </span>
        {!visible && !saved.length && <p className="muted small pts-first">{t('Save at least one partner first.')}</p>}
      </div>

      {error && <p className="field-error" role="alert">{error}</p>}
      <ul className="pts-list" ref={list}>
        {draft.map((item, index) => (
          <li key={item.id} className={open === item.id ? 'is-open' : ''}>
            <div className="pts-row">
              <button type="button" className="pts-toggle" aria-expanded={open === item.id} onClick={() => setOpen(open === item.id ? '' : item.id)}>
                <span className="pts-plate" style={item.image ? undefined : { background: PALETTE[posterFor(index).color][0] }} aria-hidden="true">{item.image ? <img src={item.image} alt="" /> : <Piece name={posterFor(index).piece} />}</span>
                <span className="pts-name"><b dir="auto">{item.name || t('New partner')}</b><small className="muted" dir={item.link ? 'ltr' : undefined}>{item.link ? item.link.replace(/^https?:\/\/(www\.)?|\/$/g, '') : t('No link')}</small></span>
                <ChevronDown className="pts-chevron" size={16} aria-hidden="true" />
              </button>
              <button type="button" className="icon-btn" disabled={index === 0} onClick={() => setDraft(moveItem(draft, index, index - 1))} aria-label={t('Move up')}><ArrowUp size={16} /></button>
              <button type="button" className="icon-btn" disabled={index === draft.length - 1} onClick={() => setDraft(moveItem(draft, index, index + 1))} aria-label={t('Move down')}><ArrowDown size={16} /></button>
              <button type="button" className="icon-btn" onClick={() => remove(item)} aria-label={t('Remove')}><Trash2 size={16} /></button>
            </div>
            {open === item.id && (
              <div className="pts-form">
                <div className="field-row">
                  <label className="field"><span className="field-label">{t('Name')}</span><input className="input" value={item.name} maxLength={PARTNER_LIMITS.name} onChange={e => patch(item.id, { name: e.target.value })} dir="auto" /></label>
                  <label className="field"><span className="field-label">{t('Link')} <i>{t('optional')}</i></span><input className="input" value={item.link} maxLength={500} inputMode="url" onChange={e => patch(item.id, { link: e.target.value })} placeholder="https://" dir="ltr" /></label>
                </div>
                <div className="field">
                  <span className="field-label">{t('Image or logo')} <i>{t('empty = only the chess piece')}</i></span>
                  <span className="inline-form">
                    <label className="btn btn-sm">{busy === item.id ? t('Uploading…') : item.image ? t('Replace') : t('Upload')}<input hidden type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e => { upload(item.id, e.target.files?.[0]); e.target.value = ''; }} /></label>
                    {item.image && <button type="button" className="btn btn-sm btn-quiet" onClick={() => patch(item.id, { image: '' })}>{t('Remove')}</button>}
                    <span className="field-hint">{t('A logo or a photo. It is shown whole, on a white card.')}</span>
                  </span>
                </div>
                <label className="field"><span className="field-label">{t('About them')}</span><AutoTextarea value={item.info} maxLength={PARTNER_LIMITS.info} onChange={info => patch(item.id, { info })} rows={3} /></label>
                <label className="field"><span className="field-label">{t('About them in Arabic')} <i>{t('optional, shown on the Arabic site')}</i></span><AutoTextarea value={item.infoAr} maxLength={PARTNER_LIMITS.info} onChange={infoAr => patch(item.id, { infoAr })} rows={3} /></label>
              </div>
            )}
          </li>
        ))}
      </ul>
      {!draft.length && <p className="muted">{t('No partners yet. Add the first one.')}</p>}
      <div className="inline-form"><button type="button" className="btn" disabled={draft.length >= MAX_PARTNERS} onClick={add}><Plus size={16} aria-hidden="true" /> {t('Add a partner')}</button></div>
    </section>
  );
}
