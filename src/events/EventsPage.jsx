import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarPlus, Search, SlidersHorizontal, X } from 'lucide-react';
import { api } from '../app/api.js';
import { t, tn } from '../i18n.js';
import { EmptyState } from '../ui/common.jsx';
import { inAppClick } from '../app/Nav.jsx';
import { pathFor } from '../app/routes.js';
import { KINDS, KIND_LABEL, RATED, RATED_LABEL, TIME_CONTROLS, TIME_CONTROL_LABEL } from './validate.js';
import { countryName, flag } from './format.js';
import EventCard from './EventCard.jsx';
import DateTimeField, { readableDate } from './DateTimeField.jsx';
import Sticker from './Illustrations.jsx';
import { presetRange } from './dates.js';

const PAGE = 24;
// Everything the visitor can filter by lives in the address, so a filtered list can be shared.
const KEYS = ['when', 'q', 'dates', 'from', 'to', 'mode', 'kind', 'tc', 'rated', 'country', 'price', 'open', 'sort'];
const MULTI = new Set(['kind', 'tc', 'rated']);
const readFilters = () => {
  const params = new URLSearchParams(window.location.search);
  return Object.fromEntries(KEYS.map(key => [key, params.get(key) || '']));
};
const EMPTY = Object.fromEntries(KEYS.map(key => [key, '']));

const DATE_PRESETS = [['', 'Any time'], ['today', 'Today'], ['weekend', 'This weekend'], ['week', 'Next 7 days'], ['month', 'Next 30 days'], ['custom', 'Choose dates']];
const SORTS = [['', 'Soonest first'], ['new', 'Recently added'], ['popular', 'Most popular'], ['cheap', 'Price: low to high'], ['dear', 'Price: high to low']];

/** The query string the server understands, from the visible filters. */
function apiQuery(filters, offset) {
  const params = new URLSearchParams();
  params.set('when', filters.when || 'all');
  for (const key of ['q', 'mode', 'kind', 'tc', 'rated', 'country', 'price', 'open', 'sort']) if (filters[key]) params.set(key, filters[key]);
  const [from, to] = filters.dates === 'custom' ? [filters.from, filters.to] : presetRange(filters.dates);
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  params.set('limit', String(PAGE));
  if (offset) params.set('offset', String(offset));
  return params.toString();
}

/** The grid of event cards, as `EventCard`s that open the event's page. */
export function EventGrid({ events, openEvent }) {
  return (
    <div className="ev-grid">
      {events.map(event => (
        <EventCard key={event.id} event={event} href={pathFor({ view: 'event', activeId: event.slug })} onOpen={e => inAppClick(e, () => openEvent(event.slug))} />
      ))}
    </div>
  );
}

function Group({ title, children }) {
  return (
    <fieldset className="ev-fgroup">
      <legend>{title}</legend>
      {children}
    </fieldset>
  );
}

function Radio({ name, value, current, onPick, children }) {
  return (
    <label className="ev-fopt">
      <input type="radio" name={name} checked={current === value} onChange={() => onPick(value)} />
      <span>{children}</span>
    </label>
  );
}

/** The filters: a sidebar on wide screens, a sheet on phones. */
function Filters({ filters, setFilter, toggle, countries, past }) {
  const listed = key => (filters[key] ? filters[key].split(',') : []);
  return (
    <>
      {!past && (
        <Group title={t('Dates')}>
          {DATE_PRESETS.map(([value, label]) => <Radio key={value || 'any'} name="ev-dates" value={value} current={filters.dates} onPick={v => setFilter({ dates: v, ...(v === 'custom' ? {} : { from: '', to: '' }) })}>{t(label)}</Radio>)}
          {filters.dates === 'custom' && (
            <div className="ev-frange">
              <DateTimeField withTime={false} clearable label={t('From')} placeholder={t('From')} value={filters.from} max={filters.to || undefined} onChange={v => setFilter({ from: v })} />
              <DateTimeField withTime={false} clearable label={t('To')} placeholder={t('To')} value={filters.to} min={filters.from || undefined} onChange={v => setFilter({ to: v })} />
            </div>
          )}
        </Group>
      )}
      <Group title={t('Format')}>
        {[['', 'Any format'], ['in_person', 'Over the board'], ['online', 'Online']].map(([value, label]) => (
          <Radio key={value || 'any'} name="ev-mode" value={value} current={filters.mode} onPick={v => setFilter({ mode: v })}>{t(label)}</Radio>
        ))}
      </Group>
      <Group title={t('Kind of event')}>
        {KINDS.map(kind => (
          <label key={kind} className="ev-fopt is-kind">
            <input type="checkbox" checked={listed('kind').includes(kind)} onChange={() => toggle('kind', kind)} />
            <Sticker name={kind} size={28} tilt={false} />
            <span>{t(KIND_LABEL[kind])}</span>
          </label>
        ))}
      </Group>
      <Group title={t('Time control')}>
        <div className="ev-fpills">
          {TIME_CONTROLS.map(tc => (
            <button key={tc} type="button" className={`chip ${listed('tc').includes(tc) ? 'is-on' : ''}`} aria-pressed={listed('tc').includes(tc)} onClick={() => toggle('tc', tc)}>{t(TIME_CONTROL_LABEL[tc])}</button>
          ))}
        </div>
      </Group>
      <Group title={t('Rating')}>
        {RATED.map(r => (
          <label key={r} className="ev-fopt">
            <input type="checkbox" checked={listed('rated').includes(r)} onChange={() => toggle('rated', r)} />
            <span>{t(RATED_LABEL[r])}</span>
          </label>
        ))}
      </Group>
      <Group title={t('Country')}>
        <select className="select" aria-label={t('Country')} value={filters.country} onChange={e => setFilter({ country: e.target.value })}>
          <option value="">{t('All countries')}</option>
          {countries.map(c => <option key={c.code} value={c.code}>{flag(c.code)} {c.name}</option>)}
        </select>
      </Group>
      <Group title={t('Entry fee')}>
        {[['', 'Any price'], ['free', 'Free entry'], ['paid', 'Paid']].map(([value, label]) => (
          <Radio key={value || 'any'} name="ev-price" value={value} current={filters.price} onPick={v => setFilter({ price: v })}>{t(label)}</Radio>
        ))}
      </Group>
      {!past && (
        <Group title={t('Availability')}>
          <label className="ev-fopt">
            <input type="checkbox" checked={filters.open === '1'} onChange={e => setFilter({ open: e.target.checked ? '1' : '' })} />
            <span>{t('Registration open on Chess Arena')}</span>
          </label>
        </Group>
      )}
    </>
  );
}

/** All public chess events, as search results: filters at the side, the cards, and a sort order. */
export default function EventsPage({ go, openEvent }) {
  const [filters, setFilters] = useState(readFilters);
  const [data, setData] = useState(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState(filters.q);
  const [sheet, setSheet] = useState(false);
  const typing = useRef(null);
  const past = filters.when === 'past';
  const upcoming = filters.when === 'upcoming';

  useEffect(() => {
    const params = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
    const search = params.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${search ? `?${search}` : ''}`);
    const controller = new AbortController();
    setError('');
    api(`/api/chess-events?${apiQuery(filters, 0)}`, { signal: controller.signal })
      .then(setData).catch(e => { if (e.name !== 'AbortError') setError(e.message); });
    return () => controller.abort();
  }, [filters]);
  useEffect(() => () => clearTimeout(typing.current), []);
  useEffect(() => {
    if (!sheet) return undefined;
    const esc = e => { if (e.key === 'Escape') setSheet(false); };
    document.addEventListener('keydown', esc);
    document.body.classList.add('has-sheet');
    return () => { document.removeEventListener('keydown', esc); document.body.classList.remove('has-sheet'); };
  }, [sheet]);

  const setFilter = patch => setFilters(current => ({ ...current, ...patch }));
  const toggle = (key, value) => setFilters(current => {
    const list = current[key] ? current[key].split(',') : [];
    return { ...current, [key]: (list.includes(value) ? list.filter(v => v !== value) : [...list, value]).join(',') };
  });
  const onSearch = value => {
    setQuery(value);
    clearTimeout(typing.current);
    typing.current = setTimeout(() => setFilter({ q: value.trim() }), 300);
  };
  const loadMore = async () => {
    setMore(true);
    try {
      const next = await api(`/api/chess-events?${apiQuery(filters, data.events.length)}`);
      setData(current => ({ ...current, events: [...current.events, ...next.events.filter(e => !current.events.some(x => x.id === e.id))] }));
    } catch (e) { setError(e.message); } finally { setMore(false); }
  };
  const countries = useMemo(() => (data?.countries || []).map(code => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name)), [data]);

  // The filters in use, each as a chip that removes it.
  const active = [];
  if (filters.q) active.push([`“${filters.q}”`, () => { setQuery(''); setFilter({ q: '' }); }]);
  if (filters.dates) {
    const label = filters.dates === 'custom'
      ? [filters.from && readableDate(filters.from, false), filters.to && readableDate(filters.to, false)].filter(Boolean).join(' – ') || t('Choose dates')
      : t(DATE_PRESETS.find(([v]) => v === filters.dates)?.[1] || '');
    active.push([label, () => setFilter({ dates: '', from: '', to: '' })]);
  }
  if (filters.mode) active.push([t(filters.mode === 'online' ? 'Online' : 'Over the board'), () => setFilter({ mode: '' })]);
  for (const key of MULTI) for (const value of filters[key] ? filters[key].split(',') : []) {
    const label = { kind: KIND_LABEL, tc: TIME_CONTROL_LABEL, rated: RATED_LABEL }[key][value];
    if (label) active.push([t(label), () => toggle(key, value)]);
  }
  if (filters.country) active.push([`${flag(filters.country)} ${countryName(filters.country)}`, () => setFilter({ country: '' })]);
  if (filters.price) active.push([t(filters.price === 'free' ? 'Free entry' : 'Paid'), () => setFilter({ price: '' })]);
  if (filters.open) active.push([t('Registration open'), () => setFilter({ open: '' })]);
  const clear = () => { setQuery(''); setFilters({ ...EMPTY, when: filters.when, sort: filters.sort }); };
  const create = () => go('eventNew');
  const total = data?.total ?? 0;

  return (
    <div className="page ev-page ev-browse">
      <header className="ev-browse-head">
        <div>
          <h1>{t('Chess events')}</h1>
          <p className="lede">{t('Find a tournament near you or online, and sign up in a minute.')}</p>
        </div>
        <button className="btn btn-primary" onClick={create}><CalendarPlus size={16} /> {t('Create an event')}</button>
      </header>

      <div className="ev-searchbar">
        <label className="ev-search">
          <Search size={18} aria-hidden="true" />
          <input className="input" type="search" placeholder={t('Search events, cities, clubs')} aria-label={t('Search events')} value={query} onChange={e => onSearch(e.target.value)} />
        </label>
        <div className="segmented ev-when" role="radiogroup" aria-label={t('When')}>
          <button role="radio" aria-checked={!past && !upcoming} className={!past && !upcoming ? 'is-on' : ''} onClick={() => setFilter({ when: '' })}>{t('All')}</button>
          <button role="radio" aria-checked={upcoming} className={upcoming ? 'is-on' : ''} onClick={() => setFilter({ when: 'upcoming' })}>{t('Upcoming')}</button>
          <button role="radio" aria-checked={past} className={past ? 'is-on' : ''} onClick={() => setFilter({ when: 'past', dates: '', from: '', to: '', open: '' })}>{t('Past')}</button>
        </div>
      </div>

      <div className="ev-browse-body">
        <aside className={`ev-side ${sheet ? 'is-open' : ''}`} aria-label={t('Filters')}>
          <div className="ev-side-scrim" onClick={() => setSheet(false)} aria-hidden="true" />
          <div className="ev-side-panel" role={sheet ? 'dialog' : undefined} aria-modal={sheet || undefined} aria-label={t('Filters')}>
            <div className="ev-side-head">
              <b>{t('Filters')}</b>
              {active.length > 0 && <button className="link" type="button" onClick={clear}>{t('Clear all')}</button>}
              <button className="icon-btn ev-side-close" type="button" onClick={() => setSheet(false)} aria-label={t('Close')}><X size={18} /></button>
            </div>
            <div className="ev-side-scroll">
              <Filters filters={filters} setFilter={setFilter} toggle={toggle} countries={countries} past={past} />
            </div>
            <div className="ev-side-foot">
              <button className="btn btn-primary btn-block" type="button" onClick={() => setSheet(false)}>
                {data ? tn(total, 'Show {n} event', 'Show {n} events') : t('Show events')}
              </button>
            </div>
          </div>
        </aside>

        <section className="ev-results" aria-live="polite" aria-busy={!data}>
          <div className="ev-results-bar">
            <button className="btn btn-sm ev-filter-btn" type="button" onClick={() => setSheet(true)}>
              <SlidersHorizontal size={15} /> {t('Filters')}{active.length > 0 && <span className="ev-count">{active.length}</span>}
            </button>
            <p className="ev-total">{data ? (past ? tn(total, '{n} past event', '{n} past events') : tn(total, '{n} event', '{n} events')) : ' '}</p>
            <label className="ev-sort">
              <span>{t('Sort by')}</span>
              <select className="select select-sm" value={filters.sort} onChange={e => setFilter({ sort: e.target.value })}>
                {SORTS.map(([value, label]) => <option key={value || 'soon'} value={value}>{t(value || upcoming ? label : past ? 'Most recent first' : 'Upcoming first')}</option>)}
              </select>
            </label>
          </div>
          {active.length > 0 && (
            <div className="ev-active">
              {active.map(([label, remove], i) => (
                <button key={i} type="button" className="ev-active-chip" onClick={remove} aria-label={t('Remove filter: {name}', { name: label })}>
                  <span dir="auto">{label}</span><X size={13} aria-hidden="true" />
                </button>
              ))}
              <button type="button" className="link" onClick={clear}>{t('Clear all')}</button>
            </div>
          )}

          {error && <p className="field-error" role="alert">{error}</p>}
          {!data && !error && <div className="ev-grid">{[0, 1, 2, 3, 4, 5].map(i => <span key={i} className="ev-card is-skeleton" />)}</div>}
          {data && data.events.length > 0 && (
            <>
              <EventGrid events={data.events} openEvent={openEvent} />
              {data.events.length < total && (
                <div className="ev-more">
                  <p className="muted small">{t('Showing {n} of {total}', { n: data.events.length, total })}</p>
                  <button className="btn" type="button" disabled={more} onClick={loadMore}>{more ? t('Loading…') : t('Show more events')}</button>
                </div>
              )}
            </>
          )}
          {data && data.events.length === 0 && (active.length ? (
            <EmptyState glyph={<Sticker name="empty" size={96} play="loop" />} title={t('No events match these filters')} action={<button className="btn" onClick={clear}><X size={15} /> {t('Clear all')}</button>}>
              {upcoming ? t('Try other dates or another country, or look at past events.') : t('Try fewer filters.')}
            </EmptyState>
          ) : (
            <EmptyState glyph={<Sticker name="tournament" size={96} play="loop" />} title={past ? t('No past events yet') : upcoming ? t('No upcoming events yet') : t('No events yet')} action={!past && <button className="btn btn-primary" onClick={create}><CalendarPlus size={16} /> {t('Create an event')}</button>}>
              {past ? t('Finished events will show here.') : t('Organizing a tournament, simul or club night? Put it on the board.')}
            </EmptyState>
          ))}
        </section>
      </div>
    </div>
  );
}
