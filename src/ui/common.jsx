import { coursePlayOffer, playPriceLabel, usePlay } from '../commerce/playBilling.js';
import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { defaultCoverDesign, resolveCoverText } from '../courses/cover.js';
import { percentOff } from '../commerce/discount.js';
import { t } from '../i18n.js';
import { formatMoney } from '../commerce/money.js';

/** Book covers keep the original fonts (IBM Plex Sans and Libre Caslon Text), whatever the site uses. */
const COVER_SANS = "'IBM Plex Sans', 'Noto Sans Arabic', system-ui, -apple-system, 'Segoe UI', sans-serif";
const COVER_SERIF = "'Libre Caslon Text', 'Noto Sans Arabic', Georgia, 'Times New Roman', serif";

/** Style for one positioned cover layer (percentages of the cover; text sized in container units). */
export function layerStyle(layer) {
  const base = { left: `${layer.x}%`, top: `${layer.y}%`, width: `${layer.w}%`, opacity: layer.opacity ?? 1 };
  if (layer.type === 'image') return base;
  return {
    ...base,
    fontSize: `${layer.size}cqw`,
    fontFamily: layer.font === 'sans' ? COVER_SANS : COVER_SERIF,
    fontWeight: layer.weight,
    fontStyle: layer.italic ? 'italic' : 'normal',
    color: layer.color,
    textAlign: layer.align,
    textTransform: layer.upper ? 'uppercase' : 'none',
    letterSpacing: layer.upper ? '0.12em' : 'normal',
  };
}

/** Renders a cover design. The studio designer wraps layers with drag handles via `renderLayer`. */
export function CoverArt({ book, design, className = '', renderLayer, canvasRef, onCanvasPointerDown }) {
  const d = design || defaultCoverDesign(book);
  return (
    <div
      ref={canvasRef}
      className={`cover cover-designed ${className}`}
      style={{ background: d.backgroundImage ? `center / cover no-repeat url("${d.backgroundImage}"), ${d.background}` : d.background }}
      onPointerDown={onCanvasPointerDown}
      dir="ltr"
    >
      {d.frame && <span className="cover-frame" />}
      {d.layers.map(layer => {
        const content = layer.type === 'image'
          ? <img src={layer.url} alt="" draggable={false} />
          : <span dir="auto">{resolveCoverText(layer.text, book)}</span>;
        const node = <span key={layer.id} className={`cover-layer cover-layer-${layer.type}`} style={layerStyle(layer)}>{content}</span>;
        return renderLayer ? renderLayer(layer, node) : node;
      })}
    </div>
  );
}

/** True when the book's own practice computer is switched on. */
export const hasPracticeBot = book => book?.practice?.enabled === true;

/**
 * A silk bookmark ribbon hanging from the top edge of the cover, with a knight on it: this book
 * comes with its own sparring bot. It takes the cover's own colours (the title's ink, the knight in
 * the background colour) so it looks printed with the cover; photo covers get a cream ribbon.
 */
function ribbonColours(book) {
  if (book?.coverImage) return { ribbon: '#efe6d2', ink: '#2b2925' };
  const design = book?.coverDesign || defaultCoverDesign(book);
  const title = design.layers?.find(layer => layer.id === 'title' && layer.color) || design.layers?.find(layer => layer.type === 'text' && layer.color);
  return { ribbon: title?.color || '#efe6d2', ink: design.background || '#2b2925' };
}

function PracticeRibbon({ book }) {
  const { ribbon, ink } = ribbonColours(book);
  return (
    <span className="cover-ribbon" style={{ '--ribbon': ribbon, '--ribbon-ink': ink }} title={t('Comes with its own practice bot')} aria-hidden="true">
      <span className="cover-ribbon-band"><span className="cover-ribbon-knight">♞</span></span>
    </span>
  );
}

/** A book cover: the uploaded image/video, or the (editable) typeset cover design. */
export function BookCover({ book, size = 'md', live = false, seal = true }) {
  const cover = <CoverImage book={book} size={size} live={live} />;
  if (!seal || size === 'xs' || size === 'sm' || !hasPracticeBot(book)) return cover;
  return <span className={`cover-badged cover-badged-${size}`}>{cover}<PracticeRibbon book={book} /></span>;
}

function CoverImage({ book, size, live }) {
  if (book?.coverImage && book.coverType?.startsWith('video/')) {
    return (
      <div className={`cover cover-${size}`}>
        <video src={book.coverImage} muted loop playsInline autoPlay={live} preload="metadata" />
      </div>
    );
  }
  if (book?.coverImage) {
    return <div className={`cover cover-${size}`}><img src={book.coverImage} alt="" loading="lazy" /></div>;
  }
  return <span aria-hidden="true" className="cover-wrap"><CoverArt book={book} design={book?.coverDesign} className={`cover-${size}`} /></span>;
}

export function Progress({ value = 0, label, small = false }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <span className={`progress ${small ? 'progress-sm' : ''}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label || t('Progress')}>
      <span style={{ width: `${pct}%` }} />
    </span>
  );
}

/** `page`: the message is the whole page, so its title is the page's heading. */
export function EmptyState({ glyph = '♟', title, children, action, page = false }) {
  const Title = page ? 'h1' : 'h3';
  return (
    <div className="empty">
      <span className="empty-glyph" aria-hidden="true">{glyph}</span>
      <Title>{title}</Title>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function StatusBadge({ status }) {
  const label = status === 'published' ? 'Published' : status === 'archived' ? 'Archived' : 'Draft';
  return <span className={`badge badge-${status || 'draft'}`}>{t(label)}</span>;
}

/** Modal dialog with focus on open and Escape to close. */
export function Dialog({ title, onClose, children, footer, wide = false }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.querySelector('input,textarea,select,button:not(.dialog-close)')?.focus();
    const onKey = event => {
      if (event.key === 'Escape') { closeRef.current(); return; }
      if (event.key !== 'Tab' || !ref.current) return;
      // Keep Tab inside the dialog while it is open.
      const focusable = [...ref.current.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el => el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0], last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      else if (!ref.current.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); previous?.focus?.(); };
  }, []);
  return (
    <div className="dialog-layer" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className={`dialog ${wide ? 'dialog-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header>
          <h2>{title}</h2>
          <button className="icon-btn dialog-close" onClick={onClose} aria-label={t('Close')}><X size={18} /></button>
        </header>
        <div className="dialog-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}

export function Price({ book }) {
  const price = Number(book?.price) || 0;
  const play = usePlay();
  // in the Android app a paid course shows Google Play's price, the one people are charged
  if (play.inApp && price > 0) {
    const offer = coursePlayOffer(book.id, play);
    if (!play.checked) return <span className="price" aria-busy="true" />;
    return offer
      ? <span className="price">{playPriceLabel(offer.price, document.documentElement.lang)}</span>
      : <span className="price muted">{t('Not sold in the app')}</span>;
  }
  const off = percentOff(book);
  if (!off) return <span className="price">{price ? formatMoney(price) : t('Free')}</span>;
  const was = formatMoney(book.was);
  return (
    <span className="price is-discounted">
      <del aria-label={`${t('Regular price')} ${was}`}>{was}</del>
      <span className="price-now">{price ? formatMoney(price) : t('Free')}</span>
      <span className="price-off" dir="ltr">−{off}%</span>
    </span>
  );
}

export function SideDot({ color }) {
  return <span className={`side-dot side-${color === 'b' ? 'black' : 'white'}`} aria-hidden="true" />;
}
