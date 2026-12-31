import React, { useEffect, useRef, useState } from 'react';
import { HERO_FONTS, HERO_FONTS_AR, HERO_SIZE } from '../branding/heroFonts.js';
import { defaultPageSections, EDITABLE_PAGES, PAGE_FIELD_LABELS, pageSections } from '../branding/pages.js';
import { AlertCircle, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Coins, Copy, Eye, EyeOff, Files, Handshake, Image as ImageIcon, KeyRound, LayoutTemplate, LifeBuoy, Paintbrush, PanelBottom, Plus, Shapes, Tags, Trash2, Users } from 'lucide-react';
import { api, enc, uploadFile } from '../app/api.js';
import { COURSE_SOURCES, DEFAULT_HOME, HOME_TARGETS, homeSections, newSection, SECTION_TYPES, VISIBILITY } from '../branding/home.js';
import { DEFAULT_FAQ } from '../branding/support.js';
import { APPEARANCE_AREAS, FOOTER_LINKS, normalizeAppearance, normalizeFooter, SOCIAL_NETWORKS } from '../branding/site.js';
import SiteFooter from '../app/SiteFooter.jsx';
import { CURRENCIES, DEFAULT_CURRENCY, formatMoney } from '../commerce/money.js';
import HomeSections from '../store/HomeSections.jsx';
import { BookCover } from '../ui/common.jsx';
import ExerciseEditor from './ExerciseEditor.jsx';
import { AutoTextarea } from './fields.jsx';
import PartnersSettings from './PartnersSettings.jsx';
import PricingSettings from './PricingSettings.jsx';
import { t } from '../i18n.js';

function TargetSelect({ value, onChange, label, books = [] }) {
  return (
    <select className="select" value={value} onChange={e => onChange(e.target.value)} aria-label={t(label)}>
      {Object.entries(HOME_TARGETS).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}
      {books.length > 0 && <optgroup label={t('A course page')}>{books.map(book => <option key={book.id} value={`book:${book.id}`}>{book.title}</option>)}</optgroup>}
    </select>
  );
}

function ImageField({ label, value, onChange, setError }) {
  const upload = async file => { setError(''); try { const media = await uploadFile(file); if (media) onChange(media.url); } catch (e) { setError(e.message); } };
  return (
    <div className="field">
      <span className="field-label">{t(label)}</span>
      <span className="inline-form">
        {value && <img className="hero-thumb" src={value} alt="" />}
        <label className="btn btn-sm">{value ? t('Replace') : t('Upload')}<input hidden type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {value && <button className="btn btn-sm btn-quiet" onClick={() => onChange('')}>{t('Remove')}</button>}
      </span>
    </div>
  );
}

function ButtonFields({ label, value = {}, onChange, books }) {
  return (
    <div className="field-row">
      <label className="field"><span className="field-label">{t('{label} text', { label: t(label) })} <i>{t('empty = hidden')}</i></span><input className="input" maxLength={60} value={value.label || ''} onChange={e => onChange({ ...value, label: e.target.value })} dir="auto" /></label>
      <label className="field"><span className="field-label">{t('{label} opens', { label: t(label) })}</span><TargetSelect label={t('{label} opens', { label: t(label) })} value={value.target || 'store'} onChange={target => onChange({ ...value, target })} books={books} /></label>
    </div>
  );
}

function Range({ label, value, min, max, step = 1, unit = 'px', onChange, zeroLabel }) {
  return (
    <label className="field range-field">
      <span className="field-label">{t(label)} <i>{value === 0 && zeroLabel ? zeroLabel : `${value}${unit}`}</i></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} />
    </label>
  );
}

function ColorField({ label, value, onChange, fallback = '#ffffff' }) {
  return (
    <label className="field color-field">
      <span className="field-label">{t(label)}</span>
      <span className="inline-form">
        <input className="input color-input" type="color" value={value || fallback} onChange={e => onChange(e.target.value)} />
        {value ? <button className="btn btn-sm btn-quiet" onClick={() => onChange('')}>{t('Default')}</button> : <small className="muted">{t('Theme default')}</small>}
      </span>
    </label>
  );
}

function StyleEditor({ style, onChange, setError, pageBlock = false }) {
  const set = patch => onChange({ ...style, ...patch });
  if (pageBlock) {
    // The page's own content keeps its layout; only what sits behind it and the space around it change.
    return (
      <div className="builder-style">
        <div className="field-row">
          <ColorField label={t('Background colour')} value={style.background} onChange={background => set({ background })} />
          <ColorField label={t('Text colour')} value={style.color} onChange={color => set({ color })} fallback="#26231e" />
        </div>
        <ImageField label={t('Background image')} value={style.backgroundImage} onChange={backgroundImage => set({ backgroundImage })} setError={setError} />
        {style.backgroundImage && <Range label={t('Darken the image')} value={style.overlay} min={0} max={90} unit="%" onChange={overlay => set({ overlay })} />}
        <Range label={t('Extra space above and below')} value={style.paddingY} min={0} max={200} onChange={paddingY => set({ paddingY })} />
      </div>
    );
  }
  return (
    <div className="builder-style">
      <div className="field-row">
        <ColorField label={t('Background colour')} value={style.background} onChange={background => set({ background })} />
        <ColorField label={t('Text colour')} value={style.color} onChange={color => set({ color })} fallback="#26231e" />
        <ColorField label={t('Button and accent colour')} value={style.accent} onChange={accent => set({ accent })} fallback="#2f6690" />
      </div>
      <ImageField label={t('Background image')} value={style.backgroundImage} onChange={backgroundImage => set({ backgroundImage })} setError={setError} />
      {style.backgroundImage && <Range label={t('Darken the image')} value={style.overlay} min={0} max={90} unit="%" onChange={overlay => set({ overlay })} />}
      <div className="field-row">
        <Range label={t('Space above and below')} value={style.paddingY} min={0} max={200} onChange={paddingY => set({ paddingY })} />
        <Range label={t('Content width')} value={style.maxWidth} min={480} max={1600} step={20} onChange={maxWidth => set({ maxWidth })} />
      </div>
      <div className="field-row">
        <Range label={t('Heading size')} value={style.titleSize} min={0} max={96} onChange={titleSize => set({ titleSize })} zeroLabel="default" />
        <Range label={t('Text size')} value={style.textSize} min={0} max={32} onChange={textSize => set({ textSize })} zeroLabel="default" />
        <Range label={t('Rounded corners')} value={style.radius} min={0} max={40} onChange={radius => set({ radius })} />
      </div>
      <div className="field-row">
        <label className="field"><span className="field-label">{t('Alignment')}</span>
          <select className="select" value={style.align} onChange={e => set({ align: e.target.value })}><option value="start">{t('Left (right in Arabic)')}</option><option value="center">{t('Centre')}</option><option value="end">{t('Right (left in Arabic)')}</option></select>
        </label>
        <label className="field"><span className="field-label">{t('Who sees this section')}</span>
          <select className="select" value={style.visibility} onChange={e => set({ visibility: e.target.value })}>{Object.entries(VISIBILITY).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}</select>
        </label>
      </div>
    </div>
  );
}

function ContentEditor({ section, onChange, books, setError, homeDraft, setHome, puzzleKey, pageInfo }) {
  const c = section.content;
  const set = patch => onChange({ ...section, content: { ...c, ...patch } });
  const published = books.filter(book => book.status === 'published');
  switch (section.type) {
    case 'page': {
      const fields = pageInfo?.fields || [];
      return (
        <>
          <p className="field-hint"><b>{t(pageInfo?.name)}</b>{t(': {block}. It always stays on the page; move it with the arrows to put your sections above or below it.', { block: t(pageInfo?.block) })}</p>
          {fields.map(name => (
            <label key={name} className="field"><span className="field-label">{t(PAGE_FIELD_LABELS[name])} <i>{t('leave empty for the original')}</i></span>
              {name === 'subtitle'
                ? <AutoTextarea value={c[name] || ''} onChange={value => set({ [name]: value })} rows={3} />
                : <input className="input" maxLength={160} value={c[name] || ''} onChange={e => set({ [name]: e.target.value })} dir="auto" />}
            </label>
          ))}
          {!fields.length && <p className="field-hint">{t('This page’s own wording isn’t editable here. Add a Hero banner or Text block above it for your own words.')}</p>}
        </>
      );
    }
    case 'hero': {
      const puzzleStep = { id: 'home-puzzle', type: 'exercise', ...homeDraft.puzzle };
      return (
        <>
          <label className="field"><span className="field-label">{t('Headline')}</span><input className="input input-lg" maxLength={160} value={c.title} onChange={e => set({ title: e.target.value })} dir="auto" /></label>
          <label className="field"><span className="field-label">{t('Introduction')}</span><AutoTextarea value={c.subtitle} onChange={subtitle => set({ subtitle })} rows={2} /></label>
          <ButtonFields label={t('Main button')} value={c.primary} onChange={primary => set({ primary })} books={published} />
          <ButtonFields label={t('Second button')} value={c.secondary} onChange={secondary => set({ secondary })} books={published} />
          <label className="check"><input type="checkbox" checked={c.showPuzzle} onChange={e => set({ showPuzzle: e.target.checked })} /> {t('Show the interactive puzzle next to the text')}</label>
          {!c.showPuzzle && <label className="check"><input type="checkbox" checked={c.slider === true} onChange={e => set({ slider: e.target.checked })} /> {t('Show the feature slider instead of the text and buttons (first hero only; the headline stays on the Bots slide)')}</label>}
          <div className="field-row">
            <label className="field"><span className="field-label">{t('Headline font')}</span>
              <select className="select" value={c.headlineFont || 'default'} onChange={e => set({ headlineFont: e.target.value })}>{Object.entries(HERO_FONTS).map(([key, font]) => <option key={key} value={key}>{t(font.name)}</option>)}</select>
            </label>
            <label className="field"><span className="field-label">{t('Arabic headline font')}</span>
              <select className="select" value={c.headlineFontAr || 'default'} onChange={e => set({ headlineFontAr: e.target.value })}>{Object.entries(HERO_FONTS_AR).map(([key, font]) => <option key={key} value={key}>{t(font.name)}</option>)}</select>
            </label>
          </div>
          <Range label={t('Headline size')} value={c.headlineSize || HERO_SIZE.default} min={HERO_SIZE.min} max={HERO_SIZE.max} step={5} unit="%" onChange={headlineSize => set({ headlineSize })} />
          <p className="field-hint">{t('The size scales with the screen, so 100% is the standard size on every device. It changes the headline only.')}</p>
          {!c.showPuzzle && <label className="check"><input type="checkbox" checked={c.imageMotion !== false} onChange={e => set({ imageMotion: e.target.checked })} /> {t('Animate the hero (floating 3D pieces, or a slow drift on your own image)')}</label>}
          {!c.showPuzzle && <p className="field-hint">{t('Without a')} <b>{t('Hero image')}</b>{t(', the first hero shows floating 3D chess pieces. Upload an image there to show it instead.')}</p>}
          {c.showPuzzle && !setHome && <p className="field-hint">{t('The puzzle is shared with the home page; edit it in')} <b>{t('Home page')}</b>.</p>}
          {c.showPuzzle && setHome && (
            <details className="puzzle-settings">
              <summary>{t('Edit the puzzle')} <span className="muted small">{t('(shared by every hero that shows it)')}</span></summary>
              <button className="btn btn-quiet btn-sm" onClick={() => { if (window.confirm(t('Replace the puzzle with the original back-rank mate?'))) setHome({ puzzle: DEFAULT_HOME.puzzle }, true); }}>{t('Restore the original puzzle')}</button>
              <ExerciseEditor key={puzzleKey} step={puzzleStep} onChange={next => setHome({ puzzle: { title: next.title || '', explanation: next.explanation || '', exercise: next.exercise } })} />
            </details>
          )}
        </>
      );
    }
    case 'slider': {
      const slides = c.slides || [];
      const setSlide = (i, patch) => set({ slides: slides.map((slide, j) => (j === i ? { ...slide, ...patch } : slide)) });
      return (
        <>
          <label className="field"><span className="field-label">{t('Heading above the slider')} <i>{t('optional')}</i></span><input className="input" maxLength={160} value={c.title} onChange={e => set({ title: e.target.value })} dir="auto" /></label>
          <div className="field-row">
            <Range label={t('Height')} value={c.height} min={160} max={800} step={10} onChange={height => set({ height })} />
            <Range label={t('Change slide every')} value={c.interval} min={0} max={30} unit=" s" onChange={interval => set({ interval })} zeroLabel="never (manual)" />
          </div>
          {slides.map((slide, i) => (
            <fieldset key={i} className="builder-item">
              <legend>{t('Slide {n}', { n: i + 1 })}</legend>
              <ImageField label={t('Image')} value={slide.image} onChange={image => setSlide(i, { image })} setError={setError} />
              <label className="field"><span className="field-label">{t('Heading')}</span><input className="input" maxLength={160} value={slide.title} onChange={e => setSlide(i, { title: e.target.value })} dir="auto" /></label>
              <label className="field"><span className="field-label">{t('Text')}</span><AutoTextarea value={slide.text} onChange={text => setSlide(i, { text })} rows={2} /></label>
              <ButtonFields label={t('Button')} value={slide.button} onChange={button => setSlide(i, { button })} books={published} />
              <div className="inline-form">
                <button className="icon-btn" disabled={!i} onClick={() => { const next = slides.slice(); [next[i - 1], next[i]] = [next[i], next[i - 1]]; set({ slides: next }); }} aria-label={t('Move slide earlier')}><ArrowUp size={14} /></button>
                <button className="icon-btn" disabled={i === slides.length - 1} onClick={() => { const next = slides.slice(); [next[i + 1], next[i]] = [next[i], next[i + 1]]; set({ slides: next }); }} aria-label={t('Move slide later')}><ArrowDown size={14} /></button>
                <span className="setup-row-spacer" />
                <button className="btn btn-sm btn-quiet danger-text" onClick={() => set({ slides: slides.filter((_, j) => j !== i) })}><Trash2 size={14} /> {t('Remove slide')}</button>
              </div>
            </fieldset>
          ))}
          {slides.length < 12 && <button className="btn btn-sm" onClick={() => set({ slides: [...slides, { image: '', title: '', text: '', button: { label: '', target: 'store' } }] })}><Plus size={14} /> {t('Add a slide')}</button>}
        </>
      );
    }
    case 'courses':
      return (
        <>
          <label className="field"><span className="field-label">{t('Heading')}</span><input className="input" maxLength={160} value={c.title} onChange={e => set({ title: e.target.value })} dir="auto" /></label>
          <label className="field"><span className="field-label">{t('Introduction')} <i>{t('optional')}</i></span><input className="input" maxLength={400} value={c.subtitle} onChange={e => set({ subtitle: e.target.value })} dir="auto" /></label>
          <div className="field-row">
            <label className="field"><span className="field-label">{t('Which courses')}</span><select className="select" value={c.source} onChange={e => set({ source: e.target.value })}>{Object.entries(COURSE_SOURCES).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}</select></label>
            {c.source !== 'latest' && <Range label={t('How many')} value={c.limit} min={1} max={24} unit="" onChange={limit => set({ limit })} />}
          </div>
          {c.source === 'recommended' && <p className="field-hint">{t('Uses the level and interests the visitor chose in “Getting started”. Visitors who have not chosen see your newest courses.')}</p>}
          {c.source === 'category' && <label className="field"><span className="field-label">{t('Category')}</span><select className="select" value={c.category} onChange={e => set({ category: e.target.value })}><option value="">{t('Choose…')}</option>{[...new Set(published.flatMap(book => book.categories || [book.category]))].map(name => <option value={name} key={name}>{t(name)}</option>)}</select></label>}
          {c.source === 'manual' && (
            <div className="field">
              <span className="field-label">{t('Courses, in this order')}</span>
              <div className="pick-books">
                {published.map(book => {
                  const on = c.bookIds.includes(book.id);
                  return <button key={book.id} className={`pick-book ${on ? 'is-on' : ''}`} onClick={() => set({ bookIds: on ? c.bookIds.filter(id => id !== book.id) : [...c.bookIds, book.id] })} aria-pressed={on}><BookCover book={book} size="xs" /><span>{book.title}</span>{on && <b>{c.bookIds.indexOf(book.id) + 1}</b>}</button>;
                })}
              </div>
            </div>
          )}
          <label className="check"><input type="checkbox" checked={c.showAllLink} onChange={e => set({ showAllLink: e.target.checked })} /> {t('Show “Browse all courses”')}</label>
        </>
      );
    case 'events':
      return (
        <>
          <label className="field"><span className="field-label">{t('Heading')}</span><input className="input" maxLength={160} value={c.title} onChange={e => set({ title: e.target.value })} dir="auto" /></label>
          <label className="field"><span className="field-label">{t('Introduction')} <i>{t('optional')}</i></span><input className="input" maxLength={400} value={c.subtitle} onChange={e => set({ subtitle: e.target.value })} dir="auto" /></label>
          <div className="field-row">
            <label className="field"><span className="field-label">{t('Which events')}</span><select className="select" value={c.mode} onChange={e => set({ mode: e.target.value })}><option value="all">{t('All upcoming events')}</option><option value="in_person">{t('Over the board only')}</option><option value="online">{t('Online only')}</option></select></label>
            <Range label={t('How many')} value={c.limit} min={1} max={12} unit="" onChange={limit => set({ limit })} />
          </div>
          <p className="field-hint">{t('Shows the next approved events, soonest first. The section hides itself when there are none.')}</p>
          <label className="check"><input type="checkbox" checked={c.showAllLink} onChange={e => set({ showAllLink: e.target.checked })} /> {t('Show “See all events”')}</label>
        </>
      );
    case 'continue':
      return <p className="muted">{t('Shows the course a signed-in learner opened last, with a Continue button. It is hidden for visitors without a course in progress.')}</p>;
    case 'text':
      return (
        <>
          <label className="field"><span className="field-label">{t('Heading')} <i>{t('optional')}</i></span><input className="input" maxLength={160} value={c.title} onChange={e => set({ title: e.target.value })} dir="auto" /></label>
          <label className="field"><span className="field-label">{t('Text')}</span><AutoTextarea value={c.body} onChange={body => set({ body })} rows={6} serif /><span className="field-hint">{t('Blank line between paragraphs. **bold**, *italic*, “- ” bullets and “#### ” sub-headings work.')}</span></label>
        </>
      );
    case 'image':
      return (
        <>
          <ImageField label={t('Image')} value={c.url} onChange={url => set({ url })} setError={setError} />
          <Range label={t('Width')} value={c.width} min={10} max={100} unit="%" onChange={width => set({ width })} />
          <label className="field"><span className="field-label">{t('Caption')} <i>{t('optional')}</i></span><input className="input" maxLength={300} value={c.caption} onChange={e => set({ caption: e.target.value })} dir="auto" /></label>
          <label className="field"><span className="field-label">{t('Clicking the image opens')}</span>
            <span className="inline-form"><label className="check"><input type="checkbox" checked={Boolean(c.link)} onChange={e => set({ link: e.target.checked ? 'store' : '' })} /> {t('Link')}</label>{c.link && <TargetSelect value={c.link} onChange={link => set({ link })} books={published} label={t('Image link')} />}</span>
          </label>
        </>
      );
    case 'cta':
      return (
        <>
          <label className="field"><span className="field-label">{t('Heading')}</span><input className="input input-lg" maxLength={160} value={c.title} onChange={e => set({ title: e.target.value })} dir="auto" /></label>
          <label className="field"><span className="field-label">{t('Text')}</span><AutoTextarea value={c.body} onChange={body => set({ body })} rows={2} /></label>
          <ButtonFields label={t('Button')} value={c.button} onChange={button => set({ button })} books={published} />
        </>
      );
    case 'features': {
      const items = c.items || [];
      const setItem = (i, patch) => set({ items: items.map((item, j) => (j === i ? { ...item, ...patch } : item)) });
      return (
        <>
          <label className="field"><span className="field-label">{t('Heading')} <i>{t('optional')}</i></span><input className="input" maxLength={160} value={c.title} onChange={e => set({ title: e.target.value })} dir="auto" /></label>
          <Range label={t('Columns')} value={c.columns} min={1} max={4} unit="" onChange={columns => set({ columns })} />
          {items.map((item, i) => (
            <fieldset key={i} className="builder-item">
              <legend>{t('Column {n}', { n: i + 1 })}</legend>
              <div className="field-row">
                <label className="field narrow"><span className="field-label">{t('Icon')} <i>{t('a number or symbol')}</i></span><input className="input" maxLength={4} value={item.icon} onChange={e => setItem(i, { icon: e.target.value })} /></label>
                <label className="field"><span className="field-label">{t('Heading')}</span><input className="input" maxLength={120} value={item.title} onChange={e => setItem(i, { title: e.target.value })} dir="auto" /></label>
              </div>
              <label className="field"><span className="field-label">{t('Text')}</span><AutoTextarea value={item.text} onChange={text => setItem(i, { text })} rows={2} /></label>
              <button className="btn btn-sm btn-quiet danger-text" onClick={() => set({ items: items.filter((_, j) => j !== i) })}><Trash2 size={14} /> {t('Remove column')}</button>
            </fieldset>
          ))}
          {items.length < 8 && <button className="btn btn-sm" onClick={() => set({ items: [...items, { icon: '♞', title: '', text: '' }] })}><Plus size={14} /> {t('Add a column')}</button>}
        </>
      );
    }
    case 'spacer':
      return <Range label={t('Height')} value={c.height} min={0} max={400} onChange={height => set({ height })} />;
    default:
      return null;
  }
}

/** WordPress-style page builder: sections you add, reorder, hide, restyle and preview live. Shared by the home page and Pages. */
function SectionBuilder({ heading, intro, publishLabel, sections, setSections, changed, onPublish, onDiscard, editorProps, previewHome, pageInfo, heroImage, books, user, head }) {
  const [selectedId, setSelectedId] = useState(null);
  const [tab, setTab] = useState('content');
  const [adding, setAdding] = useState('');
  const [error, setError] = useState('');
  const [device, setDevice] = useState('desktop');
  const selected = sections.find(section => section.id === selectedId) || null;
  const labelOf = section => (section.type === 'page' ? t('Page content') : t(SECTION_TYPES[section.type]));
  const update = next => setSections(sections.map(section => (section.id === next.id ? next : section)));
  const move = (index, dir) => { const next = sections.slice(); const target = index + dir; if (target < 0 || target >= next.length) return; [next[index], next[target]] = [next[target], next[index]]; setSections(next); };
  const add = type => {
    const section = newSection(type, sections.length);
    const at = selected ? sections.indexOf(selected) + 1 : sections.length;
    setSections([...sections.slice(0, at), section, ...sections.slice(at)]);
    setSelectedId(section.id); setTab('content'); setAdding('');
  };
  const duplicate = section => {
    const copy = { ...JSON.parse(JSON.stringify(section)), id: `${section.type}-${Date.now().toString(36)}` };
    const at = sections.indexOf(section) + 1;
    setSections([...sections.slice(0, at), copy, ...sections.slice(at)]);
    setSelectedId(copy.id);
  };
  const remove = section => {
    if (!window.confirm(t('Delete the “{section}” section?', { section: labelOf(section) }))) return;
    setSections(sections.filter(item => item.id !== section.id));
    setSelectedId(null);
  };
  const ownedPreview = books.filter(book => book.owned);

  return (
    <section className="panel builder">
      {head}
      <header className="panel-head">
        <div><h3>{heading}</h3><p className="muted small">{intro}</p></div>
        <span className="inline-form">
          {changed && <button className="btn btn-quiet btn-sm" onClick={onDiscard}>{t('Discard changes')}</button>}
          <button className="btn btn-primary" disabled={!changed} onClick={onPublish}>{publishLabel}</button>
        </span>
      </header>
      {error && <p className="field-error">{t(error)}</p>}
      <div className="builder-grid">
        <aside className="builder-outline">
          <ol>
            {sections.map((section, index) => {
              const own = section.type === 'page';
              return (
                <li key={section.id} className={`${selectedId === section.id ? 'is-selected' : ''} ${section.hidden ? 'is-hidden' : ''} ${own ? 'is-page' : ''}`}>
                  <button className="builder-outline-label" onClick={() => setSelectedId(section.id)}>
                    <span className="outline-num">{index + 1}</span>
                    <span><b>{labelOf(section)}</b><small className="muted">{own ? t(pageInfo?.name) : t(section.content.title || section.content.slides?.[0]?.title) || (section.style.visibility !== 'all' ? t(VISIBILITY[section.style.visibility]) : '')}</small></span>
                  </button>
                  <span className="outline-tools">
                    <button className="icon-btn icon-btn-sm" onClick={() => move(index, -1)} disabled={!index} aria-label={t('Move up')}><ArrowUp size={13} /></button>
                    <button className="icon-btn icon-btn-sm" onClick={() => move(index, 1)} disabled={index === sections.length - 1} aria-label={t('Move down')}><ArrowDown size={13} /></button>
                    {!own && <button className="icon-btn icon-btn-sm" onClick={() => update({ ...section, hidden: !section.hidden })} aria-label={section.hidden ? t('Show section') : t('Hide section')} title={section.hidden ? t('Hidden — click to show') : t('Hide')}>{section.hidden ? <EyeOff size={13} /> : <Eye size={13} />}</button>}
                    {!own && <button className="icon-btn icon-btn-sm" onClick={() => duplicate(section)} aria-label={t('Duplicate')}><Copy size={13} /></button>}
                    {!own && <button className="icon-btn icon-btn-sm danger-text" onClick={() => remove(section)} aria-label={t('Delete')}><Trash2 size={13} /></button>}
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="builder-add">
            <select className="select" value={adding} onChange={e => { if (e.target.value) add(e.target.value); }} aria-label={t('Add a section')}>
              <option value="">{t('+ Add a section…')}</option>
              {Object.entries(SECTION_TYPES).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}
            </select>
          </div>
          {selected && (
            <div className="builder-editor">
              <div className="subnav" role="tablist">
                <button role="tab" aria-selected={tab === 'content'} className={tab === 'content' ? 'is-on' : ''} onClick={() => setTab('content')}>{t('Content')}</button>
                <button role="tab" aria-selected={tab === 'style'} className={tab === 'style' ? 'is-on' : ''} onClick={() => setTab('style')}>{t('Style')}</button>
              </div>
              {tab === 'content'
                ? <ContentEditor section={selected} onChange={update} books={books} setError={setError} pageInfo={pageInfo} {...editorProps} />
                : <StyleEditor style={selected.style} onChange={style => update({ ...selected, style })} setError={setError} pageBlock={selected.type === 'page'} />}
            </div>
          )}
        </aside>
        <div className="builder-preview-wrap">
          <div className="segmented segmented-sm" role="radiogroup" aria-label={t('Preview size')}>
            <button className={device === 'desktop' ? 'is-on' : ''} onClick={() => setDevice('desktop')}>{t('Desktop')}</button>
            <button className={device === 'phone' ? 'is-on' : ''} onClick={() => setDevice('phone')}>{t('Phone')}</button>
          </div>
          <div className={`builder-preview is-${device}`}>
            <HomeSections
              home={{ ...previewHome, sections }}
              books={books}
              user={user}
              owned={ownedPreview}
              heroImage={heroImage}
              follow={() => {}}
              continueBook={() => {}}
              renderCard={book => <div key={book.id} className="book-card is-static"><BookCover book={book} /><span className="book-card-body"><b className="book-card-title">{book.title}</b><span className="book-card-author">{book.author}</span></span></div>}
              preview
              pageInfo={pageInfo}
              selectedId={selectedId}
              onSelect={id => { setSelectedId(id); }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function HomeBuilder({ home, homeDraft, setHomeDraft, saveHome, heroImage, books, user }) {
  const [puzzleKey, setPuzzleKey] = useState(0);
  const sections = homeSections(homeDraft);
  const setHome = (patch, resetPuzzle = false) => { setHomeDraft({ ...homeDraft, sections, ...patch }); if (resetPuzzle) setPuzzleKey(k => k + 1); };
  return (
    <SectionBuilder
      heading={t('Home page builder')} publishLabel={t('Publish home page')}
      intro={t('Add sections, drag them in order with the arrows, change their colours and sizes, and see the result live. Click a section in the preview to edit it.')}
      sections={sections} setSections={next => setHomeDraft({ ...homeDraft, sections: next })}
      changed={JSON.stringify(home) !== JSON.stringify(homeDraft)}
      onPublish={saveHome} onDiscard={() => { setHomeDraft(home); setPuzzleKey(k => k + 1); }}
      editorProps={{ homeDraft, setHome, puzzleKey }} previewHome={homeDraft}
      heroImage={heroImage} books={books} user={user}
    />
  );
}

/** Site settings → Pages: a menu of the application's pages; each opens the same builder as the home page. */
function PagesSettings({ pages, savePages, home, heroImage, books, user }) {
  const [open, setOpen] = useState('');
  const [drafts, setDrafts] = useState({});
  const sectionsOf = key => drafts[key] || pageSections(pages, key);
  const changedKey = key => Boolean(drafts[key]) && JSON.stringify(drafts[key]) !== JSON.stringify(pageSections(pages, key));
  const publish = async key => {
    const next = { ...pages, [key]: { sections: drafts[key] } };
    if (await savePages(next)) setDrafts(old => { const copy = { ...old }; delete copy[key]; return copy; });
  };
  const reset = key => {
    if (!window.confirm(t('Remove every section you added to “{name}” and show only its own content?', { name: t(EDITABLE_PAGES[key].name) }))) return;
    setDrafts(old => ({ ...old, [key]: defaultPageSections() }));
  };

  if (!open) {
    return (
      <section className="panel">
        <header className="panel-head"><div><h3>{t('Pages')}</h3><p className="muted small">{t('Every page of the site. Open one to add banners, text, images, course shelves and more above or below its own content, just like the home page.')}</p></div></header>
        <ul className="pages-menu">
          {Object.entries(EDITABLE_PAGES).map(([key, page]) => {
            const count = pageSections(pages, key).length - 1;
            return (
              <li key={key}>
                <button type="button" onClick={() => setOpen(key)}>
                  <span><b>{t(page.name)}</b><small className="muted">{t(page.block)}</small></span>
                  <span className="pages-menu-meta">{changedKey(key) ? t('Unpublished changes') : count ? count === 1 ? t('{count} added section', { count }) : t('{count} added sections', { count }) : t('Original')}</span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }
  const page = EDITABLE_PAGES[open];
  return (
    <SectionBuilder
      key={open}
      head={(
        <div className="pages-back">
          <button className="btn btn-quiet btn-sm" onClick={() => setOpen('')}><ChevronLeft size={15} /> {t('All pages')}</button>
          <button className="btn btn-quiet btn-sm" onClick={() => reset(open)}>{t('Reset to original')}</button>
        </div>
      )}
      heading={t(page.name)} publishLabel={t('Publish page')}
      intro={t('The dashed block is the page’s own content: move it, add sections around it, and change its background and spacing. Click a section in the preview to edit it.')}
      sections={sectionsOf(open)} setSections={next => setDrafts(old => ({ ...old, [open]: next }))}
      changed={changedKey(open)}
      onPublish={() => publish(open)} onDiscard={() => setDrafts(old => { const copy = { ...old }; delete copy[open]; return copy; })}
      editorProps={{ homeDraft: home, setHome: null, puzzleKey: 0 }} previewHome={home}
      pageInfo={page} heroImage={heroImage} books={books} user={user}
    />
  );
}

function HelpSettings({ support, saveSupport }) {
  const [draft, setDraft] = useState(() => ({ email: '', whatsapp: '', hours: '', intro: '', ...support, faq: support?.faq?.length ? support.faq : DEFAULT_FAQ }));
  const set = patch => setDraft(old => ({ ...old, ...patch }));
  const setFaq = (i, patch) => set({ faq: draft.faq.map((item, j) => (j === i ? { ...item, ...patch } : item)) });
  return (
    <section className="panel">
      <header className="panel-head"><div><h3>{t('Help page')}</h3><p className="muted small">{t('How learners can reach you, and answers to common questions. Shown on the Help page, linked in the footer, the account menu and the sign-in page.')}</p></div><button className="btn btn-primary" onClick={() => saveSupport(draft)}>{t('Save help page')}</button></header>
      <div className="field-row">
        <label className="field"><span className="field-label">{t('Support email')}</span><input className="input" type="email" dir="ltr" value={draft.email} onChange={e => set({ email: e.target.value })} /></label>
        <label className="field"><span className="field-label">{t('WhatsApp')} <i>{t('optional')}</i></span><input className="input" dir="ltr" value={draft.whatsapp} onChange={e => set({ whatsapp: e.target.value })} /></label>
        <label className="field"><span className="field-label">{t('When you answer')} <i>{t('optional')}</i></span><input className="input" value={draft.hours} onChange={e => set({ hours: e.target.value })} placeholder={t('Within one working day')} /></label>
      </div>
      <label className="field"><span className="field-label">{t('Introduction')}</span><AutoTextarea value={draft.intro} onChange={intro => set({ intro })} rows={2} /></label>
      <h4>{t('Frequently asked questions')}</h4>
      {draft.faq.map((item, i) => (
        <fieldset key={i} className="builder-item">
          <label className="field"><span className="field-label">{t('Question')}</span><input className="input" value={item.q} maxLength={300} onChange={e => setFaq(i, { q: e.target.value })} dir="auto" /></label>
          <label className="field"><span className="field-label">{t('Answer')}</span><AutoTextarea value={item.a} onChange={a => setFaq(i, { a })} rows={2} /></label>
          <button className="btn btn-sm btn-quiet danger-text" onClick={() => set({ faq: draft.faq.filter((_, j) => j !== i) })}><Trash2 size={14} /> {t('Remove')}</button>
        </fieldset>
      ))}
      <button className="btn btn-sm" onClick={() => set({ faq: [...draft.faq, { q: '', a: '' }] })}><Plus size={14} /> {t('Add a question')}</button>
    </section>
  );
}

/** Backgrounds: the whole application, the top bar, the footer, and every home page section. */
function BackgroundSettings({ appearance, setAppearanceDraft, saveAppearance, home, homeDraft, setHomeDraft, saveHome }) {
  const [draft, setDraft] = useState(() => normalizeAppearance(appearance));
  const [error, setError] = useState('');
  useEffect(() => () => setAppearanceDraft?.(null), []); // stop the live preview when leaving
  const update = next => { setDraft(next); setAppearanceDraft?.(next); };
  const setArea = (area, patch) => update({ ...draft, [area]: { ...draft[area], ...patch } });
  const sections = homeSections(homeDraft);
  const setSectionStyle = (id, patch) => setHomeDraft({ ...homeDraft, sections: sections.map(s => (s.id === id ? { ...s, style: { ...s.style, ...patch } } : s)) });
  const appearanceChanged = JSON.stringify(draft) !== JSON.stringify(normalizeAppearance(appearance));
  const homeChanged = JSON.stringify(home) !== JSON.stringify(homeDraft);
  const save = async () => {
    setError('');
    if (appearanceChanged && !(await saveAppearance(draft))) return;
    if (homeChanged) await saveHome();
  };
  const discard = () => { const original = normalizeAppearance(appearance); setDraft(original); setAppearanceDraft?.(null); if (homeChanged) setHomeDraft(home); };

  const area = (key, cfg) => {
    const value = draft[key];
    const swatch = { backgroundColor: value.background || undefined, backgroundImage: value.backgroundImage ? `url("${value.backgroundImage}")` : undefined };
    return (
      <div key={key} className="bg-area">
        <div className="bg-area-head">
          <div><b>{t(cfg.label)}</b><p className="muted small">{t(cfg.hint)}</p></div>
          <span className="bg-swatch" style={swatch} aria-hidden="true" />
        </div>
        <div className="field-row">
          <ColorField label={t('Background colour')} value={value.background} onChange={background => setArea(key, { background })} fallback="#f4f1ea" />
          {cfg.darkColour && <ColorField label={t('In the dark theme')} value={value.darkBackground} onChange={darkBackground => setArea(key, { darkBackground })} fallback="#1c1b19" />}
          {cfg.text && <ColorField label={t('Text colour')} value={value.color} onChange={color => setArea(key, { color })} fallback="#26231e" />}
        </div>
        {cfg.image && <ImageField label={t('Background image')} value={value.backgroundImage} onChange={backgroundImage => setArea(key, { backgroundImage })} setError={setError} />}
        {cfg.image && value.backgroundImage && (
          <div className="field-row">
            <Range label={key === 'page' ? t('Soften the image so text stays readable') : t('Darken the image')} value={value.veil} min={0} max={95} unit="%" onChange={veil => setArea(key, { veil })} />
            {key === 'page' && <label className="field check-field"><span className="inline-form"><input type="checkbox" checked={value.fixed} onChange={e => setArea(key, { fixed: e.target.checked })} /> {t('Keep the image still while scrolling')}</span></label>}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="panel">
      <header className="panel-head">
        <div><h3>{t('Backgrounds')}</h3><p className="muted small">{t('Colours and images for the whole application, the top bar, the footer, and each home page section. Changes show live on the site behind this page; save to publish them.')}</p></div>
        <span className="inline-form">
          {(appearanceChanged || homeChanged) && <button className="btn btn-quiet btn-sm" onClick={discard}>{t('Discard changes')}</button>}
          <button className="btn btn-primary" disabled={!appearanceChanged && !homeChanged} onClick={save}>{t('Save backgrounds')}</button>
        </span>
      </header>
      {error && <p className="field-error">{t(error)}</p>}
      <div className="bg-areas">
        {Object.entries(APPEARANCE_AREAS).map(([key, cfg]) => area(key, cfg))}
        <div className="bg-area">
          <div className="bg-area-head"><div><b>{t('Home page sections')}</b><p className="muted small">{t('Hero, course shelf and the other sections, in page order. For sizes and text colours, use the Style tab in the Home page builder above.')}</p></div></div>
          {sections.map((section, i) => (
            <fieldset key={section.id} className="builder-item">
              <legend className="small"><b>{i + 1}. {t(SECTION_TYPES[section.type])}</b>{section.content?.title ? <span className="muted"> — {section.content.title}</span> : null}{section.hidden ? <span className="muted"> {t('(hidden)')}</span> : null}</legend>
              <div className="field-row">
                <ColorField label={t('Background colour')} value={section.style.background} onChange={background => setSectionStyle(section.id, { background })} />
                <ImageField label={t('Background image')} value={section.style.backgroundImage} onChange={backgroundImage => setSectionStyle(section.id, { backgroundImage })} setError={setError} />
              </div>
              {section.style.backgroundImage && <Range label={t('Darken the image')} value={section.style.overlay} min={0} max={90} unit="%" onChange={overlay => setSectionStyle(section.id, { overlay })} />}
            </fieldset>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Footer content: description, link columns, contact details and social links, with a live preview. */
function FooterSettings({ footer, saveFooter, brand, support }) {
  const [draft, setDraft] = useState(() => normalizeFooter(footer));
  const [error, setError] = useState('');
  const set = patch => { setDraft(old => ({ ...old, ...patch })); setError(''); };
  const setSocial = (key, url) => set({ socials: { ...draft.socials, [key]: url } });
  const setColumn = (i, patch) => set({ columns: draft.columns.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const toggleLink = (i, link) => { const c = draft.columns[i]; setColumn(i, { links: c.links.includes(link) ? c.links.filter(l => l !== link) : [...c.links, link] }); };
  const changed = JSON.stringify(draft) !== JSON.stringify(normalizeFooter(footer));
  const save = async () => {
    let clean;
    try { clean = normalizeFooter(draft); } catch (e) { setError(e.message); return; }
    if (await saveFooter(clean)) setDraft(clean);
  };
  let preview = draft;
  try { preview = normalizeFooter(draft); } catch { /* show the last valid shape while typing */ }

  return (
    <section className="panel">
      <header className="panel-head">
        <div><h3>{t('Footer')}</h3><p className="muted small">{t('Shown at the bottom of every page: a short description, links, how to contact you, and your social accounts.')}</p></div>
        <span className="inline-form">
          {changed && <button className="btn btn-quiet btn-sm" onClick={() => setDraft(normalizeFooter(footer))}>{t('Discard changes')}</button>}
          <button className="btn btn-primary" disabled={!changed} onClick={save}>{t('Save footer')}</button>
        </span>
      </header>
      {error && <p className="field-error">{t(error)}</p>}
      <label className="field"><span className="field-label">{t('Short description')}</span><AutoTextarea value={draft.about} onChange={about => set({ about })} rows={2} /></label>
      <div className="field-row">
        <label className="field"><span className="field-label">{t('Phone')}</span><input className="input" dir="ltr" value={draft.phone} maxLength={40} onChange={e => set({ phone: e.target.value })} placeholder="0770601798" /></label>
        <label className="field"><span className="field-label">{t('Email')} <i>{support?.email ? t('empty = {email}', { email: support.email }) : t('optional')}</i></span><input className="input" type="email" dir="ltr" value={draft.email} onChange={e => set({ email: e.target.value })} /></label>
        <label className="field"><span className="field-label">{t('Address')} <i>{t('optional')}</i></span><input className="input" value={draft.address} maxLength={200} onChange={e => set({ address: e.target.value })} dir="auto" /></label>
      </div>
      <h4>{t('Social accounts')} <span className="muted small">{t('— leave empty to hide')}</span></h4>
      <div className="field-row field-row-wrap">
        {Object.entries(SOCIAL_NETWORKS).map(([key, net]) => (
          <label key={key} className="field"><span className="field-label">{t(net.label)}</span><input className="input" dir="ltr" type="url" value={draft.socials[key] || ''} onChange={e => setSocial(key, e.target.value)} placeholder="https://" /></label>
        ))}
      </div>
      <h4>{t('Link columns')}</h4>
      <div className="footer-columns">
        {draft.columns.map((column, i) => (
          <fieldset key={i} className="builder-item">
            <label className="field"><span className="field-label">{t('Heading')}</span><input className="input" value={column.title} maxLength={60} onChange={e => setColumn(i, { title: e.target.value })} dir="auto" /></label>
            <div className="footer-links-pick">
              {Object.entries(FOOTER_LINKS).map(([link, name]) => (
                <label key={link}><input type="checkbox" checked={column.links.includes(link)} onChange={() => toggleLink(i, link)} /> {t(name)}</label>
              ))}
            </div>
            <button className="btn btn-sm btn-quiet danger-text" onClick={() => set({ columns: draft.columns.filter((_, j) => j !== i) })}><Trash2 size={14} /> {t('Remove column')}</button>
          </fieldset>
        ))}
      </div>
      {draft.columns.length < 4 && <button className="btn btn-sm" onClick={() => set({ columns: [...draft.columns, { title: 'Links', links: [] }] })}><Plus size={14} /> {t('Add a column')}</button>}
      <label className="field"><span className="field-label">{t('Copyright line')} <i>{t('empty = “© {v} {name}. All rights reserved.”', { v: new Date().getFullYear(), name: brand.name })}</i></span><input className="input" value={draft.copyright} maxLength={200} onChange={e => set({ copyright: e.target.value })} dir="auto" /></label>
      <span className="field-label">{t('Preview')}</span>
      <div className="footer-preview"><SiteFooter footer={preview} brand={brand} support={support} preview /></div>
    </section>
  );
}

/** Store currency: how every price on the site is labelled. Prices themselves are not converted. */
function CurrencySettings({ currency, saveCurrency }) {
  const [draft, setDraft] = useState(currency || DEFAULT_CURRENCY);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (currency) setDraft(currency); }, [currency]);
  const known = CURRENCIES.find(item => item.code === draft.code) || CURRENCIES[0];
  const changed = JSON.stringify(draft) !== JSON.stringify(currency || DEFAULT_CURRENCY);
  const pick = code => { const next = CURRENCIES.find(item => item.code === code); setDraft({ code, symbol: next.symbol, position: next.position }); };
  const save = async () => { setBusy(true); await saveCurrency?.(draft); setBusy(false); };
  return (
    <section className="panel">
      <header className="panel-head">
        <div><h3>{t('Currency')}</h3><p className="muted small">{t('The currency shown next to every price: on the shelf, the course page, the cart, promo codes and orders.')}</p></div>
      </header>
      <div className="currency-grid">
        <div className="stack">
          <label className="field"><span className="field-label">{t('Currency')}</span>
            <select className="select" value={draft.code} onChange={e => pick(e.target.value)}>
              {CURRENCIES.map(item => <option key={item.code} value={item.code}>{item.code} — {item.name}</option>)}
            </select>
          </label>
          <div className="field-row">
            <label className="field"><span className="field-label">{t('Symbol')} <i>{t('as learners see it')}</i></span>
              <input className="input" value={draft.symbol} maxLength={6} onChange={e => setDraft({ ...draft, symbol: e.target.value })} placeholder={known.symbol} dir="auto" />
            </label>
            <div className="field"><span className="field-label">{t('Symbol position')}</span>
              <div className="segmented" role="radiogroup" aria-label={t('Symbol position')}>
                {[['before', 'Before'], ['after', 'After']].map(([value, label]) => (
                  <button key={value} type="button" role="radio" aria-checked={draft.position === value} className={draft.position === value ? 'is-on' : ''} onClick={() => setDraft({ ...draft, position: value })}>{t(label)}</button>
                ))}
              </div>
            </div>
          </div>
        </div>
        <figure className="currency-preview" aria-label={t('Preview')}>
          <figcaption className="eyebrow">{t('Preview')}</figcaption>
          <div className="currency-sample">
            <span className="price"><del>{formatMoney(29.99, draft)}</del> <span className="price-now">{formatMoney(19.99, draft)}</span></span>
            <span className="muted small">{t('Course page, with a discount')}</span>
          </div>
          <div className="currency-sample">
            <b>{formatMoney(49.98, draft)}</b>
            <span className="muted small">{t('Cart total')}</span>
          </div>
        </figure>
      </div>
      <p className="callout"><AlertCircle size={16} /> {t('Changing the currency changes only the label. A course priced 20 stays 20, so update your prices in each book if needed.')}</p>
      <div className="inline-form"><span className="setup-row-spacer" /><button className="btn btn-primary" disabled={!changed || busy || !draft.symbol.trim()} onClick={save}>{busy ? t('Saving…') : t('Save currency')}</button></div>
    </section>
  );
}

const SETTINGS_NAV = [
  { group: 'Site', items: [
    { key: 'home', label: 'Home page', icon: LayoutTemplate },
    { key: 'pages', label: 'Pages', icon: Files },
    { key: 'brand', label: 'Logo and brand', icon: Shapes },
    { key: 'hero', label: 'Hero image', icon: ImageIcon },
    { key: 'backgrounds', label: 'Backgrounds', icon: Paintbrush },
    { key: 'footer', label: 'Footer', icon: PanelBottom },
    { key: 'partners', label: 'Partners', icon: Handshake },
  ] },
  { group: 'Store', items: [{ key: 'pricing', label: 'Pricing', icon: Tags }, { key: 'currency', label: 'Currency', icon: Coins }] },
  { group: 'Support', items: [{ key: 'help', label: 'Help page', icon: LifeBuoy }] },
  { group: 'Accounts', items: [{ key: 'people', label: 'People', icon: Users }] },
];
const SETTINGS_KEYS = SETTINGS_NAV.flatMap(group => group.items.map(item => item.key));
const readSection = () => { try { const v = localStorage.getItem('chessarena-site-section'); return SETTINGS_KEYS.includes(v) ? v : 'home'; } catch { return 'home'; } };

/** Admin-only site settings: a side menu of sections, one shown at a time. */
/** An instructor's share of each sale, in percent, saved with its own button. */
function ShareInput({ value, onSave }) {
  const [share, setShare] = useState(String(value ?? 70));
  useEffect(() => setShare(String(value ?? 70)), [value]);
  return (
    <form className="input-suffix" onSubmit={e => { e.preventDefault(); onSave(share); }}>
      <input className="input input-sm" type="number" min="0" max="100" step="0.01" required value={share} onChange={e => setShare(e.target.value)} aria-label={t('Share of each sale in percent')} />
      <span>%</span>
      <button className="btn btn-sm" disabled={Number(share) === Number(value)}>{t('Save')}</button>
    </form>
  );
}

export default function SiteSettings({ heroDraft, setHeroDraft, saveHero, heroImage, home, homeDraft, setHomeDraft, saveHome, brand, brandDraft, setBrandDraft, saveBrand, adminUsers, updateUserRole, support, saveSupport, appearance, setAppearanceDraft, saveAppearance, footer, saveFooter, currency, saveCurrency, pages = {}, savePages, books = [], user, notify, partnersVisible, setPartnersVisible }) {
  const [error, setError] = useState('');
  const [links, setLinks] = useState({});
  const [section, setSection] = useState(readSection);
  const navRef = useRef(null);
  // On phones the menu is a scrolling row of tabs: keep the open one in view.
  useEffect(() => {
    const nav = navRef.current, on = nav?.querySelector('.is-on');
    if (nav && on && nav.scrollWidth > nav.clientWidth) nav.scrollTo({ left: on.offsetLeft - nav.clientWidth / 2 + on.offsetWidth / 2, behavior: 'smooth' });
  }, [section]);
  const open = key => {
    setSection(key);
    setError('');
    try { localStorage.setItem('chessarena-site-section', key); } catch { /* per-browser convenience only */ }
    document.querySelector('.settings-body')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  const upload = async (file, apply) => {
    setError('');
    try { const media = await uploadFile(file); if (media) apply(media.url); } catch (e) { setError(e.message); }
  };
  const resetLink = async id => {
    try { const data = await api(`/api/admin/users/${enc(id)}/reset-link`, { method: 'POST' }); setLinks(old => ({ ...old, [id]: `${window.location.origin}${data.path}` })); } catch (e) { notify?.(e.message); }
  };
  // Every section stays mounted (hidden when not shown), so unsaved edits survive switching.
  const pane = (key, content) => <div className="settings-pane" hidden={section !== key} key={key}>{content}</div>;

  return (
    <div className="site-settings settings-layout">
      <nav className="settings-nav" aria-label={t('Site settings')} ref={navRef}>
        {SETTINGS_NAV.map(group => (
          <div key={group.group} className="settings-nav-group">
            <span className="settings-nav-label">{t(group.group)}</span>
            <ul>
              {group.items.map(({ key, label, icon: Icon }) => (
                <li key={key}>
                  <button type="button" className={section === key ? 'is-on' : ''} aria-current={section === key ? 'page' : undefined} onClick={() => open(key)}>
                    <Icon size={16} strokeWidth={1.75} aria-hidden="true" /><span>{t(label)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="settings-body">
        {error && <p className="field-error">{t(error)}</p>}

        {pane('pages', <PagesSettings pages={pages} savePages={savePages} home={home} heroImage={heroImage} books={books} user={user} />)}

        {pane('home', <HomeBuilder home={home} homeDraft={homeDraft} setHomeDraft={setHomeDraft} saveHome={saveHome} heroImage={heroImage} books={books} user={user} />)}

        {pane('brand', (
          <section className="panel">
            <header className="panel-head"><div><h3>{t('Logo and brand')}</h3><p className="muted small">{t('Your name, logo and accent colour, shown in the top bar on every page.')}</p></div>
              <span className="brand-sample" style={{ '--sample': brandDraft.primary }}>{brandDraft.logoUrl ? <img src={brandDraft.logoUrl} alt="" /> : <span>♞</span>}<b>{brandDraft.name || brand.name}</b></span>
            </header>
            <div className="inline-form">
              <label className="btn">{brandDraft.logoUrl ? t('Replace logo') : t('Upload logo')}<input hidden type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e => upload(e.target.files?.[0], url => setBrandDraft({ ...brandDraft, logoUrl: url }))} /></label>
              {brandDraft.logoUrl && <button className="btn btn-quiet btn-sm" onClick={() => setBrandDraft({ ...brandDraft, logoUrl: '' })}>{t('Use the knight mark')}</button>}
              <span className="field-hint">{t('A square PNG with a transparent background works best.')}</span>
            </div>
            <div className="field-row">
              <label className="field"><span className="field-label">{t('Platform name')}</span><input className="input" maxLength={60} value={brandDraft.name} onChange={e => setBrandDraft({ ...brandDraft, name: e.target.value })} /></label>
              <label className="field"><span className="field-label">{t('Accent colour')}</span><input className="input color-input" type="color" value={brandDraft.primary} onChange={e => setBrandDraft({ ...brandDraft, primary: e.target.value })} /></label>
              <label className="field"><span className="field-label">{t('Default theme')}</span><select className="select" value={brandDraft.theme || 'dark'} onChange={e => setBrandDraft({ ...brandDraft, theme: e.target.value })}><option value="light">{t('Light')}</option><option value="dark">{t('Dark')}</option></select></label>
            </div>
            <div className="inline-form"><span className="setup-row-spacer" /><button className="btn btn-primary" onClick={saveBrand}>{t('Save logo and brand')}</button></div>
          </section>
        ))}

        {pane('hero', (
          <section className="panel">
            <header className="panel-head"><div><h3>{t('Hero image')}</h3><p className="muted small">{t('The picture beside the headline at the top of the home page. A tall or square image works best (for example 1200 × 1200). Leave it empty to show the floating 3D chess pieces.')}</p></div></header>
            <img className="hero-preview" src={heroDraft || heroImage || '/hero-pieces.svg'} alt={t('Hero image preview')} />
            <div className="inline-form">
              <input className="input" value={heroDraft} onChange={e => setHeroDraft(e.target.value)} placeholder={t('Image URL, or upload')} />
              <label className="btn">{t('Upload')}<input hidden type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e => upload(e.target.files?.[0], setHeroDraft)} /></label>
              {(heroDraft || heroImage) && <button className="btn btn-quiet" onClick={() => setHeroDraft('')}>{t('Use the 3D pieces instead')}</button>}
              <button className="btn btn-primary" onClick={saveHero}>{t('Save')}</button>
            </div>
          </section>
        ))}

        {pane('backgrounds', appearance && <BackgroundSettings appearance={appearance} setAppearanceDraft={setAppearanceDraft} saveAppearance={saveAppearance} home={home} homeDraft={homeDraft} setHomeDraft={setHomeDraft} saveHome={saveHome} />)}

        {pane('footer', footer && <FooterSettings footer={footer} saveFooter={saveFooter} brand={brandDraft} support={support} />)}

        {pane('partners', <PartnersSettings visible={partnersVisible} setVisible={setPartnersVisible} notify={notify} />)}

        {pane('pricing', <PricingSettings notify={notify} />)}

        {pane('currency', <CurrencySettings currency={currency} saveCurrency={saveCurrency} />)}

        {pane('help', <HelpSettings support={support} saveSupport={saveSupport} />)}

        {pane('people', (
          <section className="panel">
            <header className="panel-head"><div><h3>{t('People')}</h3><p className="muted small">{t('Admins manage courses and the site. Instructors write their own books and earn the share you set. Create a one-time password reset link for a learner who is locked out.')}</p></div><span className="muted small">{t('{n} accounts', { n: adminUsers.length })}</span></header>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>{t('Name')}</th><th>{t('Email')}</th><th>{t('Role')}</th><th>{t('Account recovery')}</th></tr></thead>
                <tbody>
                  {adminUsers.map(item => (
                    <tr key={item.id}>
                      <td>{item.name}</td><td className="muted">{item.email}</td>
                      <td><span className="inline-form">
                        <select className="select select-sm" value={item.role} onChange={e => updateUserRole(item.id, e.target.value)}><option value="student">{t('Student')}</option><option value="instructor">{t('Instructor')}</option><option value="admin">{t('Admin')}</option></select>
                        {item.role === 'instructor' && <ShareInput value={item.share} onSave={share => updateUserRole(item.id, { share })} />}
                      </span></td>
                      <td>{links[item.id]
                        ? <span className="reset-link"><input className="input input-sm" readOnly value={links[item.id]} onFocus={e => e.target.select()} dir="ltr" /><small className="muted">{t('48 hours, one use')}</small></span>
                        : <button className="btn btn-sm btn-quiet" onClick={() => resetLink(item.id)}><KeyRound size={13} /> {t('Reset link')}</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
