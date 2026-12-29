import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Bold, Eye, ImagePlus, Italic, PanelLeft, PanelRight, Rows3, TextCursorInput, Trash2, Type } from 'lucide-react';
import { uploadFile } from '../app/api.js';
import { createStepMedia, MAX_STEP_MEDIA, MEDIA_LAYOUTS, mediaToken, nextMediaId, placedMediaIds, stepMediaStyle } from '../courses/stepMedia.js';
import ExplanationText from '../ui/StepMedia.jsx';
import { t } from '../i18n.js';

/*
 * A word-processor-like text box for explanation steps. The author types normally and pictures sit
 * *inside* the text as real images: insert one at the caret, drag it anywhere else in the text,
 * drag its corner to resize, choose how text wraps around it. The value is still plain author text
 * (paragraphs, **bold**, *italic*, lists) with an [[img:id]] marker where each picture sits.
 */

const LAYOUT_ICON = { inline: Type, 'wrap-start': PanelLeft, 'wrap-end': PanelRight, break: Rows3 };
const LAYOUT_SHORT = { inline: 'In line', 'wrap-start': 'Wrap · left', 'wrap-end': 'Wrap · right', break: 'Top & bottom' };
const kebab = key => key.replace(/[A-Z]/g, ch => `-${ch.toLowerCase()}`);

function applyPictureLook(span, item, selected) {
  span.className = `placed-media layout-${item.layout} ${item.border ? 'has-border' : ''} ${item.shadow ? 'has-shadow' : ''} is-editable ${selected ? 'is-selected' : ''}`;
  span.removeAttribute('style');
  for (const [key, value] of Object.entries(stepMediaStyle(item))) span.style.setProperty(kebab(key), String(value));
  const frame = span.querySelector('.placed-media-frame');
  const media = frame.querySelector('img,video');
  const wantVideo = item.kind === 'video';
  if (!media || (media.tagName === 'VIDEO') !== wantVideo || media.getAttribute('src') !== item.url) {
    media?.remove();
    const el = document.createElement(wantVideo ? 'video' : 'img');
    el.src = item.url;
    el.draggable = false;
    if (wantVideo) { el.muted = true; el.playsInline = true; el.preload = 'metadata'; }
    frame.prepend(el);
  }
  const el = frame.querySelector('img,video');
  el.style.borderRadius = `${item.radius}px`;
  frame.style.borderRadius = `${item.radius}px`;
  if (!wantVideo) el.alt = item.alt || '';
  let caption = span.querySelector('.placed-media-caption');
  if (item.caption) {
    if (!caption) { caption = document.createElement('span'); caption.className = 'placed-media-caption'; caption.dir = 'auto'; span.append(caption); }
    caption.textContent = item.caption;
  } else caption?.remove();
  let handle = frame.querySelector('.resize-handle');
  if (selected && !handle) { handle = document.createElement('span'); handle.className = 'resize-handle'; handle.title = t('Drag to resize'); frame.append(handle); }
  if (!selected) handle?.remove();
}

function buildPicture(item, selected) {
  const span = document.createElement('span');
  span.contentEditable = 'false';
  span.dataset.mediaId = item.id;
  const frame = document.createElement('span');
  frame.className = 'placed-media-frame';
  span.append(frame);
  applyPictureLook(span, item, selected);
  return span;
}

/** Text with [[img:id]] markers → editor DOM (text nodes, <br>, picture spans). */
function render(el, text, media, selectedId) {
  const byId = new Map(media.map(item => [item.id, item]));
  el.textContent = '';
  const lines = String(text || '').split('\n');
  lines.forEach((line, i) => {
    if (i) el.append(document.createElement('br'));
    let last = 0;
    for (const match of line.matchAll(/\[\[img:([A-Za-z0-9_-]{1,60})\]\]/g)) {
      if (match.index > last) el.append(document.createTextNode(line.slice(last, match.index)));
      const item = byId.get(match[1]);
      if (item?.url) el.append(buildPicture(item, item.id === selectedId));
      last = match.index + match[0].length;
    }
    if (last < line.length) el.append(document.createTextNode(line.slice(last)));
  });
  el.append(document.createElement('br')); // keeps the last line clickable
}

/** Editor DOM → author text. Handles the <div>/<b>/<i> some browsers insert on their own. */
function serialize(el) {
  let out = '';
  const walk = (node, top) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) { out += child.nodeValue.replace(/ /g, ' '); continue; }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      if (child.dataset?.mediaId) { out += mediaToken(child.dataset.mediaId); continue; }
      const tag = child.tagName;
      if (tag === 'BR') { out += '\n'; continue; }
      if (tag === 'B' || tag === 'STRONG') { out += '**'; walk(child); out += '**'; continue; }
      if (tag === 'I' || tag === 'EM') { out += '*'; walk(child); out += '*'; continue; }
      if (tag === 'DIV' || tag === 'P') { if (out && !out.endsWith('\n')) out += '\n'; walk(child); if (!out.endsWith('\n')) out += '\n'; continue; }
      walk(child);
    }
  };
  walk(el, true);
  return out.replace(/\n$/, '');
}

function rangeFromPoint(x, y) {
  if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x, y);
  const pos = document.caretPositionFromPoint?.(x, y);
  if (!pos) return null;
  const range = document.createRange();
  range.setStart(pos.offsetNode, pos.offset);
  range.collapse(true);
  return range;
}

function Segmented({ value, options, onChange, label }) {
  return (
    <div className="segmented segmented-sm" role="radiogroup" aria-label={t(label)}>
      {options.map(([key, Icon, text]) => (
        <button key={key} type="button" role="radio" aria-checked={value === key} className={value === key ? 'is-on' : ''} onClick={() => onChange(key)} title={t(text)}>
          {Icon && <Icon size={15} />}<span>{t(text)}</span>
        </button>
      ))}
    </div>
  );
}

export default function StepTextEditor({ text, media = [], onChange, placeholder }) {
  const editorRef = useRef(null);
  const lastText = useRef(null);       // the text the DOM currently shows
  const savedRange = useRef(null);     // caret position, remembered while toolbar buttons are used
  const latest = useRef({ text, media });
  latest.current = { text, media };
  const [selectedId, setSelectedId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(false);
  const selected = media.find(item => item.id === selectedId) || null;
  const placed = new Set(placedMediaIds(text));
  const loose = media.filter(item => !placed.has(item.id));

  // Rebuild the DOM only when the text changed from outside (a new step, undo in the parent, …).
  useLayoutEffect(() => {
    const el = editorRef.current;
    if (!el || text === lastText.current) return;
    render(el, text, media, selectedId);
    lastText.current = text;
  }, [text]);
  // Picture settings changed: restyle the pictures in place, so the caret and typing are not disturbed.
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const byId = new Map(media.map(item => [item.id, item]));
    el.querySelectorAll('[data-media-id]').forEach(span => {
      const item = byId.get(span.dataset.mediaId);
      if (item) applyPictureLook(span, item, item.id === selectedId); else span.remove();
    });
  }, [media, selectedId]);

  const emit = (nextMedia = latest.current.media) => {
    const value = serialize(editorRef.current);
    lastText.current = value;
    onChange({ text: value, media: nextMedia });
  };
  const remember = () => {
    const selection = window.getSelection();
    if (selection?.rangeCount && editorRef.current?.contains(selection.anchorNode)) savedRange.current = selection.getRangeAt(0).cloneRange();
  };
  useEffect(() => {
    document.addEventListener('selectionchange', remember);
    return () => document.removeEventListener('selectionchange', remember);
  }, []);
  const caretRange = () => {
    const el = editorRef.current;
    const range = savedRange.current && el.contains(savedRange.current.startContainer) ? savedRange.current : null;
    if (range) return range;
    const end = document.createRange();
    end.selectNodeContents(el);
    end.collapse(false);
    if (el.lastChild?.nodeName === 'BR') end.setStartBefore(el.lastChild);
    return end;
  };
  const placeNode = (node, range) => {
    range.deleteContents();
    range.insertNode(node);
    const after = document.createRange();
    after.setStartAfter(node);
    after.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(after);
    savedRange.current = after.cloneRange();
  };

  const insertPicture = async file => {
    if (!file) return;
    if (media.length >= MAX_STEP_MEDIA) { setError(t('A step can hold at most {MAX_STEP_MEDIA} images or videos.', { MAX_STEP_MEDIA })); return; }
    const range = caretRange().cloneRange();
    setBusy(true); setError('');
    try {
      const uploaded = await uploadFile(file);
      const item = createStepMedia(nextMediaId(latest.current.media), uploaded.mediaType.startsWith('video/') ? 'video' : 'image', uploaded.url);
      const nextMedia = [...latest.current.media, item];
      placeNode(buildPicture(item, true), range);
      setSelectedId(item.id);
      emit(nextMedia);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const placeLoose = item => {
    placeNode(buildPicture(item, true), caretRange().cloneRange());
    setSelectedId(item.id);
    emit();
  };
  const patch = changes => onChange({ text: latest.current.text, media: latest.current.media.map(item => (item.id === selectedId ? { ...item, ...changes } : item)) });
  const deletePicture = id => {
    editorRef.current.querySelector(`[data-media-id="${id}"]`)?.remove();
    setSelectedId(null);
    emit(latest.current.media.filter(item => item.id !== id));
  };
  const wrapSelection = mark => {
    const el = editorRef.current;
    el.focus();
    const selection = window.getSelection();
    if (savedRange.current && !el.contains(selection.anchorNode)) { selection.removeAllRanges(); selection.addRange(savedRange.current); }
    const chosen = selection.toString();
    document.execCommand('insertText', false, `${mark}${chosen || 'text'}${mark}`);
    emit();
  };

  const onKeyDown = event => {
    if (event.key === 'Enter') { event.preventDefault(); document.execCommand('insertLineBreak'); emit(); return; }
    if ((event.ctrlKey || event.metaKey) && ['b', 'i'].includes(event.key.toLowerCase())) { event.preventDefault(); wrapSelection(event.key.toLowerCase() === 'b' ? '**' : '*'); return; }
    if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId && !window.getSelection()?.toString()) { event.preventDefault(); deletePicture(selectedId); }
  };
  const onPaste = event => {
    event.preventDefault();
    document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
    emit();
  };

  // Pictures: click to select, drag to move to another place in the text, drag the corner to resize.
  const onPointerDown = event => {
    const span = event.target.closest?.('[data-media-id]');
    if (!span || !editorRef.current.contains(span)) { if (selectedId) setSelectedId(null); return; }
    event.preventDefault();
    const id = span.dataset.mediaId;
    setSelectedId(id);
    const item = latest.current.media.find(m => m.id === id);
    if (event.target.classList.contains('resize-handle')) { startResize(event, span, item); return; }
    const startX = event.clientX, startY = event.clientY;
    let dragging = false;
    const marker = document.createElement('span');
    marker.className = 'drop-caret';
    const onMove = e => {
      if (!dragging && Math.hypot(e.clientX - startX, e.clientY - startY) < 5) return;
      dragging = true;
      span.classList.add('is-dragging');
      const range = rangeFromPoint(e.clientX, e.clientY);
      if (range && editorRef.current.contains(range.startContainer) && !span.contains(range.startContainer)) range.insertNode(marker);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      span.classList.remove('is-dragging');
      if (dragging && marker.parentNode) { marker.replaceWith(span); emit(); }
      else marker.remove();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };
  const startResize = (event, span, item) => {
    const box = editorRef.current.getBoundingClientRect();
    const rect = span.getBoundingClientRect();
    const rtl = getComputedStyle(editorRef.current).direction === 'rtl';
    const fromRight = (item.layout === 'wrap-end' || (item.layout === 'break' && item.align === 'end')) !== rtl;
    const anchor = fromRight ? rect.right : rect.left;
    const width = box.width - 28;
    const onMove = e => {
      const px = fromRight ? anchor - e.clientX : e.clientX - anchor;
      const pct = Math.round(Math.min(100, Math.max(5, (px / width) * 100)));
      onChange({ text: latest.current.text, media: latest.current.media.map(m => (m.id === item.id ? { ...m, width: pct } : m)) });
    };
    const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="step-text">
      <div className="step-text-toolbar" role="toolbar" aria-label={t('Text tools')} onMouseDown={e => { if (e.target.closest('button')) e.preventDefault(); }}>
        <button type="button" className="icon-btn" onClick={() => wrapSelection('**')} title={t('Bold (Ctrl+B)')} aria-label={t('Bold')}><Bold size={15} /></button>
        <button type="button" className="icon-btn" onClick={() => wrapSelection('*')} title={t('Italic (Ctrl+I)')} aria-label={t('Italic')}><Italic size={15} /></button>
        <span className="toolbar-sep" />
        <label className={`btn btn-sm ${busy ? 'is-busy' : ''}`} title={t('Inserts the picture where the cursor is in the text')}>
          <ImagePlus size={15} /> {busy ? t('Uploading…') : t('Insert picture or video')}
          <input type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={e => { insertPicture(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        <span className="setup-row-spacer" />
        <button type="button" className={`btn btn-sm btn-quiet ${preview ? 'is-on' : ''}`} onClick={() => setPreview(v => !v)}><Eye size={14} /> {preview ? t('Hide preview') : t('How students see it')}</button>
      </div>
      <div
        ref={editorRef}
        className={`step-text-editor ${text ? '' : 'is-empty'}`}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={t('Step text')}
        data-placeholder={placeholder}
        dir="auto"
        onInput={() => emit()}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onPointerDown={onPointerDown}
        onDrop={e => e.preventDefault()}
      />
      <span className="field-hint">{t('Click where you want a picture and press “Insert picture”. Drag a picture to move it anywhere in the text; drag its corner to resize. Blank line = new paragraph. **bold**, *italic*, “- ” lists and “#### ” sub-headings work.')}</span>
      {error && <p className="field-error">{t(error)}</p>}

      {loose.length > 0 && (
        <div className="loose-media">
          <span className="field-label">{t('Not placed in the text')}</span>
          {loose.map(item => (
            <span key={item.id} className="loose-item">
              {item.kind === 'video' ? <video src={item.url} muted /> : <img src={item.url} alt="" />}
              <button type="button" className="btn btn-sm" onMouseDown={e => e.preventDefault()} onClick={() => placeLoose(item)}><TextCursorInput size={13} /> {t('Put at the cursor')}</button>
              <button type="button" className="icon-btn icon-btn-sm danger-text" onClick={() => deletePicture(item.id)} aria-label={t('Delete picture')}><Trash2 size={13} /></button>
            </span>
          ))}
        </div>
      )}

      {selected && placed.has(selected.id) && (
        <div className="media-settings" aria-label={t('Picture settings')}>
          <div className="media-settings-head"><b>{selected.kind === 'video' ? t('Selected video') : t('Selected picture')}</b><button type="button" className="btn btn-sm btn-quiet danger-text" onClick={() => deletePicture(selected.id)}><Trash2 size={14} /> {t('Delete')}</button></div>
          <div className="media-settings-row">
            <span className="field-label">{t('Wrap text')}</span>
            <Segmented label={t('Wrap text')} value={selected.layout in MEDIA_LAYOUTS ? selected.layout : 'break'} onChange={layout => patch({ layout, ...(layout === 'inline' && selected.width > 50 ? { width: 25 } : {}) })} options={Object.keys(MEDIA_LAYOUTS).map(key => [key, LAYOUT_ICON[key], LAYOUT_SHORT[key]])} />
          </div>
          <div className="media-settings-row">
            <span className="field-label">{t('Size')} <i>{t('{width}% of the text width', { width: selected.width })}</i></span>
            <span className="inline-form">
              <input type="range" min="5" max="100" value={selected.width} onChange={e => patch({ width: Number(e.target.value) })} aria-label={t('Width')} />
              {[25, 50, 75, 100].map(w => <button key={w} type="button" className={`btn btn-sm ${selected.width === w ? 'btn-primary' : 'btn-quiet'}`} onClick={() => patch({ width: w })}>{w}%</button>)}
            </span>
          </div>
          {selected.layout === 'break' && (
            <div className="media-settings-row">
              <span className="field-label">{t('Alignment')}</span>
              <Segmented label={t('Alignment')} value={selected.align} onChange={align => patch({ align })} options={[['start', AlignLeft, 'Left'], ['center', AlignCenter, 'Centre'], ['end', AlignRight, 'Right']]} />
            </div>
          )}
          <div className="media-settings-row">
            <span className="field-label">{t('Frame')}</span>
            <span className="inline-form">
              <label className="inline-select">{t('Rounded corners')} <input type="range" min="0" max="40" value={selected.radius} onChange={e => patch({ radius: Number(e.target.value) })} aria-label={t('Corner radius')} /> <small className="muted">{t('{radius}px', { radius: selected.radius })}</small></label>
              <label className="check"><input type="checkbox" checked={selected.border} onChange={e => patch({ border: e.target.checked })} /> {t('Border')}</label>
              <label className="check"><input type="checkbox" checked={selected.shadow} onChange={e => patch({ shadow: e.target.checked })} /> {t('Shadow')}</label>
            </span>
          </div>
          {selected.kind === 'video' && (
            <div className="media-settings-row">
              <span className="field-label">{t('Playback')}</span>
              <span className="inline-form">
                <label className="check"><input type="checkbox" checked={selected.controls} onChange={e => patch({ controls: e.target.checked })} /> {t('Show controls')}</label>
                <label className="check"><input type="checkbox" checked={selected.autoplay} onChange={e => patch({ autoplay: e.target.checked, muted: e.target.checked || selected.muted })} /> {t('Play automatically (muted)')}</label>
                <label className="check"><input type="checkbox" checked={selected.loop} onChange={e => patch({ loop: e.target.checked })} /> {t('Loop')}</label>
                <label className="check"><input type="checkbox" checked={selected.muted} disabled={selected.autoplay} onChange={e => patch({ muted: e.target.checked })} /> {t('Muted')}</label>
              </span>
            </div>
          )}
          <div className="field-row">
            <label className="field"><span className="field-label">{t('Caption')} <i>{t('optional')}</i></span><input className="input" value={selected.caption} maxLength={500} onChange={e => patch({ caption: e.target.value })} dir="auto" /></label>
            {selected.kind === 'image' && <label className="field"><span className="field-label">{t('Description for screen readers')}</span><input className="input" value={selected.alt} maxLength={300} onChange={e => patch({ alt: e.target.value })} dir="auto" placeholder={t('e.g. Diagram of the back-rank mate')} /></label>}
          </div>
          <label className="btn btn-sm btn-quiet">{t('Replace file')}<input type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={async e => {
            const file = e.target.files?.[0]; e.target.value = '';
            if (!file) return;
            try { const uploaded = await uploadFile(file); patch({ url: uploaded.url, kind: uploaded.mediaType.startsWith('video/') ? 'video' : 'image' }); } catch (err) { setError(err.message); }
          }} /></label>
        </div>
      )}

      {preview && <div className="media-preview" aria-label={t('Student view')}><ExplanationText text={text} media={media} /></div>}
    </div>
  );
}
