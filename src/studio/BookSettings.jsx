import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, Check, CircleDot, ExternalLink, FileUp, Globe, Plus, Star, Trash2, X } from 'lucide-react';
import { api, enc, uploadFile } from '../app/api.js';
import { bookReadiness } from '../courses/steps.js';
import { categoriesOf, formatHours } from '../courses/metadata.js';
import { BookCover, Price, StatusBadge } from '../ui/common.jsx';
import { discountOf, pricingFields } from '../commerce/discount.js';
import { AutoTextarea } from './fields.jsx';
import CoverDesigner from './CoverDesigner.jsx';
import { useAutosave } from './useAutosave.js';
import { parseBookText } from '../import/bookText.js';
import FreePuzzles from './FreePuzzles.jsx';
import { editionsOf, mainEdition } from '../courses/editions.js';
import { currentCurrency, formatMoney } from '../commerce/money.js';
import { loadOpenings } from '../bots/openingBook.js';
import { openingFamily } from '../openingbot/identity.jsx';

const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];
const RATINGS = Array.from({ length: (2600 - 400) / 100 + 1 }, (_, i) => 400 + i * 100);

/** The book's practice computer: on or off, and the strength range readers choose from. */
function PracticeSettings({ book, value, onChange, onTry }) {
  const [summary, setSummary] = useState(null);
  useEffect(() => {
    let live = true;
    Promise.all([api(`/api/books/${enc(book.id)}/practice/summary`), loadOpenings()])
      .then(([data, openings]) => { if (live) setSummary({ ...data, opening: openingFamily(data.main, openings) }); })
      .catch(() => { if (live) setSummary(null); });
    return () => { live = false; };
  }, [book.id]);
  const autoName = summary?.opening ? `${summary.opening} Bot` : "The book's bot";
  const setRange = (key, rating) => {
    const next = { ...value, [key]: rating };
    if (next.minRating > next.maxRating) { if (key === 'minRating') next.maxRating = rating; else next.minRating = rating; }
    onChange(next);
  };
  return (
    <div className="field practice-settings">
      <span className="field-label">Practice computer</span>
      <label className="check"><input type="checkbox" checked={value.enabled} onChange={e => onChange({ ...value, enabled: e.target.checked })} /> Give this book its own bot, trained on your lessons</label>
      <span className="field-hint">The bot plays the moves from your lessons for either side, then plays on at a level the reader picks from your range. Readers can play the whole book against it, and each lesson's line right after finishing the lesson. Only people who own the book can play; others see it locked.</span>
      {value.enabled && (
        <>
          <label className="field practice-name"><span className="field-label">Bot's name</span>
            <input className="input" maxLength={40} value={value.name || ''} placeholder={autoName} onChange={e => onChange({ ...value, name: e.target.value })} />
            <span className="field-hint">Leave empty to call it “{autoName}”.</span>
          </label>
          <div className="practice-range">
            <label className="field"><span className="field-label">Strength from</span>
              <select className="select" value={value.minRating} onChange={e => setRange('minRating', Number(e.target.value))}>{RATINGS.map(r => <option key={r} value={r}>{r}</option>)}</select>
            </label>
            <label className="field"><span className="field-label">to</span>
              <select className="select" value={value.maxRating} onChange={e => setRange('maxRating', Number(e.target.value))}>{RATINGS.map(r => <option key={r} value={r}>{r}</option>)}</select>
            </label>
            {onTry && <button type="button" className="btn btn-sm" onClick={onTry}>Try it</button>}
          </div>
          {summary && (summary.positions
            ? <p className="practice-summary">The bot knows {summary.positions} positions from your lessons{summary.lines ? <>, and {summary.lines === 1 ? 'one lesson has a line' : `${summary.lines} lessons have a line`} readers can play after finishing it</> : null}.{summary.firstMoves.length ? <> First moves from the start: <b dir="ltr">{summary.firstMoves.join(', ')}</b>.</> : ' None start from the initial position, so the computer uses them only when a game reaches them.'}</p>
            : <p className="practice-summary is-empty">Your lessons have no moves yet. Add steps with moves, and the computer learns them automatically.</p>)}
        </>
      )}
    </div>
  );
}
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

/**
 * The course in the other language, kept inside this book: upload the translated template file
 * (or link a book you already have). Learners see the edition that matches the app language,
 * and owning the course opens both.
 */
function EditionPanel({ book, allBooks, refreshBooks, notify, onOpenBook, canImport = true }) {
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState(null); // { title, list }
  const fileRef = useRef(null);
  const main = mainEdition(book, allBooks);
  const otherCode = book.language === 'ar' ? 'en' : 'ar';
  const otherLanguage = otherCode === 'ar' ? 'Arabic' : 'English';
  const edition = editionsOf(book, allBooks).find(item => item.id !== book.id && item.language === otherCode);
  const candidates = allBooks.filter(other => other.id !== book.id && other.language !== book.language && !other.editionGroup);

  if (main.id !== book.id) {
    return (
      <div className="field edition-panel">
        <span className="field-label"><Globe size={13} /> {book.language === 'ar' ? 'Arabic' : 'English'} edition</span>
        <p className="callout"><Globe size={16} /> This is the {book.language === 'ar' ? 'Arabic' : 'English'} version of “{main.title}”. Price, discount, level, categories, cover picture and publishing follow that book. Here you edit the translated title, description and lessons.</p>
        <span className="inline-form"><button className="btn btn-sm" onClick={() => onOpenBook?.(main.id)}><ArrowLeft size={14} className="flip-rtl" /> Back to “{main.title}”</button></span>
      </div>
    );
  }

  const link = async otherId => {
    setBusy(true);
    try {
      await api(`/api/books/${enc(book.id)}/edition`, { method: 'PUT', body: { otherId } });
      await refreshBooks?.();
      notify?.(otherId ? `The ${otherLanguage} version is now part of this book.` : `The ${otherLanguage} version was detached. It is a separate book again.`);
    } catch (e) { notify?.(e.message); } finally { setBusy(false); }
  };

  const upload = file => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { notify?.('The file is larger than 5 MB.'); return; }
    const reader = new FileReader();
    reader.onerror = () => notify?.('The file could not be read.');
    reader.onload = async () => {
      const text = String(reader.result || '');
      const parsed = parseBookText(text);
      if (parsed.errors.length) { setProblems({ title: `${parsed.errors.length} problem${parsed.errors.length === 1 ? '' : 's'} in ${file.name}`, list: parsed.errors.slice(0, 50) }); return; }
      if (edition && !window.confirm(`Replace all lessons of the ${otherLanguage} version with the content of ${file.name}?`)) return;
      setProblems(null);
      setBusy(true);
      try {
        const result = await api(`/api/books/${enc(book.id)}/edition/import`, { method: 'POST', body: { text, language: otherCode } });
        await refreshBooks?.();
        notify?.(result.replaced ? `The ${otherLanguage} version was replaced.` : `The ${otherLanguage} version was added to this book.`);
      } catch (e) {
        setProblems({ title: e.message, list: [] });
      } finally { setBusy(false); }
    };
    reader.readAsText(file, 'utf-8');
  };

  const lessons = edition?.lessons?.length || 0;
  return (
    <div className="field edition-panel">
      <span className="field-label"><Globe size={13} /> {otherLanguage} version <i>optional</i></span>
      {edition ? (
        <div className="edition-card">
          <span className="badge">{otherLanguage}</span>
          <span className="edition-card-main"><b dir="auto">{edition.title}</b><small className="muted">{edition.chapterList?.length || 0} chapters · {lessons} lessons</small></span>
          <span className="inline-form">
            <button className="btn btn-sm" disabled={busy} onClick={() => onOpenBook?.(edition.id)}>Edit its lessons</button>
            {canImport && <button className="btn btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}><FileUp size={14} /> Replace from a file</button>}
            <button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => window.confirm(`Detach the ${otherLanguage} version? It becomes a separate book.`) && link(null)}><X size={13} /> Detach</button>
          </span>
        </div>
      ) : (
        <div className="stack">
          <span className="inline-form">
            {canImport && <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => fileRef.current?.click()}><FileUp size={14} /> {busy ? 'Uploading…' : `Upload the ${otherLanguage} version (.txt)`}</button>}
            {candidates.length > 0 && (
              <select className="select select-sm" value="" disabled={busy} onChange={e => e.target.value && link(e.target.value)}>
                <option value="">{canImport ? '…or use a book you already have' : `Choose your ${otherLanguage} book`}</option>
                {candidates.map(other => <option key={other.id} value={other.id}>{other.title}</option>)}
              </select>
            )}
          </span>
        </div>
      )}
      <input ref={fileRef} type="file" hidden accept=".txt,.md,.text,text/plain" onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} />
      {problems && (
        <div className="callout callout-bad edition-problems">
          <b><AlertCircle size={15} /> {problems.title}</b>
          {problems.list.length > 0 && <ul>{problems.list.map((p, i) => <li key={i}>Line {p.line}: {p.message}</li>)}</ul>}
        </div>
      )}
      {!canImport && !edition && !candidates.length && <span className="field-hint">To add a {otherLanguage} version, start a new book in {otherLanguage} with “New book”, then choose it here.</span>}
      <span className="field-hint">{canImport ? 'Write the translation with the same template. ' : ''} When a learner uses the app in {otherLanguage}, this course opens in {otherLanguage}; buying it once opens both languages. Price, cover and publishing are shared.</span>
    </div>
  );
}

const pricingForm = book => { const d = discountOf(book); return { regular: d.regular, discountMode: d.mode, discountValue: d.value }; };
const money = n => formatMoney(n);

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
      <span className="field-label">Price ({currentCurrency().code}) <i>0 = free</i></span>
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
            <span className="price-unit">{percent ? '% off' : currentCurrency().symbol}</span>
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

export default function BookSettings({ brandLogo, isAdmin = false, book, allBooks = [], refreshBooks, onOpenBook, notify, onSaved, onSaveState, onDelete, onViewPage, onTryPractice, onOpenLesson, onPublish, onUnpublish, onCancelReview }) {
  const [form, setForm] = useState(() => ({
    title: book.title || '', author: book.author || '', authorBio: book.authorBio || '', description: book.description || '',
    objectives: (book.objectives || []).join('\n'),
    categories: categoriesOf(book).length ? categoriesOf(book) : ['Openings'],
    expectedHours: book.expectedHours ?? '',
    level: book.level || 'Beginner',
    language: book.language || 'en', ...pricingForm(book), coverImage: book.coverImage || '', coverType: book.coverType || 'image', coverDesign: book.coverDesign || null,
    playProductId: book.playProductId || '',
    freePuzzles: book.freePuzzles || [],
    practice: { enabled: book.practice?.enabled === true, minRating: book.practice?.minRating || 1000, maxRating: book.practice?.maxRating || 1200, name: book.practice?.name || '' },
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
    const { category, regular, discountMode, discountValue, playProductId, ...changes } = value;
    if (isAdmin) changes.playProductId = playProductId;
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
            {book.reviewRequested ? <span className="badge badge-review">Waiting for review</span> : <StatusBadge status={book.status} />}
            <h3>{book.status === 'published' ? 'This book is live' : book.reviewRequested ? (isAdmin ? 'An instructor asks you to publish this book' : 'Waiting for an admin to publish it') : readiness.ready ? (isAdmin ? 'Ready to publish' : 'Ready to send for review') : 'Before you publish'}</h3>
            <p className="muted">
              {book.status === 'published'
                ? `Students can find it in the catalogue. Edits are visible to them as soon as they are saved.${isAdmin ? '' : ' To take it down, ask an admin.'}`
                : `${readiness.lessonCount} lesson${readiness.lessonCount === 1 ? '' : 's'} · ${readiness.stepCount} steps · ${readiness.exerciseCount} exercise${readiness.exerciseCount === 1 ? '' : 's'}. ${isAdmin ? (book.instructor ? `Written by the instructor ${book.instructor}. Only you and they can see this draft.` : 'Only you can see this draft.') : 'Only you and the admins can see this draft.'}`}
            </p>
          </div>
          {book.status === 'published'
            ? isAdmin && <button className="btn" onClick={onUnpublish}>Unpublish</button>
            : !isAdmin && book.reviewRequested
              ? <button className="btn" onClick={onCancelReview}>Take back</button>
              : <button className="btn btn-primary" onClick={onPublish} disabled={!readiness.ready}>{isAdmin ? 'Publish book' : 'Send for review'}</button>}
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
            <span className="field-label">About the instructor <i>optional</i></span>
            <AutoTextarea value={form.authorBio} onChange={value => set('authorBio', value.slice(0, 3000))} rows={2} placeholder="Titles, experience, and why learners should trust this course. Shown on the course page." />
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
          {isAdmin && Number(form.regular) > 0 && (
            <label className="field">
              <span className="field-label">Google Play product ID <i>Android app · empty = not sold in the app</i></span>
              <input className="input" dir="ltr" maxLength={99} value={form.playProductId} placeholder={`course_${book.id.replace(/[^a-z0-9]+/gi, '_').toLowerCase().slice(0, 40)}`}
                onChange={e => set('playProductId', e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))} />
              <span className="field-hint">Create a one-time product with this ID in the Google Play Console and set its price there. In the app people pay through Google Play; on the website nothing changes. Both language editions use the same product.</span>
            </label>
          )}
          <EditionPanel book={book} allBooks={allBooks} refreshBooks={refreshBooks} notify={notify} onOpenBook={onOpenBook} canImport={isAdmin} />
          <FreePuzzles book={book} paid={Number(form.regular) > 0} value={form.freePuzzles} onChange={value => set('freePuzzles', value)} />
          <PracticeSettings book={book} value={form.practice} onChange={value => set('practice', value)} onTry={onTryPractice} />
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
        {(() => {
          const others = editionsOf(book, allBooks).filter(item => item.id !== book.id);
          const isMain = mainEdition(book, allBooks).id === book.id;
          const lang = book.language === 'ar' ? 'Arabic' : 'English';
          if (!isAdmin && book.status === 'published') return <div><b>Delete this book</b><p className="muted small">This book is published and has learners, so only an admin can delete it.</p></div>;
          if (others.length && !isMain) return (<>
            <div><b>Delete the {lang} version</b><p className="muted small">Removes only this translation. The main book stays.</p></div>
            <button className="btn danger-text" onClick={onDelete}><Trash2 size={15} /> Delete the {lang} version</button>
          </>);
          return (<>
            <div><b>Delete this book</b><p className="muted small">Removes every chapter and lesson{others.length ? ', in every language' : ''}. Books that have been sold cannot be deleted.</p></div>
            <button className="btn danger-text" onClick={onDelete}><Trash2 size={15} /> Delete book</button>
          </>);
        })()}
      </section>
      {readiness.needsWork.length > 0 && book.status === 'published' && (
        <p className="warn-line"><AlertCircle size={14} /> {readiness.needsWork.length} lesson(s) in this live book are empty or incomplete.</p>
      )}
    </div>
  );
}
