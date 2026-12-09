import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { t } from '../i18n.js';

/*
 * A date (and time) picker that looks the same in every browser, works right to left, and offers
 * years from now to YEARS_AHEAD ahead. Values are wall-clock strings, like <input type="datetime-local">:
 * "2026-12-20T09:00", or "2026-12-20" for a date alone.
 */
export { YEARS_AHEAD } from './validate.js';
import { YEARS_AHEAD } from './validate.js';

const pad = n => String(n).padStart(2, '0');
const locale = () => (typeof document !== 'undefined' && document.documentElement.lang === 'ar' ? 'ar' : 'en-GB');
const isArabic = () => locale() === 'ar';
const toKey = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const todayKey = () => { const n = new Date(); return toKey(n.getFullYear(), n.getMonth(), n.getDate()); };
const parse = value => {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value || '');
  return m ? { y: +m[1], m: +m[2] - 1, d: +m[3], h: m[4] ? +m[4] : null, min: m[5] ? +m[5] : null } : null;
};
const dateOf = value => (value || '').slice(0, 10);
const asDate = key => { const p = parse(key); return p ? new Date(p.y, p.m, p.d, 12) : null; };

/** "Sun, 20 Dec 2026 · 09:00", or the date alone. */
export function readableDate(value, withTime = true) {
  const p = parse(value);
  if (!p) return '';
  const date = new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(p.y, p.m, p.d, 12));
  if (!withTime || p.h === null) return date;
  const time = new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }).format(new Date(p.y, p.m, p.d, p.h, p.min));
  return `${date} · ${time}`;
}

function Calendar({ value, onPick, min, max, withTime, onClose, clearable, onClear }) {
  const picked = parse(value);
  const now = new Date();
  const start = picked || parse(min) || { y: now.getFullYear(), m: now.getMonth() };
  const [view, setView] = useState({ y: start.y, m: start.m });
  const [time, setTime] = useState({ h: picked?.h ?? 9, min: picked?.min ?? 0 });
  const firstYear = Math.min(now.getFullYear(), picked?.y ?? Infinity, parse(min)?.y ?? Infinity);
  const lastYear = now.getFullYear() + YEARS_AHEAD;
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => firstYear + i);
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat(locale(), { month: 'long' }).format(new Date(2026, i, 1))), []);
  // Weeks start on Saturday in Arabic, Monday otherwise.
  const weekStart = isArabic() ? 6 : 1;
  const weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(locale(), { weekday: 'narrow' }).format(new Date(2026, 1, 1 + ((weekStart + i) % 7))));
  const lead = (new Date(view.y, view.m, 1).getDay() - weekStart + 7) % 7;
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const minKey = dateOf(min);
  const maxKey = dateOf(max) || `${lastYear}-12-31`;
  const shift = delta => setView(v => {
    const d = new Date(v.y, v.m + delta, 1);
    return d.getFullYear() < firstYear || d.getFullYear() > lastYear ? v : { y: d.getFullYear(), m: d.getMonth() };
  });
  const emit = (key, nextTime = time) => onPick(withTime ? `${key}T${pad(nextTime.h)}:${pad(nextTime.min)}` : key);
  const setClock = patch => { const next = { ...time, ...patch }; setTime(next); if (picked) emit(dateOf(value), next); };
  const minutes = [...new Set([...Array.from({ length: 12 }, (_, i) => i * 5), time.min])].sort((a, b) => a - b);
  const grid = useRef(null);
  const moveFocus = (e, key) => {
    const step = { ArrowLeft: isArabic() ? 1 : -1, ArrowRight: isArabic() ? -1 : 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = asDate(key); next.setDate(next.getDate() + step);
    if (next.getMonth() !== view.m) shift(next < asDate(toKey(view.y, view.m, 1)) ? -1 : 1);
    requestAnimationFrame(() => grid.current?.querySelector(`[data-day="${toKey(next.getFullYear(), next.getMonth(), next.getDate())}"]`)?.focus());
  };

  return (
    <div className="ev-cal" role="dialog" aria-label={t('Choose a date')} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div className="ev-cal-head">
        <button type="button" className="icon-btn" onClick={() => shift(-1)} aria-label={t('Previous month')}><ChevronLeft size={17} className="flip-rtl" /></button>
        <select className="select select-sm" aria-label={t('Month')} value={view.m} onChange={e => setView(v => ({ ...v, m: +e.target.value }))}>
          {months.map((name, i) => <option key={i} value={i}>{name}</option>)}
        </select>
        <select className="select select-sm" aria-label={t('Year')} value={view.y} onChange={e => setView(v => ({ ...v, y: +e.target.value }))}>
          {years.map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <button type="button" className="icon-btn" onClick={() => shift(1)} aria-label={t('Next month')}><ChevronRight size={17} className="flip-rtl" /></button>
      </div>
      <div className="ev-cal-grid" ref={grid}>
        {weekdays.map((name, i) => <span key={`w${i}`} className="ev-cal-wd" aria-hidden="true">{name}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const key = toKey(view.y, view.m, i + 1);
          const off = (minKey && key < minKey) || key > maxKey;
          const on = picked && dateOf(value) === key;
          return (
            <button
              key={key} type="button" data-day={key} disabled={off} tabIndex={on || (!picked && i === 0) ? 0 : -1}
              className={`ev-cal-day ${on ? 'is-on' : ''} ${key === todayKey() ? 'is-today' : ''}`}
              aria-pressed={on} aria-label={readableDate(key, false)}
              onClick={() => { emit(key); if (!withTime) onClose(); }} onKeyDown={e => moveFocus(e, key)}
            >{new Intl.NumberFormat(locale()).format(i + 1)}</button>
          );
        })}
      </div>
      {withTime && (
        <div className="ev-cal-time">
          <span>{t('Time')}</span>
          <select className="select select-sm" aria-label={t('Hour')} value={time.h} onChange={e => setClock({ h: +e.target.value })}>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{pad(h)}</option>)}
          </select>
          <b aria-hidden="true">:</b>
          <select className="select select-sm" aria-label={t('Minutes')} value={time.min} onChange={e => setClock({ min: +e.target.value })}>
            {minutes.map(m => <option key={m} value={m}>{pad(m)}</option>)}
          </select>
        </div>
      )}
      <div className="ev-cal-foot">
        {clearable && value ? <button type="button" className="btn btn-sm btn-quiet" onClick={() => { onClear(); onClose(); }}>{t('Clear')}</button> : <span />}
        <button type="button" className="btn btn-sm btn-primary" onClick={onClose}>{t('Done')}</button>
      </div>
    </div>
  );
}

/**
 * A button showing the chosen date that opens the calendar. `withTime`: also pick hours and minutes.
 * `min`/`max`: wall-clock strings; days outside them can't be picked.
 */
export default function DateTimeField({ value, onChange, min, max, withTime = true, placeholder, clearable = false, label, compact = false, invalid = false }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const id = useId();
  useEffect(() => {
    if (!open) return undefined;
    const away = e => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    requestAnimationFrame(() => box.current?.querySelector('.ev-cal-day[tabindex="0"]')?.focus());
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  const close = () => { setOpen(false); box.current?.querySelector('.ev-date-trigger')?.focus(); };
  return (
    <div className={`ev-datefield ${compact ? 'is-compact' : ''}`} ref={box}>
      <button
        type="button" className={`input ev-date-trigger ${value ? '' : 'is-empty'} ${invalid ? 'is-invalid' : ''}`}
        aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={label ? `${label}: ${value ? readableDate(value, withTime) : placeholder || t('Choose a date')}` : undefined}
        onClick={() => setOpen(o => !o)}
      >
        <CalendarDays size={16} aria-hidden="true" />
        <span>{value ? readableDate(value, withTime) : placeholder || t('Choose a date')}</span>
        {clearable && value && (
          <span role="button" tabIndex={-1} className="ev-date-clear" aria-label={t('Clear')} onClick={e => { e.stopPropagation(); onChange(''); }}><X size={14} /></span>
        )}
      </button>
      {open && (
        <div id={id} className="ev-cal-pop">
          <div className="ev-cal-scrim" onClick={() => setOpen(false)} aria-hidden="true" />
          <Calendar value={value} min={min} max={max} withTime={withTime} clearable={clearable}
            onPick={onChange} onClear={() => onChange('')} onClose={close} />
        </div>
      )}
    </div>
  );
}
