import React, { useEffect, useMemo, useState } from 'react';
import { heroHeadlineStyle } from '../branding/heroFonts.js';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { homeSections } from '../branding/home.js';
import { categoriesOf } from '../courses/metadata.js';
import { recommendBooks } from '../courses/recommend.js';
import { t, tDeep } from '../i18n.js';
import ExerciseStep from '../reader/ExerciseStep.jsx';
import Prose, { InlineText } from '../ui/Prose.jsx';
import { BookCover, EmptyState, Progress } from '../ui/common.jsx';
import HeroShow from './HeroSlider.jsx';
import HeroStage from './HeroStage.jsx';
import { api } from '../app/api.js';
import { inAppClick } from '../app/Nav.jsx';
import { pathFor } from '../app/routes.js';
import EventCard from '../events/EventCard.jsx';

/** CSS variables and spacing for one section, from its style settings. */
export function sectionStyle(style = {}, fallbackImage = '') {
  const image = style.backgroundImage || fallbackImage;
  const css = {
    paddingBlock: `${style.paddingY ?? 48}px`,
    textAlign: style.align || 'start',
    '--hs-max': `${style.maxWidth || 1180}px`,
    '--hs-radius': `${style.radius ?? 8}px`,
  };
  if (style.background) css['--hs-bg'] = style.background;
  if (style.color) css['--hs-color'] = style.color;
  if (style.accent) { css['--accent'] = style.accent; css['--brand'] = style.accent; }
  if (style.titleSize) css['--hs-title'] = `${style.titleSize}px`;
  if (style.textSize) css['--hs-text'] = `${style.textSize}px`;
  if (image) {
    const overlay = (style.overlay || 0) / 100;
    css.backgroundImage = `linear-gradient(rgba(0,0,0,${overlay}), rgba(0,0,0,${overlay})), url("${image}")`;
    css.backgroundSize = 'cover';
    css.backgroundPosition = 'center';
  }
  return css;
}

function ActionButton({ button, follow, primary = false, large = true }) {
  if (!button?.label) return null;
  return <button className={`btn ${primary ? 'btn-primary' : ''} ${large ? 'btn-lg' : ''}`} onClick={() => follow(button.target)}>{button.label}</button>;
}

function Slider({ content, follow }) {
  const slides = content.slides.filter(slide => slide.image || slide.title || slide.text);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!content.interval || slides.length < 2 || paused) return undefined;
    const id = setInterval(() => setIndex(i => (i + 1) % slides.length), content.interval * 1000);
    return () => clearInterval(id);
  }, [content.interval, slides.length, paused]);
  if (!slides.length) return null;
  const go = next => setIndex((next + slides.length) % slides.length);
  return (
    <div className="hs-slider" style={{ height: `${content.height}px` }} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} aria-roledescription="carousel">
      {slides.map((slide, i) => (
        <div key={i} className={`hs-slide ${i === index ? 'is-on' : ''}`} aria-hidden={i !== index} style={slide.image ? { backgroundImage: `linear-gradient(90deg, rgba(0,0,0,.55), rgba(0,0,0,.05)), url("${slide.image}")` } : undefined}>
          <div className="hs-slide-copy">
            {slide.title && <h2 dir="auto"><InlineText text={slide.title} /></h2>}
            {slide.text && <p dir="auto">{slide.text}</p>}
            <ActionButton button={slide.button} follow={follow} primary />
          </div>
        </div>
      ))}
      {slides.length > 1 && (
        <>
          <button className="hs-slider-arrow is-prev" onClick={() => go(index - 1)} aria-label={t('Previous slide')}><ChevronLeft size={22} className="flip-rtl" /></button>
          <button className="hs-slider-arrow is-next" onClick={() => go(index + 1)} aria-label={t('Next slide')}><ChevronRight size={22} className="flip-rtl" /></button>
          <div className="hs-dots">{slides.map((_, i) => <button key={i} className={i === index ? 'is-on' : ''} onClick={() => go(i)} aria-label={t('Slide {n}', { n: i + 1 })} />)}</div>
        </>
      )}
    </div>
  );
}

function CourseShelf({ content, books, prefs, follow, renderCard }) {
  const [all, setAll] = useState(false);
  const published = books.filter(book => book.status === 'published');
  let list;
  if (content.source === 'recommended') list = recommendBooks(books, prefs, content.limit);
  else if (content.source === 'free') list = published.filter(book => !Number(book.price));
  else if (content.source === 'category') list = published.filter(book => categoriesOf(book).some(c => c.toLowerCase() === content.category.toLowerCase()));
  else if (content.source === 'manual') list = content.bookIds.map(id => published.find(book => book.id === id)).filter(Boolean);
  else list = published.slice().reverse();
  if (content.source === 'recommended' && !list.length) list = published.slice(0, content.limit);
  list = list.slice(0, content.limit);
  // the shelf starts short; one press opens every course in the shop right here
  const rest = published.length - list.length;
  if (all) list = [...list, ...published.slice().reverse().filter(book => !list.includes(book))];
  return (
    <>
      {(content.title || content.showAllLink) && (
        <header className="section-head">
          <div>{content.title && <h2 dir="auto">{content.title}</h2>}{content.subtitle && <p className="muted" dir="auto">{content.subtitle}</p>}</div>
          {content.showAllLink && <button className="link" onClick={() => follow('store')}>{t('Browse all courses')}</button>}
        </header>
      )}
      {list.length ? <div className="book-grid">{list.map(renderCard)}</div> : <EmptyState title={t('The shelves are being stocked')}>{t('New courses will appear here soon.')}</EmptyState>}
      {content.showAllLink && list.length > 0 && rest > 0 && (
        <div className="shelf-more"><button className="btn btn-lg" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('Show fewer courses') : t('Show all {n} courses', { n: published.length })}</button></div>
      )}
    </>
  );
}

/** The next approved events. Hides itself when there are none (the builder preview says so instead). */
function UpcomingEvents({ content, follow, openEvent, preview }) {
  const [events, setEvents] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ limit: String(content.limit) });
    if (content.mode !== 'all') params.set('mode', content.mode);
    api(`/api/chess-events?${params}`, { signal: controller.signal }).then(data => setEvents(data.events || [])).catch(() => setEvents([]));
    return () => controller.abort();
  }, [content.limit, content.mode]);
  if (!events) return null;
  if (!events.length) return preview ? <p className="muted small">No upcoming events right now. Visitors will not see this section until an event is approved.</p> : null;
  return (
    <>
      {(content.title || content.showAllLink) && (
        <header className="section-head">
          <div>{content.title && <h2 dir="auto">{content.title}</h2>}{content.subtitle && <p className="muted" dir="auto">{content.subtitle}</p>}</div>
          {content.showAllLink && <button className="link" onClick={() => follow('events')}>{t('See all events')}</button>}
        </header>
      )}
      <div className="ev-grid">
        {events.map(event => (
          <EventCard
            key={event.id} event={event} href={pathFor({ view: 'event', activeId: event.slug })}
            onOpen={e => (openEvent ? inAppClick(e, () => openEvent(event.slug)) : e.preventDefault())}
          />
        ))}
      </div>
    </>
  );
}

/** Renders the admin-built home page. Also used, unchanged, as the live preview in Site settings. */
export default function HomeSections({ home, books, user, owned = [], progressFor = () => null, heroImage, follow, continueBook, renderCard, openEvent, prefs = {}, preview = false, selectedId, onSelect, renderPage, pageInfo }) {
  const sections = homeSections(home).map(section => ({ ...section, content: tDeep(section.content) }));
  const puzzle = useMemo(() => ({ id: 'home-puzzle', type: 'exercise', ...tDeep(home.puzzle) }), [home.puzzle]);
  // The course to resume: the most recently opened one that is not finished yet.
  const recent = useMemo(() => {
    const opened = owned.filter(b => progressFor(b.id)?.lastOpenedAt).sort((a, b) => new Date(progressFor(b.id).lastOpenedAt) - new Date(progressFor(a.id).lastOpenedAt));
    return opened.find(b => (progressFor(b.id)?.progress || 0) < 100) || opened[0] || owned[0];
  }, [owned]);
  const resumeIndex = recent ? Math.max(0, recent.lessons?.findIndex(l => l.id === progressFor(recent.id)?.lessonId) ?? 0) : 0;
  const resumeLesson = recent?.lessons?.[resumeIndex];
  let firstHero = true;
  return (
    <div className="home">
      {sections.map(section => {
        if (section.hidden && !preview) return null;
        const vis = section.style?.visibility;
        if (!preview && ((vis === 'guests' && user) || (vis === 'members' && !user))) return null;
        const { content } = section;
        if (section.type === 'page') {
          // The page's own content (other pages only). Only a background and vertical spacing apply to it.
          const st = section.style || {};
          const css = { paddingBlock: st.paddingY ? `${st.paddingY}px` : undefined };
          if (st.background) css.backgroundColor = st.background;
          if (st.color) css.color = st.color;
          if (st.backgroundImage) { const o = (st.overlay || 0) / 100; css.backgroundImage = `linear-gradient(rgba(0,0,0,${o}), rgba(0,0,0,${o})), url("${st.backgroundImage}")`; css.backgroundSize = 'cover'; css.backgroundPosition = 'center'; }
          return (
            <div key="page" className={`hs-page ${preview ? 'is-preview' : ''} ${preview && selectedId === 'page' ? 'is-selected' : ''}`} style={css} onClick={onSelect ? () => onSelect('page') : undefined}>
              {preview
                ? <div className="hs-page-placeholder"><b>{pageInfo?.name || 'Page content'}</b><span>{pageInfo?.block}</span>{content.title && <span className="hs-page-copy" dir="auto">“{content.title}”</span>}</div>
                : renderPage?.(content)}
            </div>
          );
        }
        let inner = null;
        let fallbackImage = '';
        let hasScene = false;
        let slider = false;
        if (section.type === 'hero') {
          const isFirst = firstHero;
          firstHero = false;
          // The first hero without a puzzle shows the hero image beside the text (Site settings → Hero image).
          const visual = isFirst && !content.showPuzzle;
          hasScene = visual && !heroImage; // floating 3D pieces fill the whole section behind the text
          slider = hasScene && content.slider === true; // a picture for each feature, in place of the text
          if (isFirst && !visual) fallbackImage = heroImage || '';
          const showSecondary = content.secondary?.label && !(user && ['signup', 'signin'].includes(content.secondary.target));
          inner = (
            <div className={`hero ${content.showPuzzle ? '' : hasScene ? `hero-scene ${slider ? 'has-slider' : ''}` : visual ? 'hero-visual' : 'hero-solo'}`} style={heroHeadlineStyle(content)}>
              {slider ? <HeroShow headline={content.title} follow={follow} animate={content.imageMotion !== false} /> : <div className="hero-copy">
                {content.title && <h1 dir="auto"><InlineText text={content.title} /></h1>}
                {content.subtitle && <p className="lede" dir="auto">{content.subtitle}</p>}
                <div className="hero-actions">
                  <ActionButton button={content.primary} follow={follow} primary />
                  {showSecondary && <ActionButton button={content.secondary} follow={follow} />}
                </div>
              </div>}
              {visual && !slider && (
                <HeroStage image={heroImage} animate={content.imageMotion !== false} />
              )}
              {content.showPuzzle && (
                <div className="hero-demo">
                  <ExerciseStep step={puzzle} renderLayout={({ board, text }) => <div className="demo"><div className="demo-board">{board}</div><div className="demo-text">{text}</div></div>} />
                </div>
              )}
            </div>
          );
        } else if (section.type === 'continue') {
          if (!recent && !preview) return null;
          inner = recent ? (
            <div className="continue-strip">
              <BookCover book={recent} size="sm" />
              <div><span className="eyebrow">{t('Continue studying')}</span><b>{recent.title}</b>{resumeLesson && <span className="muted small">{t('Lesson')} {resumeIndex + 1}: {resumeLesson.title}</span>}<Progress value={progressFor(recent.id)?.progress || 0} small /></div>
              <button className="btn btn-primary" onClick={() => continueBook(recent)}>{t('Continue')}</button>
            </div>
          ) : <p className="muted small">{t('“Continue studying” appears here for signed-in learners with a course in progress.')}</p>;
        } else if (section.type === 'slider') inner = <><>{content.title && <h2 className="hs-title" dir="auto">{content.title}</h2>}</><Slider content={content} follow={follow} /></>;
        else if (section.type === 'courses') inner = <CourseShelf content={content} books={books} prefs={prefs} follow={follow} renderCard={renderCard} />;
        else if (section.type === 'events') inner = <UpcomingEvents content={content} follow={follow} openEvent={preview ? null : openEvent} preview={preview} />;
        else if (section.type === 'text') inner = <div className="hs-text">{content.title && <h2 className="hs-title" dir="auto">{content.title}</h2>}<Prose text={content.body} /></div>;
        else if (section.type === 'image') {
          if (!content.url) inner = preview ? <p className="muted small">{t('Upload an image for this section.')}</p> : null;
          else {
            const img = <img src={content.url} alt={content.caption || ''} style={{ width: `${content.width}%` }} />;
            inner = <figure className="hs-image">{content.link ? <button className="hs-image-link" onClick={() => follow(content.link)}>{img}</button> : img}{content.caption && <figcaption dir="auto">{content.caption}</figcaption>}</figure>;
          }
        } else if (section.type === 'cta') {
          inner = <div className="hs-cta">{content.title && <h2 className="hs-title" dir="auto"><InlineText text={content.title} /></h2>}{content.body && <p dir="auto">{content.body}</p>}<ActionButton button={content.button} follow={follow} primary /></div>;
        } else if (section.type === 'features') {
          inner = (
            <>
              {content.title && <h2 className="hs-title" dir="auto">{content.title}</h2>}
              <div className="how hs-features" style={{ gridTemplateColumns: `repeat(${content.columns}, minmax(0, 1fr))` }}>
                {content.items.map((item, i) => <div key={i}>{item.icon && <span className="how-num">{item.icon}</span>}<b dir="auto">{item.title}</b>{item.text && <p dir="auto">{item.text}</p>}</div>)}
              </div>
            </>
          );
        } else if (section.type === 'spacer') inner = <div style={{ height: `${content.height}px` }} aria-hidden="true" />;
        if (!inner) return null;
        const style = sectionStyle(section.style, fallbackImage);
        if (section.type === 'spacer') style.paddingBlock = 0;
        return (
          <section
            key={section.id}
            className={`hs hs-${section.type} ${hasScene ? 'hs-has-scene' : ''} ${slider ? 'hs-show' : ''} ${section.style?.background || section.style?.backgroundImage || fallbackImage ? 'has-bg' : ''} ${preview && section.hidden ? 'is-hidden-preview' : ''} ${preview && selectedId === section.id ? 'is-selected' : ''}`}
            style={style}
            onClick={onSelect ? () => onSelect(section.id) : undefined}
          >
            <div className="hs-inner">{inner}</div>
          </section>
        );
      })}
    </div>
  );
}
