import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, CircleDot, ExternalLink, Trash2 } from 'lucide-react';
import { api, enc, uploadFile } from '../app/api.js';
import { bookReadiness } from '../courses/steps.js';
import { BookCover, Price, StatusBadge } from '../ui/common.jsx';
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

export default function BookSettings({ brandLogo, book, onSaved, onSaveState, onDelete, onViewPage, onOpenLesson, onPublish, onUnpublish }) {
  const [form, setForm] = useState(() => ({
    title: book.title || '', author: book.author || '', description: book.description || '',
    objectives: (book.objectives || []).join('\n'), category: book.category || 'Openings', level: book.level || 'Beginner',
    language: book.language || 'en', price: Number(book.price) || 0, coverImage: book.coverImage || '', coverType: book.coverType || 'image', coverDesign: book.coverDesign || null,
  }));
  const [designing, setDesigning] = useState(false);
  const [categories, setCategories] = useState(BASE_CATEGORIES);
  const [newCategory, setNewCategory] = useState(null);
  const [uploadError, setUploadError] = useState('');
  useEffect(() => { api('/api/categories').then(list => setCategories(old => [...new Set([...old, ...list])])).catch(() => {}); }, []);

  const payload = useMemo(() => ({
    ...form,
    title: form.title.trim(),
    price: Math.max(0, Number(form.price) || 0),
    objectives: form.objectives.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 20),
  }), [form]);
  const autosave = useAutosave(payload, async value => {
    if (!value.title) throw new Error('A book needs a title.');
    await api(`/api/books/${enc(book.id)}`, { method: 'PATCH', body: value });
    onSaved(value);
  });
  useEffect(() => { onSaveState?.(autosave.status, autosave.error, autosave.flush); }, [autosave.status, autosave.error]);
  const set = (key, value) => { setForm(old => ({ ...old, [key]: value })); autosave.markDirty(); };

  const addCategory = async () => {
    const name = (newCategory || '').trim();
    if (!name) return;
    try {
      const result = await api('/api/categories', { method: 'POST', body: { name } });
      setCategories(old => [...new Set([...old, result.name])]);
      set('category', result.name);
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
          <div className="field-row">
            <label className="field">
              <span className="field-label">Category</span>
              {newCategory === null ? (
                <select className="select" value={form.category} onChange={e => (e.target.value === '__new' ? setNewCategory('') : set('category', e.target.value))}>
                  {[...new Set([...categories, form.category])].map(c => <option key={c}>{c}</option>)}
                  <option value="__new">New category…</option>
                </select>
              ) : (
                <span className="inline-form">
                  <input className="input" autoFocus value={newCategory} onChange={e => setNewCategory(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addCategory(); if (e.key === 'Escape') setNewCategory(null); }} placeholder="Category name" />
                  <button className="btn btn-sm" onClick={addCategory}>Add</button>
                </span>
              )}
            </label>
            <label className="field">
              <span className="field-label">Level</span>
              <select className="select" value={form.level} onChange={e => set('level', e.target.value)}>{LEVELS.map(l => <option key={l}>{l}</option>)}</select>
            </label>
          </div>
          <div className="field-row">
            <label className="field">
              <span className="field-label">Language</span>
              <select className="select" value={form.language} onChange={e => set('language', e.target.value)}><option value="en">English</option><option value="ar">Arabic</option></select>
            </label>
            <label className="field">
              <span className="field-label">Price (USD) <i>0 = free</i></span>
              <input className="input" type="number" min="0" step="0.01" value={form.price} onChange={e => set('price', e.target.value)} />
            </label>
          </div>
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
              <span className="book-card-meta">{live.level} · {readiness.lessonCount} lessons</span>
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
