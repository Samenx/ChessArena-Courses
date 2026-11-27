import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, CircleDot, ExternalLink, Globe, Plus, Star, Trash2, X } from 'lucide-react';
import { api, enc, uploadFile } from '../app/api.js';
import { bookReadiness } from '../courses/steps.js';
import { categoriesOf, formatHours } from '../courses/metadata.js';
import { BookCover, Price, StatusBadge } from '../ui/common.jsx';
import { discountOf, pricingFields } from '../commerce/discount.js';
import { AutoTextarea } from './fields.jsx';
import CoverDesigner from './CoverDesigner.jsx';
import { useAutosave } from './useAutosave.js';

const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];
const BASE_CATEGORIES = ['Openings', 'Middlegame', 'Tactics', 'Strategy', 'Endgames'];

export function ReadinessList({ book, onOpenLesson, compact = false }) {
  const readiness = bookReadiness(book);
  return (
    <div className={`readiness ${compact ? 'readiness-compact' : ''}`}>
      <ul className="checklist">
        {readiness.items.map(item => (
          <li key={item.key} className={item.done ? 'is-done' : ''}>
            {item.done ? <Check size={15} strokeWidth={3} /> : <CircleDot size={15} />}
            <span>{item.label}</span>
          </li>
        ))}
      </ul>
      {readiness.needsWork.length > 0 && onOpenLesson && (
        <ul className="needs-work">
          {readiness.needsWork.slice(0, 8).map(item => (
            <li key={item.id}>
              <button className="link" onClick={() => onOpenLesson(item.id)}>{item.title}</button>
              <span className="muted"> · {item.chapterTitle} · {item.state === 'empty' ? 'empty' : 'needs attention'}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Link this book with its translation, so one purchase opens both languages. */
function EditionLink({ book, allBooks, refreshBooks, notify }) {
  const [busy, setBusy] = useState(false);
  const linked = book.editions || [];
  const otherLanguage = book.language === 'ar' ? 'English' : 'Arabic';
  const candidates = allBooks.filter(other => other.id !== book.id && other.language !== book.language
    && !(other.editions || []).some(item => item.language === book.language));
  const link = async otherId => {
    setBusy(true);
    try {
      await api(`/api/books/${enc(book.id)}/edition`, { method: 'PUT', body: { otherId } });
      await refreshBooks?.();
      notify?.(otherId ? 'The two editions are linked.' : 'The edition link was removed.');
    } catch (e) { notify?.(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="field">
      <span className="field-label"><Globe size={13} /> {otherLanguage} edition <i>optional</i></span>
      {linked.length > 0 ? (
        <ul className="edition-list">
          {linked.map(item => (
            <li key={item.id}>
              <span className="badge">{item.language === 'ar' ? 'Arabic' : 'English'}</span>
              <span>{item.title}</span>
              <button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => link(null)}><X size={13} /> Unlink</button>
            </li>
          ))}
        </ul>
      ) : (
        <select className="select" value="" disabled={busy || !candidates.length} onChange={e => e.target.value && link(e.target.value)}>
          <option value="">{candidates.length ? `Link the ${otherLanguage} version of this book…` : `No ${otherLanguage} book to link yet`}</option>
          {candidates.map(other => <option key={other.id} value={other.id}>{other.title}</option>)}
        </select>
      )}
      <span className="field-hint">Learners who own one edition can read both, and the book page offers a language switch. You can also import both files at once.</span>
    </div>
  );
}

const pricingForm = book => { const d = discountOf(book); return { regular: d.regular, discountMode: d.mode, discountValue: d.value }; };
const money = n => `$${n.toFixed(2)}`;

/** Regular price plus an optional discount, given as a new price or a percentage. */
function PriceField({ form, set }) {
  const { price, was } = pricingFields(form.regular, form.discountMode, form.discountValue);
  const regular = Math.max(0, Number(form.regular) || 0);
  const value = Number(form.discountValue);
  const percent = form.discountMode === 'percent';
  const invalid = form.discountMode === 'none' || form.discountValue === '' ? false
    : percent ? value <= 0 || value > 100 : value < 0 || value >= regular;
  const changeMode = mode => {
    // Carry the current discount over when switching between "new price" and "percentage".
    if (mode === 'price') set('discountValue', was ? price : '');
    else if (mode === 'percent') set('discountValue', was ? Math.round((1 - price / was) * 100) : '');
    else set('discountValue', '');
    set('discountMode', mode);
  };
  return (
    <div className="field price-field">
      <span className="field-label">Price (USD) <i>0 = free</i></span>
      <div className="price-inputs">
        <input className="input" type="number" min="0" step="0.01" value={form.regular} onChange={e => set('regular', e.target.value)} aria-label="Regular price" />
        <select className="select" value={form.discountMode} onChange={e => changeMode(e.target.value)} aria-label="Discount" disabled={!regular && form.discountMode === 'none'}>
          <option value="none">No discount</option>
          <option value="percent">Discount by percentage</option>
          <option value="price">Discount to a new price</option>
        </select>
        {form.discountMode !== 'none' && (
          <span className="price-discount-input">
            <input className={`input ${invalid ? 'is-invalid' : ''}`} type="number" min="0" step={percent ? 1 : 0.01} max={percent ? 100 : undefined}
              value={form.discountValue} onChange={e => set('discountValue', e.target.value)} aria-label={percent ? 'Percentage off' : 'New price'} placeholder={percent ? '20' : '19.99'} />
            <span className="price-unit">{percent ? '% off' : 'USD'}</span>
          </span>
        )}
      </div>
      {form.discountMode !== 'none' && (invalid
        ? <span className="field-error">{percent ? 'Enter a percentage between 1 and 100.' : 'The new price must be lower than the regular price.'}</span>
        : was
          ? <span className="field-hint">Students pay <b>{price ? money(price) : 'nothing (free)'}</b> instead of <del>{money(was)}</del>. Choose “No discount” to go back to the regular price.</span>
          : <span className="field-hint">Enter the discount; the course page then shows the old price crossed out next to the new one.</span>)}
    </div>
  );
}

export default function BookSettings({ brandLogo, book, allBooks = [], refreshBooks, notify, onSaved, onSaveState, onDelete, onViewPage, onOpenLesson, onPublish, onUnpublish }) {
  const [form, setForm] = useState(() => ({
    title: book.title || '', author: book.author || '', description: book.description || '',
    objectives: (book.objectives || []).join('\n'),
    categories: categoriesOf(book).length ? categoriesOf(book) : ['Openings'],
    expectedHours: book.expectedHours ?? '',
    level: book.level || 'Beginner',
    language: book.language || 'en', ...pricingForm(book), coverImage: book.coverImage || '', coverType: book.coverType || 'image', coverDesign: book.coverDesign || null,
  }));
  const [designing, setDesigning] = useState(false);
  const [categories, setCategories] = useState(BASE_CATEGORIES);
  const [newCategory, setNewCategory] = useState(null);
  const [uploadError, setUploadError] = useState('');
  useEffect(() => { api('/api/categories').then(list => setCategories(old => [...new Set([...old, ...list])])).catch(() => {}); }, []);

  const payload = useMemo(() => ({
    ...form,
    title: form.title.trim(),
    ...pricingFields(form.regular, form.discountMode, form.discountValue),
    objectives: form.objectives.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 20),
    category: form.categories[0] || 'Openings',
    expectedHours: form.expectedHours === '' || form.expectedHours === null ? null : Math.max(0, Number(form.expectedHours) || 0),
  }), [form]);
  const autosave = useAutosave(payload, async value => {
    if (!value.title) throw new Error('A book needs a title.');
    if (!value.categories.length) throw new Error('Choose at least one category.');
    const { category, regular, discountMode, discountValue, ...changes } = value;
    await api(`/api/books/${enc(book.id)}`, { method: 'PATCH', body: changes });
    onSaved(value);
  });
  useEffect(() => { onSaveState?.(autosave.status, autosave.error, autosave.flush); }, [autosave.status, autosave.error]);
  const set = (key, value) => { setForm(old => ({ ...old, [key]: value })); autosave.markDirty(); };
  const toggleCategory = name => {
    const has = form.categories.includes(name);
    if (has && form.categories.length === 1) return; // keep at least one
    set('categories', has ? form.categories.filter(c => c !== name) : [...form.categories, name]);
  };
  const makeMain = name => set('categories', [name, ...form.categories.filter(c => c !== name)]);

  const addCategory = async () => {
    const name = (newCategory || '').trim();
    if (!name) return;
    try {
      const result = await api('/api/categories', { method: 'POST', body: { name } });
      setCategories(old => [...new Set([...old, result.name])]);
      if (!form.categories.includes(result.name)) set('categories', [...form.categories, result.name]);
      setNewCategory(null);
    } catch (e) { setUploadError(e.message); }
  };
  const uploadCover = async file => {
    setUploadError('');
    try {
      const media = await uploadFile(file);
      if (media) { setForm(old => ({ ...old, coverImage: media.url, coverType: media.mediaType })); autosave.markDirty(); }
    } catch (e) { setUploadError(e.message); }
  };

  const live = { ...book, ...payload };
  const readiness = bookReadiness(live);
  const hoursLabel = formatHours(payload.expectedHours);
  return (
    <div className="book-settings">
      <section className={`publish-box ${book.status === 'published' ? 'is-live' : ''}`}>
        <div className="publish-box-head">
          <div>
            <StatusBadge status={book.status} />
            <h3>{book.status === 'published' ? 'This book is live' : readiness.ready ? 'Ready to publish' : 'Before you publish'}</h3>
            <p className="muted">
              {book.status === 'published'
                ? 'Students can find it in the catalogue. Edits are visible to them as soon as they are saved.'
                : `${readiness.lessonCount} lesson${readiness.lessonCount === 1 ? '' : 's'} · ${readiness.stepCount} steps · ${readiness.exerciseCount} exercise${readiness.exerciseCount === 1 ? '' : 's'}. Only you can see this draft.`}
            </p>
          </div>
          {book.status === 'published'
            ? <button className="btn" onClick={onUnpublish}>Unpublish</button>
            : <button className="btn btn-primary" onClick={onPublish} disabled={!readiness.ready}>Publish book</button>}
        </div>
        {book.status !== 'published' && <ReadinessList book={live} onOpenLesson={onOpenLesson} />}
      </section>

      <div className="settings-grid">
        <div className="settings-form">
          <h3 className="section-title">About this book</h3>
          <label className="field">
            <span className="field-label">Title</span>
            <input className="input input-lg" value={form.title} onChange={e => set('title', e.target.value)} maxLength={180} />
            {!form.title.trim() && <span className="field-error">A book needs a title.</span>}
          </label>
          <label className="field">
            <span className="field-label">Author</span>
            <input className="input" value={form.author} onChange={e => set('author', e.target.value)} placeholder="As it should appear on the cover" />
          </label>
          <label className="field">
            <span className="field-label">Description</span>
            <AutoTextarea value={form.description} onChange={value => set('description', value)} rows={4} placeholder="Who is this book for, and what will they be able to do after reading it?" />
          </label>
          <label className="field">
            <span className="field-label">What students will learn <i>one per line</i></span>
            <AutoTextarea value={form.objectives} onChange={value => set('objectives', value)} rows={3} placeholder={'Recognise when f4 is strongest\nMeet Black’s most common set-ups'} />
          </label>
          <div className="field">
            <span className="field-label">Categories <i>choose one or more · the starred one is the main category</i></span>
            <div className="chips category-chips">
              {[...new Set([...categories, ...form.categories])].map(name => {
                const on = form.categories.includes(name);
                const main = form.categories[0] === name;
                return (
                  <span key={name} className={`chip chip-split ${on ? 'is-on' : ''}`}>
                    <button type="button" aria-pressed={on} onClick={() => toggleCategory(name)}>{on && <Check size={12} strokeWidth={3} />} {name}</button>
                    {on && <button type="button" className={`chip-star ${main ? 'is-main' : ''}`} onClick={() => makeMain(name)} title={main ? 'Main category' : 'Make this the main category'} aria-label={main ? `${name} is the main category` : `Make ${name} the main category`}><Star size={12} /></button>}
                  </span>
                );
              })}
              {newCategory === null
                ? <button type="button" className="chip" onClick={() => setNewCategory('')}><Plus size={12} /> New category</button>
                : (
                  <span className="inline-form">
                    <input className="input input-sm" autoFocus value={newCategory} onChange={e => setNewCategory(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCategory(); } if (e.key === 'Escape') setNewCategory(null); }} placeholder="Category name" maxLength={80} />
                    <button type="button" className="btn btn-sm" onClick={addCategory}>Add</button>
                    <button type="button" className="btn btn-sm btn-quiet" onClick={() => setNewCategory(null)}>Cancel</button>
                  </span>
                )}
            </div>
          </div>
          <div className="field-row">
            <label className="field">
              <span className="field-label">Level</span>
              <select className="select" value={form.level} onChange={e => set('level', e.target.value)}>{LEVELS.map(l => <option key={l}>{l}</option>)}</select>
            </label>
            <label className="field">
              <span className="field-label">Expected hours to finish <i>{hoursLabel || 'optional'}</i></span>
              <input className="input" type="number" min="0" max="1000" step="0.5" value={form.expectedHours} onChange={e => set('expectedHours', e.target.value)} placeholder="e.g. 6" />
            </label>
          </div>
          <div className="field-row">
            <label className="field">
              <span className="field-label">Language</span>
              <select className="select" value={form.language} onChange={e => set('language', e.target.value)}><option value="en">English</option><option value="ar">Arabic</option></select>
            </label>
          </div>
          <PriceField form={form} set={set} />
          <EditionLink book={book} allBooks={allBooks} refreshBooks={refreshBooks} notify={notify} />
          <div className="field">
            <span className="field-label">Cover</span>
            <div className="cover-field">
              <button className="cover-field-preview" onClick={() => setDesigning(true)} title="Design the cover"><BookCover book={{ ...book, ...payload, coverImage: '' }} size="sm" /></button>
              <div className="stack-sm">
                <button className="btn btn-sm btn-primary" onClick={() => setDesigning(true)}>Design the cover</button>
                <span className="field-hint">Drag text, images and your logo on the cover.{form.coverImage ? ' An uploaded image below is shown instead while it is set.' : ''}</span>
              </div>
            </div>
            <div className="inline-form">
              <label className="btn btn-sm">{form.coverImage ? 'Replace image' : 'Or upload a finished cover image'}<input type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={e => uploadCover(e.target.files?.[0])} /></label>
              {form.coverImage && <button className="btn btn-quiet btn-sm" onClick={() => { setForm(old => ({ ...old, coverImage: '', coverType: 'image' })); autosave.markDirty(); }}>Use the designed cover</button>}
            </div>

            {uploadError && <span className="field-error">{uploadError}</span>}
          </div>
        </div>
        <aside className="settings-preview">
          <span className="field-label">How it appears in the catalogue</span>
          <div className="book-card is-static">
            <BookCover book={live} />
            <div className="book-card-body">
              <b className="book-card-title">{live.title || 'Untitled book'}</b>
              <span className="book-card-author">{live.author}</span>
              <span className="book-card-meta">{live.level} · {readiness.lessonCount} lessons{hoursLabel ? ` · ${hoursLabel}` : ''}</span>
              <Price book={live} />
            </div>
          </div>
          <button className="btn btn-quiet btn-sm" onClick={onViewPage}><ExternalLink size={14} /> Open the book page</button>
        </aside>
      </div>

      {designing && (
        <CoverDesigner
          book={{ ...book, ...payload }}
          brandLogo={brandLogo}
          onClose={() => setDesigning(false)}
          onSave={design => { setForm(old => ({ ...old, coverDesign: design, coverImage: '', coverType: 'image' })); autosave.markDirty(); setDesigning(false); }}
        />
      )}
      <section className="danger-zone">
        <div><b>Delete this book</b><p className="muted small">Removes every chapter and lesson. Books that have been sold cannot be deleted.</p></div>
        <button className="btn danger-text" onClick={onDelete}><Trash2 size={15} /> Delete book</button>
      </section>
      {readiness.needsWork.length > 0 && book.status === 'published' && (
        <p className="warn-line"><AlertCircle size={14} /> {readiness.needsWork.length} lesson(s) in this live book are empty or incomplete.</p>
      )}
    </div>
  );
}
