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
import { t, tn } from '../i18n.js';

const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];
const RATINGS = Array.from({ length: (2600 - 400) / 100 + 1 }, (_, i) => 400 + i * 100);

/** Google Play keeps its own price for each course: says when it is not the website's. Changes nothing. */
function PlayPriceCheck({ productId, price }) {
  const [found, setFound] = useState(null);
  useEffect(() => {
    let live = true;
    setFound(null);
    if (productId && price > 0) api(`/api/admin/play-price?productId=${enc(productId)}`).then(next => live && setFound(next), () => {});
    return () => { live = false; };
  }, [productId]);
  if (!found || !(price > 0)) return null;
  if (found.missing) return <span className="field-error">{t('Google Play has no active product with this ID, so the app cannot sell this course.')}</span>;
  if (!found.known || found.currency !== currentCurrency().code) return null;
  return Math.abs(found.price - price) < 0.005
    ? <span className="field-hint">{t('Google Play has the same price in Jordan: {price}.', { price: formatMoney(found.price) })}</span>
    : <span className="field-error">{t('The prices are different: {play} on Google Play in Jordan and {site} here. Change one of them.', { play: formatMoney(found.price), site: formatMoney(price) })}</span>;
}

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
  const autoName = summary?.opening ? `${summary.opening} Bot` : t('The book\'s bot');
  const setRange = (key, rating) => {
    const next = { ...value, [key]: rating };
    if (next.minRating > next.maxRating) { if (key === 'minRating') next.maxRating = rating; else next.minRating = rating; }
    onChange(next);
  };
  return (
    <div className="field practice-settings">
      <span className="field-label">{t('Practice computer')}</span>
      <label className="check"><input type="checkbox" checked={value.enabled} onChange={e => onChange({ ...value, enabled: e.target.checked })} /> {t('Give this book its own bot, trained on your lessons')}</label>
      <span className="field-hint">{t('The bot plays the moves from your lessons for either side, then plays on at a level the reader picks from your range. Readers can play the whole book against it, and each lesson\'s line right after finishing the lesson. Only people who own the book can play; others see it locked.')}</span>
      {value.enabled && (
        <>
          <label className="field practice-name"><span className="field-label">{t('Bot\'s name')}</span>
            <input className="input" maxLength={40} value={value.name || ''} placeholder={autoName} onChange={e => onChange({ ...value, name: e.target.value })} />
            <span className="field-hint">{t('Leave empty to call it “{autoName}”.', { autoName })}</span>
          </label>
          <div className="practice-range">
            <label className="field"><span className="field-label">{t('Strength from')}</span>
              <select className="select" value={value.minRating} onChange={e => setRange('minRating', Number(e.target.value))}>{RATINGS.map(r => <option key={r} value={r}>{r}</option>)}</select>
            </label>
            <label className="field"><span className="field-label">{t('to')}</span>
              <select className="select" value={value.maxRating} onChange={e => setRange('maxRating', Number(e.target.value))}>{RATINGS.map(r => <option key={r} value={r}>{r}</option>)}</select>
            </label>
            {onTry && <button type="button" className="btn btn-sm" onClick={onTry}>{t('Try it')}</button>}
          </div>
          {summary && (summary.positions
            ? <p className="practice-summary">{t('The bot knows {positions} positions from your lessons', { positions: summary.positions })}{summary.lines ? <>{summary.lines === 1 ? t(', and one lesson has a line readers can play after finishing it') : t(', and {lines} lessons have a line readers can play after finishing it', { lines: summary.lines })}</> : null}.{summary.firstMoves.length ? <> {t('First moves from the start:')} <b dir="ltr">{summary.firstMoves.join(', ')}</b>.</> : ` ${t('None start from the initial position, so the computer uses them only when a game reaches them.')}`}</p>
            : <p className="practice-summary is-empty">{t('Your lessons have no moves yet. Add steps with moves, and the computer learns them automatically.')}</p>)}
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
            <span>{t(item.label)}</span>
          </li>
        ))}
      </ul>
      {readiness.needsWork.length > 0 && onOpenLesson && (
        <ul className="needs-work">
          {readiness.needsWork.slice(0, 8).map(item => (
            <li key={item.id}>
              <button className="link" onClick={() => onOpenLesson(item.id)}>{item.title}</button>
              <span className="muted"> · {item.chapterTitle} · {item.state === 'empty' ? t('empty') : t('needs attention')}</span>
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
        <span className="field-label"><Globe size={13} /> {book.language === 'ar' ? t('Arabic edition') : t('English edition')}</span>
        <p className="callout"><Globe size={16} /> {book.language === 'ar' ? t('This is the Arabic version of “{title}”. Price, discount, level, categories, cover picture and publishing follow that book. Here you edit the translated title, description and lessons.', { title: main.title }) : t('This is the English version of “{title}”. Price, discount, level, categories, cover picture and publishing follow that book. Here you edit the translated title, description and lessons.', { title: main.title })}</p>
        <span className="inline-form"><button className="btn btn-sm" onClick={() => onOpenBook?.(main.id)}><ArrowLeft size={14} className="flip-rtl" /> {t('Back to “{title}”', { title: main.title })}</button></span>
      </div>
    );
  }

  const link = async otherId => {
    setBusy(true);
    try {
      await api(`/api/books/${enc(book.id)}/edition`, { method: 'PUT', body: { otherId } });
      await refreshBooks?.();
      notify?.(otherId ? t('The {otherLanguage} version is now part of this book.', { otherLanguage: t(otherLanguage) }) : t('The {otherLanguage} version was detached. It is a separate book again.', { otherLanguage: t(otherLanguage) }));
    } catch (e) { notify?.(e.message); } finally { setBusy(false); }
  };

  const upload = file => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { notify?.(t('The file is larger than 5 MB.')); return; }
    const reader = new FileReader();
    reader.onerror = () => notify?.(t('The file could not be read.'));
    reader.onload = async () => {
      const text = String(reader.result || '');
      const parsed = parseBookText(text);
      if (parsed.errors.length) { setProblems({ title: parsed.errors.length === 1 ? t('{n} problem in {name}', { n: parsed.errors.length, name: file.name }) : t('{n} problems in {name}', { n: parsed.errors.length, name: file.name }), list: parsed.errors.slice(0, 50) }); return; }
      if (edition && !window.confirm(t('Replace all lessons of the {otherLanguage} version with the content of {name}?', { otherLanguage: t(otherLanguage), name: file.name }))) return;
      setProblems(null);
      setBusy(true);
      try {
        const result = await api(`/api/books/${enc(book.id)}/edition/import`, { method: 'POST', body: { text, language: otherCode } });
        await refreshBooks?.();
        notify?.(result.replaced ? t('The {otherLanguage} version was replaced.', { otherLanguage: t(otherLanguage) }) : t('The {otherLanguage} version was added to this book.', { otherLanguage: t(otherLanguage) }));
      } catch (e) {
        setProblems({ title: e.message, list: [] });
      } finally { setBusy(false); }
    };
    reader.readAsText(file, 'utf-8');
  };

  const lessons = edition?.lessons?.length || 0;
  return (
    <div className="field edition-panel">
      <span className="field-label"><Globe size={13} /> {t('{otherLanguage} version', { otherLanguage: t(otherLanguage) })} <i>{t('optional')}</i></span>
      {edition ? (
        <div className="edition-card">
          <span className="badge">{t(otherLanguage)}</span>
          <span className="edition-card-main"><b dir="auto">{edition.title}</b><small className="muted">{t('{n} chapters · {lessons} lessons', { n: edition.chapterList?.length || 0, lessons })}</small></span>
          <span className="inline-form">
            <button className="btn btn-sm" disabled={busy} onClick={() => onOpenBook?.(edition.id)}>{t('Edit its lessons')}</button>
            {canImport && <button className="btn btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}><FileUp size={14} /> {t('Replace from a file')}</button>}
            <button className="btn btn-quiet btn-sm" disabled={busy} onClick={() => window.confirm(t('Detach the {otherLanguage} version? It becomes a separate book.', { otherLanguage: t(otherLanguage) })) && link(null)}><X size={13} /> {t('Detach')}</button>
          </span>
        </div>
      ) : (
        <div className="stack">
          <span className="inline-form">
            {canImport && <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => fileRef.current?.click()}><FileUp size={14} /> {busy ? t('Uploading…') : t('Upload the {otherLanguage} version (.txt)', { otherLanguage: t(otherLanguage) })}</button>}
            {candidates.length > 0 && (
              <select className="select select-sm" value="" disabled={busy} onChange={e => e.target.value && link(e.target.value)}>
                <option value="">{canImport ? t('…or use a book you already have') : t('Choose your {otherLanguage} book', { otherLanguage: t(otherLanguage) })}</option>
                {candidates.map(other => <option key={other.id} value={other.id}>{other.title}</option>)}
              </select>
            )}
          </span>
        </div>
      )}
      <input ref={fileRef} type="file" hidden accept=".txt,.md,.text,text/plain" onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} />
      {problems && (
        <div className="callout callout-bad edition-problems">
          <b><AlertCircle size={15} /> {t(problems.title)}</b>
          {problems.list.length > 0 && <ul>{problems.list.map((p, i) => <li key={i}>{t('Line {line}: {message}', { line: p.line, message: t(p.message) })}</li>)}</ul>}
        </div>
      )}
      {!canImport && !edition && !candidates.length && <span className="field-hint">{t('To add a {otherLanguage} version, start a new book in {otherLanguage} with “New book”, then choose it here.', { otherLanguage: t(otherLanguage) })}</span>}
      <span className="field-hint">{canImport ? t('Write the translation with the same template. When a learner uses the app in {otherLanguage}, this course opens in {otherLanguage}; buying it once opens both languages. Price, cover and publishing are shared.', { otherLanguage: t(otherLanguage) }) : ` ${t('When a learner uses the app in {otherLanguage}, this course opens in {otherLanguage}; buying it once opens both languages. Price, cover and publishing are shared.', { otherLanguage: t(otherLanguage) })}`}</span>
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
      <span className="field-label">{t('Price ({code})', { code: currentCurrency().code })} <i>{t('0 = free')}</i></span>
      <div className="price-inputs">
        <input className="input" type="number" min="0" step="0.01" value={form.regular} onChange={e => set('regular', e.target.value)} aria-label={t('Regular price')} />
        <select className="select" value={form.discountMode} onChange={e => changeMode(e.target.value)} aria-label={t('Discount')} disabled={!regular && form.discountMode === 'none'}>
          <option value="none">{t('No discount')}</option>
          <option value="percent">{t('Discount by percentage')}</option>
          <option value="price">{t('Discount to a new price')}</option>
        </select>
        {form.discountMode !== 'none' && (
          <span className="price-discount-input">
            <input className={`input ${invalid ? 'is-invalid' : ''}`} type="number" min="0" step={percent ? 1 : 0.01} max={percent ? 100 : undefined}
              value={form.discountValue} onChange={e => set('discountValue', e.target.value)} aria-label={percent ? t('Percentage off') : t('New price')} placeholder={percent ? '20' : '19.99'} />
            <span className="price-unit">{percent ? t('% off') : currentCurrency().symbol}</span>
          </span>
        )}
      </div>
      {form.discountMode !== 'none' && (invalid
        ? <span className="field-error">{percent ? t('Enter a percentage between 1 and 100.') : t('The new price must be lower than the regular price.')}</span>
        : was
          ? <span className="field-hint">{t('Students pay')} <b>{price ? money(price) : t('nothing (free)')}</b> {t('instead of')} <del>{money(was)}</del>{t('. Choose “No discount” to go back to the regular price.')}</span>
          : <span className="field-hint">{t('Enter the discount; the course page then shows the old price crossed out next to the new one.')}</span>)}
    </div>
  );
}

export default function BookSettings({ isCopy = false, brandLogo, isAdmin = false, book, allBooks = [], refreshBooks, onOpenBook, notify, onSaved, onSaveState, onDelete, onViewPage, onTryPractice, onOpenLesson, onPublish, onUnpublish, onCancelReview, fee = null, sendBack = null }) {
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
    if (!value.title) throw new Error(t('A book needs a title.'));
    if (!value.categories.length) throw new Error(t('Choose at least one category.'));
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
            {isCopy ? <span className="badge badge-review">{t('Private copy')}</span> : book.reviewRequested ? <span className="badge badge-review">{t('Waiting for review')}</span> : <StatusBadge status={book.status} />}
            <h3>{isCopy ? t('Your changes to the published book') : book.status === 'published' ? t('This book is live') : book.reviewRequested ? isAdmin ? t('An instructor asks you to publish this book') : t('Waiting for an admin to publish it') : readiness.ready ? isAdmin ? t('Ready to publish') : t('Ready to send for review') : t('Before you publish')}</h3>
            <p className="muted">
              {isCopy ? t('Students still read the published book. Press “Update the book” when your changes are ready.') : book.status === 'published' ? isAdmin ? t('Students can find it in the catalogue. Edits are visible to them as soon as they are saved.') : t('Students can find it in the catalogue. Edits are visible to them as soon as they are saved. To take it down, ask an admin.') : `${tn(readiness.lessonCount, '{n} lesson', '{n} lessons')} · ${t('{steps} steps', { steps: readiness.stepCount })} · ${tn(readiness.exerciseCount, '{n} exercise', '{n} exercises')}. ${isAdmin ? book.instructor ? t('Written by the instructor {instructor}. Only you and they can see this draft.', { instructor: book.instructor }) : t('Only you can see this draft.') : t('Only you and the admins can see this draft.')}`}
            </p>
          </div>
          {isCopy
            ? <button className="btn btn-primary" onClick={onPublish}>{t('Update the book')}</button>
            : book.status === 'published'
            ? isAdmin && <button className="btn" onClick={onUnpublish}>{t('Unpublish')}</button>
            : !isAdmin && book.reviewRequested
              ? <button className="btn" onClick={onCancelReview}>{t('Take back')}</button>
              : <button className="btn btn-primary" onClick={onPublish} disabled={!readiness.ready}>{isAdmin ? t('Publish book') : t('Send for review')}</button>}
        </div>
        {fee}
        {book.status !== 'published' && (!isCopy || !readiness.ready) && <ReadinessList book={live} onOpenLesson={onOpenLesson} />}
        {sendBack}
      </section>

      <div className="settings-grid">
        <div className="settings-form">
          <h3 className="section-title">{t('About this book')}</h3>
          <label className="field">
            <span className="field-label">{t('Title')}</span>
            <input className="input input-lg" value={form.title} onChange={e => set('title', e.target.value)} maxLength={180} />
            {!form.title.trim() && <span className="field-error">{t('A book needs a title.')}</span>}
          </label>
          <label className="field">
            <span className="field-label">{t('Author')}</span>
            <input className="input" value={form.author} onChange={e => set('author', e.target.value)} placeholder={t('As it should appear on the cover')} />
          </label>
          <label className="field">
            <span className="field-label">{t('About the instructor')} <i>{t('optional')}</i></span>
            <AutoTextarea value={form.authorBio} onChange={value => set('authorBio', value.slice(0, 3000))} rows={2} placeholder={t('Titles, experience, and why learners should trust this course. Shown on the course page.')} />
          </label>
          <label className="field">
            <span className="field-label">{t('Description')}</span>
            <AutoTextarea value={form.description} onChange={value => set('description', value)} rows={4} placeholder={t('Who is this book for, and what will they be able to do after reading it?')} />
          </label>
          <label className="field">
            <span className="field-label">{t('What students will learn')} <i>{t('one per line')}</i></span>
            <AutoTextarea value={form.objectives} onChange={value => set('objectives', value)} rows={3} placeholder={t('Recognise when f4 is strongest\nMeet Black’s most common set-ups')} />
          </label>
          <div className="field">
            <span className="field-label">{t('Categories')} <i>{t('choose one or more · the starred one is the main category')}</i></span>
            <div className="chips category-chips">
              {[...new Set([...categories, ...form.categories])].map(name => {
                const on = form.categories.includes(name);
                const main = form.categories[0] === name;
                return (
                  <span key={name} className={`chip chip-split ${on ? 'is-on' : ''}`}>
                    <button type="button" aria-pressed={on} onClick={() => toggleCategory(name)}>{on && <Check size={12} strokeWidth={3} />} {t(name)}</button>
                    {on && <button type="button" className={`chip-star ${main ? 'is-main' : ''}`} onClick={() => makeMain(name)} title={main ? t('Main category') : t('Make this the main category')} aria-label={main ? t('{name} is the main category', { name: t(name) }) : t('Make {name} the main category', { name: t(name) })}><Star size={12} /></button>}
                  </span>
                );
              })}
              {newCategory === null
                ? <button type="button" className="chip" onClick={() => setNewCategory('')}><Plus size={12} /> {t('New category')}</button>
                : (
                  <span className="inline-form">
                    <input className="input input-sm" autoFocus value={newCategory} onChange={e => setNewCategory(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCategory(); } if (e.key === 'Escape') setNewCategory(null); }} placeholder={t('Category name')} maxLength={80} />
                    <button type="button" className="btn btn-sm" onClick={addCategory}>{t('Add')}</button>
                    <button type="button" className="btn btn-sm btn-quiet" onClick={() => setNewCategory(null)}>{t('Cancel')}</button>
                  </span>
                )}
            </div>
          </div>
          <div className="field-row">
            <label className="field">
              <span className="field-label">{t('Level')}</span>
              <select className="select" value={form.level} onChange={e => set('level', e.target.value)}>{LEVELS.map(l => <option value={l} key={l}>{t(l)}</option>)}</select>
            </label>
            <label className="field">
              <span className="field-label">{t('Expected hours to finish')} <i>{hoursLabel || t('optional')}</i></span>
              <input className="input" type="number" min="0" max="1000" step="0.5" value={form.expectedHours} onChange={e => set('expectedHours', e.target.value)} placeholder="e.g. 6" />
            </label>
          </div>
          {!isCopy && <div className="field-row">
            <label className="field">
              <span className="field-label">{t('Language')}</span>
              <select className="select" value={form.language} onChange={e => set('language', e.target.value)}><option value="en">{t('English')}</option><option value="ar">{t('Arabic')}</option></select>
            </label>
          </div>}
          <PriceField form={form} set={set} />
          {isCopy && <span className="field-hint">{t('A new title or price is checked by us first. Everything else is live when you update the book.')}</span>}
          {isAdmin && !book.byInstructor && Number(form.regular) > 0 && (
            <label className="field">
              <span className="field-label">{t('Google Play product ID')} <i>{t('Android app · empty = not sold in the app')}</i></span>
              <input className="input" dir="ltr" maxLength={99} value={form.playProductId} placeholder={`course_${book.id.replace(/[^a-z0-9]+/gi, '_').toLowerCase().slice(0, 40)}`}
                onChange={e => set('playProductId', e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))} />
              <span className="field-hint">{t('Create a one-time product with this ID in the Google Play Console and set its price there. In the app people pay through Google Play; on the website nothing changes. Both language editions use the same product.')}</span>
              <PlayPriceCheck productId={book.playProductId} price={Number(book.price)} />
            </label>
          )}
          {!isCopy && <EditionPanel book={book} allBooks={allBooks} refreshBooks={refreshBooks} notify={notify} onOpenBook={onOpenBook} canImport={isAdmin} />}
          <FreePuzzles book={book} paid={Number(form.regular) > 0} value={form.freePuzzles} onChange={value => set('freePuzzles', value)} />
          <PracticeSettings book={book} value={form.practice} onChange={value => set('practice', value)} onTry={isCopy ? null : onTryPractice} />
          <div className="field">
            <span className="field-label">{t('Cover')}</span>
            <div className="cover-field">
              <button className="cover-field-preview" onClick={() => setDesigning(true)} title={t('Design the cover')}><BookCover book={{ ...book, ...payload, coverImage: '' }} size="sm" /></button>
              <div className="stack-sm">
                <button className="btn btn-sm btn-primary" onClick={() => setDesigning(true)}>{t('Design the cover')}</button>
                <span className="field-hint">{form.coverImage ? t('Drag text, images and your logo on the cover. An uploaded image below is shown instead while it is set.') : t('Drag text, images and your logo on the cover.')}</span>
              </div>
            </div>
            <div className="inline-form">
              <label className="btn btn-sm">{form.coverImage ? t('Replace image') : t('Or upload a finished cover image')}<input type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={e => uploadCover(e.target.files?.[0])} /></label>
              {form.coverImage && <button className="btn btn-quiet btn-sm" onClick={() => { setForm(old => ({ ...old, coverImage: '', coverType: 'image' })); autosave.markDirty(); }}>{t('Use the designed cover')}</button>}
            </div>

            {uploadError && <span className="field-error">{t(uploadError)}</span>}
          </div>
        </div>
        <aside className="settings-preview">
          <span className="field-label">{t('How it appears in the catalogue')}</span>
          <div className="book-card is-static">
            <BookCover book={live} />
            <div className="book-card-body">
              <b className="book-card-title">{live.title || t('Untitled book')}</b>
              <span className="book-card-author">{live.author}</span>
              <span className="book-card-meta">{hoursLabel ? t('{level} · {lessonCount} lessons · {hoursLabel}', { level: t(live.level), lessonCount: readiness.lessonCount, hoursLabel }) : t('{level} · {lessonCount} lessons', { level: t(live.level), lessonCount: readiness.lessonCount })}</span>
              <Price book={live} />
            </div>
          </div>
          <button className="btn btn-quiet btn-sm" onClick={onViewPage}><ExternalLink size={14} /> {t('Open the book page')}</button>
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
          if (isCopy) return <><div><b>{t('Delete the private copy')}</b><p className="muted small">{t('Your changes are lost. The published book stays as it is.')}</p></div><button className="btn danger-text" onClick={onDelete}><Trash2 size={15} /> {t('Delete the copy')}</button></>;
          if (!isAdmin && book.status === 'published') return <div><b>{t('Delete this book')}</b><p className="muted small">{t('This book is published and has learners, so only an admin can delete it.')}</p></div>;
          if (others.length && !isMain) return (<>
            <div><b>{t('Delete the {lang} version', { lang: t(lang) })}</b><p className="muted small">{t('Removes only this translation. The main book stays.')}</p></div>
            <button className="btn danger-text" onClick={onDelete}><Trash2 size={15} /> {t('Delete the {lang} version', { lang: t(lang) })}</button>
          </>);
          return (<>
            <div><b>{t('Delete this book')}</b><p className="muted small">{others.length ? t('Removes every chapter and lesson, in every language. Books that have been sold cannot be deleted.') : t('Removes every chapter and lesson. Books that have been sold cannot be deleted.')}</p></div>
            <button className="btn danger-text" onClick={onDelete}><Trash2 size={15} /> {t('Delete book')}</button>
          </>);
        })()}
      </section>
      {readiness.needsWork.length > 0 && book.status === 'published' && (
        <p className="warn-line"><AlertCircle size={14} /> {t('{n} lesson(s) in this live book are empty or incomplete.', { n: readiness.needsWork.length })}</p>
      )}
    </div>
  );
}
