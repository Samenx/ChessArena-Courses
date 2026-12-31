import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Image as ImageIcon, RotateCcw, Stamp, Trash2, Type } from 'lucide-react';
import { uploadFile } from '../app/api.js';
import { COVER_GLYPHS, defaultCoverDesign } from '../courses/cover.js';
import { uuid } from '../lib/chess.js';
import { CoverArt, Dialog } from '../ui/common.jsx';
import { t } from '../i18n.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round = v => Math.round(v * 10) / 10;

/**
 * Drag-and-drop editor for the typeset cover. Layers (text, images, logos) are dragged on the
 * canvas, resized with the corner handle, nudged with arrow keys, and styled in the side panel.
 */
export default function CoverDesigner({ book, brandLogo, onSave, onClose }) {
  const [design, setDesign] = useState(() => JSON.parse(JSON.stringify(book.coverDesign || defaultCoverDesign(book))));
  const [selectedId, setSelectedId] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef(null);
  const drag = useRef(null);
  const selected = design.layers.find(layer => layer.id === selectedId);

  const setLayer = (id, patch) => setDesign(d => ({ ...d, layers: d.layers.map(l => (l.id === id ? { ...l, ...patch } : l)) }));
  const addLayer = layer => { setDesign(d => ({ ...d, layers: [...d.layers, layer] })); setSelectedId(layer.id); };
  const addText = (text = t('New text'), extra = {}) => addLayer({ id: uuid(), type: 'text', text, x: 15, y: 45, w: 70, size: 7, font: 'serif', weight: 600, color: '#efe6d2', align: 'center', upper: false, italic: false, opacity: 1, ...extra });
  const addImage = url => addLayer({ id: uuid(), type: 'image', url, x: 30, y: 35, w: 40, opacity: 1 });
  const upload = async (file, apply) => {
    if (!file) return;
    setBusy(true); setError('');
    try { const media = await uploadFile(file); if (media) apply(media.url); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const remove = id => { setDesign(d => ({ ...d, layers: d.layers.filter(l => l.id !== id) })); setSelectedId(null); };
  const reorder = (id, dir) => setDesign(d => {
    const i = d.layers.findIndex(l => l.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= d.layers.length) return d;
    const layers = d.layers.slice();
    [layers[i], layers[j]] = [layers[j], layers[i]];
    return { ...d, layers };
  });

  // Pointer dragging (move or resize), in percent of the canvas.
  const startDrag = (event, layer, mode) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectedId(layer.id);
    const rect = canvasRef.current.getBoundingClientRect();
    drag.current = { id: layer.id, mode, startX: event.clientX, startY: event.clientY, x: layer.x, y: layer.y, w: layer.w, rect };
  };
  useEffect(() => {
    const move = event => {
      const d = drag.current;
      if (!d) return;
      const dx = ((event.clientX - d.startX) / d.rect.width) * 100;
      const dy = ((event.clientY - d.startY) / d.rect.height) * 100;
      if (d.mode === 'move') setLayer(d.id, { x: round(clamp(d.x + dx, -40, 120)), y: round(clamp(d.y + dy, -40, 120)) });
      else setLayer(d.id, { w: round(clamp(d.w + dx, 4, 140)) });
    };
    const up = () => { drag.current = null; };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, []);
  useEffect(() => {
    const onKey = event => {
      if (!selected || event.target.closest?.('input,textarea,select')) return;
      const step = event.shiftKey ? 5 : 0.5;
      const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (moves[event.key]) { event.preventDefault(); setLayer(selected.id, { x: round(selected.x + moves[event.key][0]), y: round(selected.y + moves[event.key][1]) }); }
      if ((event.key === 'Delete' || event.key === 'Backspace')) { event.preventDefault(); remove(selected.id); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);

  const renderLayer = (layer, node) => (
    <span
      key={layer.id}
      className={`designer-layer ${layer.id === selectedId ? 'is-selected' : ''}`}
      style={{ left: `${layer.x}%`, top: `${layer.y}%`, width: `${layer.w}%` }}
      onPointerDown={event => startDrag(event, layer, 'move')}
    >
      {React.cloneElement(node, { style: { ...node.props.style, left: 0, top: 0, width: '100%', position: 'relative' } })}
      {layer.id === selectedId && <span className="designer-handle" onPointerDown={event => startDrag(event, layer, 'resize')} title={t('Drag to resize')} />}
    </span>
  );

  return (
    <Dialog
      wide
      title={t('Design the cover')}
      onClose={onClose}
      footer={<>
        <button className="btn btn-quiet" onClick={() => { if (window.confirm(t('Go back to the standard cover for this category?'))) { setDesign(defaultCoverDesign(book)); setSelectedId(null); } }}><RotateCcw size={15} /> {t('Reset')}</button>
        <span className="setup-row-spacer" />
        <button className="btn btn-quiet" onClick={onClose}>{t('Cancel')}</button>
        <button className="btn btn-primary" onClick={() => onSave(design)}>{t('Use this cover')}</button>
      </>}
    >
      <div className="designer">
        <div className="designer-stage">
          <div className="designer-tools" role="toolbar" aria-label={t('Add to cover')}>
            <button className="btn btn-sm" onClick={() => addText()}><Type size={15} /> {t('Text')}</button>
            <label className="btn btn-sm"><ImageIcon size={15} /> {t('Image')}<input hidden type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e => upload(e.target.files?.[0], addImage)} /></label>
            {brandLogo && <button className="btn btn-sm" onClick={() => addImage(brandLogo)}><Stamp size={15} /> {t('Logo')}</button>}
            <button className="btn btn-sm" onClick={() => addText(COVER_GLYPHS[book.category] || '♞', { size: 18, w: 30, weight: 400 })}>{t('♞ Piece')}</button>
          </div>
          <CoverArt
            book={book}
            design={design}
            className="designer-canvas"
            canvasRef={canvasRef}
            renderLayer={renderLayer}
            onCanvasPointerDown={event => { if (event.target === event.currentTarget) setSelectedId(null); }}
          />
          <p className="field-hint">{t('Drag to move · corner handle to resize · arrow keys to nudge (Shift for bigger steps).')}</p>
          {busy && <p className="field-hint">{t('Uploading…')}</p>}
          {error && <p className="field-error">{t(error)}</p>}
        </div>

        <div className="designer-panel">
          {!selected ? (
            <>
              <h4>{t('Cover')}</h4>
              <label className="field"><span className="field-label">{t('Background colour')}</span><input className="input color-input" type="color" value={design.background} onChange={e => setDesign(d => ({ ...d, background: e.target.value }))} /></label>
              <div className="field">
                <span className="field-label">{t('Background image')}</span>
                <div className="inline-form">
                  <label className="btn btn-sm">{design.backgroundImage ? t('Replace') : t('Upload')}<input hidden type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e => upload(e.target.files?.[0], url => setDesign(d => ({ ...d, backgroundImage: url })))} /></label>
                  {design.backgroundImage && <button className="btn btn-quiet btn-sm" onClick={() => setDesign(d => ({ ...d, backgroundImage: '' }))}>{t('Remove')}</button>}
                </div>
              </div>
              <label className="check"><input type="checkbox" checked={design.frame} onChange={e => setDesign(d => ({ ...d, frame: e.target.checked }))} /> {t('Thin frame')}</label>
              <h4>{t('Layers')}</h4>
              <ol className="layer-list">
                {design.layers.slice().reverse().map(layer => (
                  <li key={layer.id}><button onClick={() => setSelectedId(layer.id)}>{layer.type === 'image' ? <ImageIcon size={14} /> : <Type size={14} />} <span>{layer.type === 'image' ? t('Image') : layer.text || t('(empty text)')}</span></button></li>
                ))}
              </ol>
              <p className="field-hint">{t('Select a layer on the cover to edit it.')}</p>
            </>
          ) : (
            <>
              <div className="designer-panel-head">
                <h4>{selected.type === 'image' ? t('Image') : t('Text')}</h4>
                <span>
                  <button className="icon-btn icon-btn-sm" onClick={() => reorder(selected.id, 1)} title={t('Bring forward')} aria-label={t('Bring forward')}><ArrowUp size={14} /></button>
                  <button className="icon-btn icon-btn-sm" onClick={() => reorder(selected.id, -1)} title={t('Send backward')} aria-label={t('Send backward')}><ArrowDown size={14} /></button>
                  <button className="icon-btn icon-btn-sm danger-text" onClick={() => remove(selected.id)} title={t('Delete')} aria-label={t('Delete layer')}><Trash2 size={14} /></button>
                </span>
              </div>
              {selected.type === 'text' ? (
                <>
                  <label className="field">
                    <span className="field-label">{t('Text')}</span>
                    <textarea className="input textarea" rows={3} value={selected.text} onChange={e => setLayer(selected.id, { text: e.target.value })} />
                    <span className="field-hint">{t('Use {title}, {author}, {category} to follow the book details.')}</span>
                  </label>
                  <div className="field-row">
                    <label className="field"><span className="field-label">{t('Font')}</span><select className="select" value={selected.font} onChange={e => setLayer(selected.id, { font: e.target.value })}><option value="serif">{t('Serif')}</option><option value="sans">{t('Sans')}</option></select></label>
                    <label className="field"><span className="field-label">{t('Weight')}</span><select className="select" value={selected.weight} onChange={e => setLayer(selected.id, { weight: Number(e.target.value) })}><option value={400}>{t('Regular')}</option><option value={500}>{t('Medium')}</option><option value={600}>{t('Semibold')}</option><option value={700}>{t('Bold')}</option></select></label>
                  </div>
                  <label className="field"><span className="field-label">{t('Size')}</span><input type="range" min="2" max="40" step="0.2" value={selected.size} onChange={e => setLayer(selected.id, { size: Number(e.target.value) })} /></label>
                  <div className="field-row">
                    <label className="field"><span className="field-label">{t('Colour')}</span><input className="input color-input" type="color" value={selected.color} onChange={e => setLayer(selected.id, { color: e.target.value })} /></label>
                    <div className="field"><span className="field-label">{t('Align')}</span>
                      <div className="segmented segmented-sm">{['start', 'center', 'end'].map(a => <button key={a} className={selected.align === a ? 'is-on' : ''} onClick={() => setLayer(selected.id, { align: a })}>{a === 'start' ? t('Left') : a === 'center' ? t('Centre') : t('Right')}</button>)}</div>
                    </div>
                  </div>
                  <div className="inline-form">
                    <label className="check"><input type="checkbox" checked={selected.upper} onChange={e => setLayer(selected.id, { upper: e.target.checked })} /> {t('Capitals')}</label>
                    <label className="check"><input type="checkbox" checked={selected.italic} onChange={e => setLayer(selected.id, { italic: e.target.checked })} /> {t('Italic')}</label>
                  </div>
                </>
              ) : (
                <>
                  <img className="layer-preview" src={selected.url} alt="" />
                  <label className="btn btn-sm">{t('Replace image')}<input hidden type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e => upload(e.target.files?.[0], url => setLayer(selected.id, { url }))} /></label>
                  <label className="field"><span className="field-label">{t('Width')}</span><input type="range" min="4" max="140" step="0.5" value={selected.w} onChange={e => setLayer(selected.id, { w: Number(e.target.value) })} /></label>
                </>
              )}
              <label className="field"><span className="field-label">{t('Opacity')}</span><input type="range" min="0.05" max="1" step="0.05" value={selected.opacity} onChange={e => setLayer(selected.id, { opacity: Number(e.target.value) })} /></label>
              <button className="btn btn-quiet btn-sm" onClick={() => setSelectedId(null)}>{t('Done')}</button>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
