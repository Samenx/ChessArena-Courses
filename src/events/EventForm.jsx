import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Check, CircleAlert, Eye, ImagePlus, Link2, Lock, MapPin, Monitor, Plus, Send, Trash2, Upload, Users, Youtube,
} from 'lucide-react';
import { api, enc, uploadFile } from '../app/api.js';
import { t } from '../i18n.js';
import { CURRENCIES } from '../commerce/money.js';
import { SOCIAL_NETWORKS } from '../branding/site.js';
import { useAutosave } from '../studio/useAutosave.js';
import {
  eventProblem, FIELD_STEP, FORM_FIELDS, FORM_FIELD_LABEL, KINDS, KIND_LABEL, LIMITS, PAIRINGS, PAIRING_LABEL, PLATFORMS, PLATFORM_LABEL, RATED, RATED_LABEL,
  ROUND_KINDS, TIME_CONTROLS, TIME_CONTROL_LABEL, youtubeId,
} from './validate.js';
import { COMMON_ZONES, isoToZoned, localTimeZone, zonedToIso } from './time.js';
import { mapEmbedUrl, mapQuery, isShortMapLink } from './maps.js';
import { allCountries } from './format.js';
import DateTimeField from './DateTimeField.jsx';
import Sticker from './Illustrations.jsx';
import { eventPhase } from './status.js';
import EventCard from './EventCard.jsx';
import { OrganizerDialog } from './MyEvents.jsx';

const STEPS = [
  ['basics', 'The basics'],
  ['when', 'When and where'],
  ['join', 'Joining'],
  ['money', 'Entry fee and prizes'],
  ['details', 'Details and schedule'],
  ['media', 'Photos and links'],
  ['review', 'Review and send'],
];
const KIND_HINT = {
  tournament: 'Rounds, standings, a winner', simul: 'One player against many', workshop: 'A talk, lesson or analysis session',
  camp: 'Several days of training', meetup: 'Casual games, all welcome', 'online-arena': 'An arena or swiss on a chess site',
};
const MODE = { in_person: [MapPin, 'Over the board', 'At a venue'], online: [Monitor, 'Online', 'On a chess site or video call'], hybrid: [Users, 'Both', 'At a venue and online'] };
const JOIN = {
  register: ['Register here', 'People sign up on Chess Arena. You see the list, take payments your way, and get a waitlist when full.'],
  external: ['Link to another page', 'A Lichess tournament, Chess.com club, Google Form or your own site.'],
  contact: ['Contact me', 'People message you on WhatsApp, Facebook or Instagram. You add them to your list yourself.'],
  none: ['No sign-up', 'An open event: people just turn up.'],
};

/** "2026-12-20T10:00" plus some hours, as the same kind of wall-clock string. */
function addHours(local, hours) {
  const date = new Date(`${local}:00Z`);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() + hours * 3600000).toISOString().slice(0, 16);
}

/** Today on the organizer's clock, "2026-12-09T00:00": earlier days can't be picked for a new event. */
function todayStamp() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}T00:00`;
}

const blank = zone => ({
  title: '', summary: '', kind: 'tournament', timeControl: '', timeControlDetail: '', rated: '', pairing: '', rounds: '', roundsNote: '',
  joinContact: {}, showRegistered: true, language: document.documentElement.lang === 'ar' ? 'ar' : 'en',
  start: '', end: '', closes: '', timeZone: zone, mode: 'in_person', country: '', city: '', venue: '', address: '', mapUrl: '', mapQuery: '',
  onlinePlatform: '', onlineUrl: '', joinMode: 'register', externalUrl: '', maxParticipants: '', waitlist: true, formFields: [], eligibility: '',
  paid: false, price: '', currency: 'JOD', paymentInfo: '', prizes: [], prizeNote: '', description: '', rules: '', schedule: [], status: 'scheduled',
  coverImage: '', gallery: [], socials: {}, contactEmail: '', contactPhone: '',
});

/** The event from the server as form fields: times as the clock reads in the event's own zone. */
function toForm(event) {
  const zone = event.timeZone || 'UTC';
  return {
    ...blank(zone), ...event,
    start: isoToZoned(event.startsAt, zone), end: isoToZoned(event.endsAt, zone), closes: isoToZoned(event.registrationClosesAt, zone),
    maxParticipants: event.maxParticipants ?? '', rounds: event.rounds ?? '', joinContact: event.joinContact || {}, paid: Number(event.price) > 0, price: Number(event.price) ? String(event.price) : '',
    schedule: (event.schedule || []).map(row => ({ ...row, at: isoToZoned(row.at, zone) })),
    socials: event.socials || {}, prizes: event.prizes || [], gallery: event.gallery || [], formFields: event.formFields || [],
  };
}

/** The form fields as the API expects them. */
function toPayload(form) {
  const zone = form.timeZone;
  return {
    title: form.title, summary: form.summary, kind: form.kind, timeControl: form.timeControl, timeControlDetail: form.timeControlDetail, rated: form.rated,
    ...(ROUND_KINDS.has(form.kind)
      ? { pairing: form.pairing, rounds: form.rounds === '' ? null : Number(form.rounds), roundsNote: form.roundsNote }
      : { pairing: '', rounds: null, roundsNote: '' }),
    joinContact: form.joinMode === 'contact' ? form.joinContact : {}, showRegistered: form.showRegistered,
    language: form.language, timeZone: zone, startsAt: zonedToIso(form.start, zone), endsAt: zonedToIso(form.end, zone),
    registrationClosesAt: form.joinMode === 'register' ? zonedToIso(form.closes, zone) : '',
    mode: form.mode, country: form.mode === 'online' ? '' : form.country, city: form.mode === 'online' ? '' : form.city,
    venue: form.mode === 'online' ? '' : form.venue, address: form.mode === 'online' ? '' : form.address,
    mapUrl: form.mode === 'online' ? '' : form.mapUrl, mapQuery: form.mode === 'online' ? '' : form.mapQuery,
    onlinePlatform: form.mode === 'in_person' ? '' : form.onlinePlatform, onlineUrl: form.mode === 'in_person' ? '' : form.onlineUrl,
    joinMode: form.joinMode, externalUrl: form.joinMode === 'external' ? form.externalUrl : '',
    maxParticipants: form.joinMode === 'register' && form.maxParticipants !== '' ? Number(form.maxParticipants) : null,
    waitlist: form.joinMode === 'register' && form.waitlist, formFields: form.joinMode === 'register' ? form.formFields : [], eligibility: form.eligibility,
    price: form.paid ? Number(form.price) || 0 : 0, currency: form.currency, paymentInfo: form.paid ? form.paymentInfo : '',
    prizes: form.prizes, prizeNote: form.prizeNote, description: form.description, rules: form.rules,
    schedule: form.schedule.map(row => ({ ...row, at: zonedToIso(row.at, zone) })), status: form.status,
    coverImage: form.coverImage, gallery: form.gallery, socials: form.socials, contactEmail: form.contactEmail, contactPhone: form.contactPhone,
  };
}

/** A labelled field. `group`: a <div> instead of a <label>, for controls with their own buttons (the date picker). */
function Field({ label, optional, hint, error, children, wide, group = false }) {
  const Tag = group ? 'div' : 'label';
  return (
    <Tag className={`field ${wide ? 'is-wide' : ''}`} {...(group ? { role: 'group', 'aria-label': label } : {})}>
      <span className="field-label">{label}{optional && <i> {t('optional')}</i>}</span>
      {children}
      {error ? <span className="field-error">{t(error)}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </Tag>
  );
}

function ChoiceCards({ value, onChange, options, name }) {
  return (
    <div className="ev-choices" role="radiogroup" aria-label={name}>
      {options.map(([key, icon, label, hint]) => (
        <button key={key} type="button" role="radio" aria-checked={value === key} className={`ev-choice ${value === key ? 'is-on' : ''}`} onClick={() => onChange(key)}>
          {icon && <span className="ev-choice-icon" aria-hidden="true">{icon}</span>}
          <b>{label}</b>
          {hint && <small>{hint}</small>}
        </button>
      ))}
    </div>
  );
}

/** Rows of small fields (prizes, schedule) with add and remove. */
function Rows({ rows, onChange, max, empty, addLabel, render }) {
  const update = (i, patch) => onChange(rows.map((row, j) => (j === i ? { ...row, ...patch } : row)));
  return (
    <div className="ev-rows">
      {rows.length === 0 && <p className="field-hint">{empty}</p>}
      {rows.map((row, i) => (
        <div className="ev-row" key={i}>
          {render(row, patch => update(i, patch), i)}
          <button type="button" className="icon-btn" aria-label={t('Remove')} onClick={() => onChange(rows.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
        </div>
      ))}
      {rows.length < max && <button type="button" className="btn btn-sm" onClick={() => onChange([...rows, {}])}><Plus size={14} /> {addLabel}</button>}
    </div>
  );
}

/**
 * Who the event is "Organized by": the organizer profile's name, editable right here, so someone who
 * signed up under their own name can show their club or company instead. It saves to the profile
 * (shared by all their events) when the field loses focus.
 */
function OrganizerName({ organizer, onSaved, onMore }) {
  const [name, setName] = useState(organizer.name);
  const [state, setState] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { setName(organizer.name); }, [organizer.name]);
  const save = async () => {
    const next = name.trim();
    if (!next) { setName(organizer.name); return; }
    if (next === organizer.name) return;
    setState('saving'); setError('');
    try {
      // Only the name changes here: an empty handle keeps the current profile address.
      const saved = await api('/api/organizers/me', { method: 'PUT', body: { ...organizer, name: next, handle: '' } });
      onSaved(saved); setState('saved');
    } catch (e) { setError(e.message); setState(''); }
  };
  return (
    <div className="ev-organizer-field">
      <Field label={t('Organizer name')} error={error}
        hint={state === 'saving' ? t('Saving…') : state === 'saved' ? t('Saved. All your events show this name.') : t('Shown as “Organized by” on your events. Use your club, academy or company name if you organize for one.')}>
        <input className="input" dir="auto" maxLength={200} value={name} onChange={e => { setName(e.target.value); setState(''); }} onBlur={save}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} />
      </Field>
      <button className="link" type="button" onClick={onMore}>{t('Logo, phone and other contact details')}</button>
      {organizer.verified && <span className="ev-tag-verified">✓ {t('Verified')}</span>}
    </div>
  );
}

/**
 * Create or edit an event, in steps. A draft saves itself as you type; a public event saves when
 * you press Save, so half-made changes never show. The last step checks everything before sending.
 */
export default function EventForm({ slug, go, notify, openEvent, onSlug }) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [form, setForm] = useState(null);
  const [event, setEvent] = useState(null);
  const [organizer, setOrganizer] = useState(null);
  const [step, setStep] = useState('basics');
  const [tried, setTried] = useState(false);
  const [uploading, setUploading] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [youtube, setYoutube] = useState('');
  const top = useRef(null);
  const countries = useMemo(() => allCountries(), []);

  useEffect(() => {
    api('/api/organizers/me').then(setOrganizer).catch(() => {});
    if (!slug) { setForm(blank(localTimeZone())); return; }
    api(`/api/chess-events/${enc(slug)}`).then(e => {
      if (!e.canManage) { setLoadError(t('Only the organizer can edit this event.')); return; }
      setEvent(e); setForm(toForm(e));
    }).catch(e => setLoadError(e.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const live = event && (event.reviewStatus === 'approved' || event.reviewStatus === 'pending');
  const payload = useMemo(() => (form ? toPayload(form) : null), [form]);
  const problem = useMemo(() => (payload ? eventProblem(payload, { complete: true, now: live ? 0 : Date.now(), confirmed: event?.confirmed || 0 }) : {}), [payload, live, event]);
  const draftProblem = useMemo(() => (payload ? eventProblem(payload, { confirmed: event?.confirmed || 0 }) : {}), [payload, event]);
  const problemField = Object.keys(problem)[0];
  const problemStep = problemField ? FIELD_STEP[problemField] || 'basics' : null;

  // Drafts save themselves; the first save creates the event.
  const eventId = useRef(null);
  if (event?.id) eventId.current = event.id;
  const save = async data => {
    if (Object.keys(eventProblem(data)).length) throw Object.assign(new Error(Object.values(eventProblem(data))[0]), { status: 400 });
    if (!eventId.current) {
      const created = await api('/api/chess-events', { method: 'POST', body: data });
      eventId.current = created.id;
      setEvent(created);
      onSlug(created.slug);
      return;
    }
    const next = await api(`/api/chess-events/${enc(eventId.current)}`, { method: 'PATCH', body: data });
    setEvent(e => ({ ...e, ...next }));
    if (next.slug !== slug) onSlug(next.slug);
  };
  const autosave = useAutosave(payload, save, { delay: 1200 });
  const set = (key, value) => {
    setForm(f => ({ ...f, [key]: value }));
    if (!live && (event?.id || (key === 'title' ? value : form.title).trim().length >= 4)) autosave.markDirty();
  };
  const patch = changes => {
    setForm(f => ({ ...f, ...changes }));
    if (!live && (event?.id || form.title.trim().length >= 4)) autosave.markDirty();
  };

  if (loadError) return <div className="page"><p className="field-error" role="alert">{loadError}</p><button className="btn" onClick={() => go('myEvents')}>{t('My events')}</button></div>;
  if (!form) return <div className="page loading" aria-busy="true"><span className="spinner" /></div>;

  // An empty title on a fresh form is not an error yet: it shows once they try to go on.
  const err = field => (tried && problemField === field ? problem[field] : field === 'title' && !form.title.trim() ? '' : draftProblem[field] || '');
  const index = STEPS.findIndex(([key]) => key === step);
  const goStep = key => { setStep(key); top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  const upload = async (file, kind) => {
    if (!file) return;
    setUploading(kind);
    try {
      const { url, mediaType } = await uploadFile(file);
      if (kind === 'cover') set('coverImage', url);
      else set('gallery', [...form.gallery, { type: mediaType.startsWith('video/') ? 'video' : 'image', url }]);
    } catch (e) { notify(e.message); } finally { setUploading(''); }
  };
  const addYoutube = () => {
    if (!youtubeId(youtube)) { notify(t('That is not a YouTube video link.')); return; }
    set('gallery', [...form.gallery, { type: 'youtube', url: youtube.trim() }]);
    setYoutube('');
  };
  const mapLink = form.mapUrl.trim();
  const previewQuery = form.mapQuery && mapLink === event?.mapUrl ? form.mapQuery : mapQuery(mapLink) || [form.venue, form.address, form.city].filter(Boolean).join(', ');

  const saveLive = async () => {
    setTried(true);
    if (problemField) { goStep(problemStep); notify(t(problem[problemField])); return; }
    setBusy(true);
    try {
      const next = await api(`/api/chess-events/${enc(event.id)}`, { method: 'PATCH', body: payload });
      setEvent(e => ({ ...e, ...next }));
      notify(t('Changes saved. They are live now.'));
      openEvent(next.slug);
    } catch (e) { notify(e.message); if (e.data?.field) goStep(FIELD_STEP[e.data.field] || step); } finally { setBusy(false); }
  };
  const send = async () => {
    setTried(true);
    if (problemField) { goStep(problemStep); return; }
    setBusy(true);
    try {
      if (!eventId.current) autosave.markDirty();
      if (!(await autosave.flush())) throw new Error(autosave.error || t('Could not save the event.'));
      const next = await api(`/api/chess-events/${enc(eventId.current)}/submit`, { method: 'POST' });
      notify(next.reviewStatus === 'approved' ? t('Your event is live.') : t('Sent for review. We will email you when it is approved.'));
      openEvent(next.slug);
    } catch (e) { notify(e.message); if (e.data?.field) goStep(FIELD_STEP[e.data.field] || step); } finally { setBusy(false); }
  };

  const statusText = live ? '' : { saved: event?.id ? t('Draft saved') : '', dirty: t('Unsaved changes'), saving: t('Saving…'), error: autosave.error }[autosave.status];
  const preview = { ...payload, id: event?.id || 'preview', slug: event?.slug || '', confirmed: event?.confirmed || 0, organizer: organizer && { name: organizer.name, verified: organizer.verified } };
  preview.phase = payload.startsAt ? eventPhase(preview) : 'upcoming';

  return (
    <div className="page ev-form-page" ref={top}>
      <header className="ev-form-head">
        <button className="link-quiet" onClick={() => (event?.slug ? openEvent(event.slug) : go('myEvents'))}><ArrowLeft size={14} className="flip-rtl" /> {event?.slug ? t('Back to the event') : t('My events')}</button>
        <h1>{slug ? t('Edit event') : t('Create an event')}</h1>
        <span className={`ev-save-state is-${autosave.status}`} role="status">{statusText}</span>
        {live && <button className="btn btn-primary" disabled={busy} onClick={saveLive}><Check size={16} /> {t('Save changes')}</button>}
      </header>
      {live && <p className="ev-note">{event.reviewStatus === 'approved' ? t('This event is public: changes show as soon as you save.') : t('This event is waiting for approval. You can still improve it.')}</p>}

      {profileOpen && <OrganizerDialog notify={notify} onClose={() => setProfileOpen(false)} onSaved={setOrganizer} />}
      <div className="ev-form">
        <nav className="ev-steps" aria-label={t('Steps')}>
          <div className="ev-steps-bar" aria-hidden="true"><i style={{ width: `${((index + 1) / STEPS.length) * 100}%` }} /></div>
          <ol>
            {STEPS.map(([key, label], i) => (
              <li key={key}>
                <button className={`${key === step ? 'is-on' : ''} ${tried && key === problemStep ? 'has-problem' : ''}`} aria-current={key === step ? 'step' : undefined} onClick={() => goStep(key)}>
                  <span className="ev-step-no">{tried && key === problemStep ? <CircleAlert size={14} /> : i + 1}</span>
                  <span>{t(label)}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <div className="ev-step">
          {step === 'basics' && (
            <section>
              <h2>{t('The basics')}</h2>
              {organizer && <OrganizerName organizer={organizer} onSaved={setOrganizer} onMore={() => setProfileOpen(true)} />}
              <Field label={t('Event name')} error={err('title')} hint={t('For example: Amman Rapid Open 2026')}>
                <input className="input ev-title-input" dir="auto" maxLength={90} value={form.title} onChange={e => set('title', e.target.value)} autoFocus={!slug} />
              </Field>
              <Field label={t('One-line summary')} error={err('summary')} hint={t('{n} characters left. Shown on the event card.', { n: 160 - form.summary.length })}>
                <input className="input" dir="auto" maxLength={160} value={form.summary} onChange={e => set('summary', e.target.value)} />
              </Field>
              <span className="field-label">{t('Kind of event')}</span>
              <ChoiceCards value={form.kind} onChange={v => set('kind', v)} name={t('Kind of event')}
                options={KINDS.map(k => [k, <Sticker name={k} size={46} />, t(KIND_LABEL[k]), t(KIND_HINT[k])])} />
              <div className="field-row">
                <Field label={t('Time control')} optional>
                  <select className="select" value={form.timeControl} onChange={e => set('timeControl', e.target.value)}>
                    <option value="">—</option>{TIME_CONTROLS.map(c => <option key={c} value={c}>{t(TIME_CONTROL_LABEL[c])}</option>)}
                  </select>
                </Field>
                <Field label={t('Clock')} optional hint={t('For example 15+10')}>
                  <input className="input" dir="ltr" maxLength={40} value={form.timeControlDetail} onChange={e => set('timeControlDetail', e.target.value)} />
                </Field>
                <Field label={t('Rating')} optional>
                  <select className="select" value={form.rated} onChange={e => set('rated', e.target.value)}>
                    <option value="">—</option>{RATED.map(r => <option key={r} value={r}>{t(RATED_LABEL[r])}</option>)}
                  </select>
                </Field>
                <Field label={t('Language')}>
                  <select className="select" value={form.language} onChange={e => set('language', e.target.value)}>
                    <option value="en">{t('English')}</option><option value="ar">{t('Arabic')}</option>
                  </select>
                </Field>
              </div>
              {ROUND_KINDS.has(form.kind) && (
                <fieldset className="ev-fieldset">
                  <legend>{t('How the rounds are played')}</legend>
                  <div className="field-row">
                    <Field label={t('Pairing system')} optional error={err('pairing')}>
                      <select className="select" value={form.pairing} onChange={e => set('pairing', e.target.value)}>
                        <option value="">—</option>{PAIRINGS.map(p => <option key={p} value={p}>{t(PAIRING_LABEL[p])}</option>)}
                      </select>
                    </Field>
                    <Field label={t('Number of rounds')} optional error={err('rounds')}>
                      <input className="input" type="number" min={1} max={99} inputMode="numeric" dir="ltr" value={form.rounds} onChange={e => set('rounds', e.target.value)} />
                    </Field>
                  </div>
                  <Field label={t('Round details')} optional error={err('roundsNote')} hint={t('For example: rounds 1 to 4 on Friday, 5 to 7 on Saturday, 15 minutes between rounds, 30 minutes late and you lose the game.')}>
                    <textarea className="input" dir="auto" rows={3} maxLength={2000} value={form.roundsNote} onChange={e => set('roundsNote', e.target.value)} />
                  </Field>
                </fieldset>
              )}
            </section>
          )}

          {step === 'when' && (
            <section>
              <h2>{t('When and where')}</h2>
              <div className="field-row">
                <Field group label={t('Starts')} error={err('startsAt')}>
                  <DateTimeField label={t('Starts')} invalid={Boolean(err('startsAt'))} value={form.start} min={live ? undefined : todayStamp()}
                    onChange={v => patch({ start: v, ...(v && (!form.end || form.end <= v) ? { end: addHours(v, 4) } : {}) })} />
                </Field>
                <Field group label={t('Ends')} error={err('endsAt')}>
                  <DateTimeField label={t('Ends')} invalid={Boolean(err('endsAt'))} value={form.end} min={form.start} onChange={v => set('end', v)} />
                </Field>
                <Field label={t('Time zone')} error={err('timeZone')} hint={t('Times are shown in this zone, and converted for visitors elsewhere.')}>
                  <select className="select" value={form.timeZone} onChange={e => set('timeZone', e.target.value)}>
                    {[...new Set([form.timeZone, localTimeZone(), ...COMMON_ZONES])].map(z => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
                  </select>
                </Field>
              </div>
              <span className="field-label">{t('Format')}</span>
              <ChoiceCards value={form.mode} onChange={v => set('mode', v)} name={t('Format')}
                options={Object.entries(MODE).map(([k, [, label, hint]]) => [k, <Sticker name={k} size={42} />, t(label), t(hint)])} />
              {form.mode !== 'online' && (
                <fieldset className="ev-fieldset">
                  <legend>{t('Venue')}</legend>
                  <div className="field-row">
                    <Field label={t('Country')} error={err('country')}>
                      <select className="select" value={form.country} onChange={e => set('country', e.target.value)}>
                        <option value="">{t('Choose…')}</option>{countries.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
                      </select>
                    </Field>
                    <Field label={t('City')} error={err('city')}><input className="input" dir="auto" maxLength={80} value={form.city} onChange={e => set('city', e.target.value)} /></Field>
                  </div>
                  <div className="field-row">
                    <Field label={t('Venue name')} error={err('venue')}><input className="input" dir="auto" maxLength={120} placeholder={t('For example: Royal Cultural Centre')} value={form.venue} onChange={e => set('venue', e.target.value)} /></Field>
                    <Field label={t('Address')} optional><input className="input" dir="auto" maxLength={300} value={form.address} onChange={e => set('address', e.target.value)} /></Field>
                  </div>
                  <Field label={t('Google Maps link')} optional error={err('mapUrl')} hint={t('In Google Maps, find the place, press Share and copy the link. Or just type the address.')}>
                    <input className="input" dir="ltr" maxLength={1000} placeholder="https://maps.app.goo.gl/…" value={form.mapUrl} onChange={e => patch({ mapUrl: e.target.value, mapQuery: '' })} />
                  </Field>
                  {(previewQuery || isShortMapLink(mapLink)) && (
                    <div className="ev-map-preview">
                      {previewQuery ? <iframe className="ev-map" title={t('Map preview')} src={mapEmbedUrl(previewQuery)} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
                        : <p className="field-hint">{t('The map appears once the draft is saved.')}</p>}
                    </div>
                  )}
                </fieldset>
              )}
              {form.mode !== 'in_person' && (
                <fieldset className="ev-fieldset">
                  <legend>{t('Online')}</legend>
                  <div className="field-row">
                    <Field label={t('Platform')} error={err('onlinePlatform')}>
                      <select className="select" value={form.onlinePlatform} onChange={e => set('onlinePlatform', e.target.value)}>
                        <option value="">{t('Choose…')}</option>{PLATFORMS.map(p => <option key={p} value={p}>{t(PLATFORM_LABEL[p])}</option>)}
                      </select>
                    </Field>
                    <Field label={t('Link to the game room')} error={err('onlineUrl')} hint={t('The Lichess tournament, team or Zoom link players open.')}>
                      <input className="input" dir="ltr" placeholder="https://lichess.org/swiss/…" value={form.onlineUrl} onChange={e => set('onlineUrl', e.target.value)} />
                    </Field>
                  </div>
                </fieldset>
              )}
            </section>
          )}

          {step === 'join' && (
            <section>
              <h2>{t('Joining')}</h2>
              <ChoiceCards value={form.joinMode} onChange={v => set('joinMode', v)} name={t('How people join')}
                options={Object.entries(JOIN).map(([k, [label, hint]]) => [k, <Sticker name={k} size={42} />, t(label), t(hint)])} />
              {form.joinMode === 'register' && (
                <fieldset className="ev-fieldset">
                  <legend>{t('Registration')}</legend>
                  <div className="field-row">
                    <Field label={t('Max participants')} optional error={err('maxParticipants')} hint={t('Leave empty for no limit.')}>
                      <input className="input" type="number" min={2} max={100000} inputMode="numeric" value={form.maxParticipants} onChange={e => patch({ maxParticipants: e.target.value, ...(e.target.value ? {} : { waitlist: false }) })} />
                    </Field>
                    <Field group label={t('Registration closes')} optional error={err('registrationClosesAt')} hint={t('Empty: when the event starts.')}>
                      <DateTimeField label={t('Registration closes')} clearable placeholder={t('When the event starts')} value={form.closes} max={form.start} onChange={v => set('closes', v)} />
                    </Field>
                  </div>
                  <label className={`check ev-check ${form.maxParticipants ? '' : 'is-disabled'}`}>
                    <input type="checkbox" disabled={!form.maxParticipants} checked={Boolean(form.maxParticipants) && form.waitlist} onChange={e => set('waitlist', e.target.checked)} />
                    <span><b>{t('Waitlist when full')}</b><small>{form.maxParticipants ? t('People can queue; the first in line moves up when someone cancels.') : t('Set a maximum first.')}</small></span>
                  </label>
                  <span className="field-label">{t('Questions on the sign-up form')}</span>
                  <p className="field-hint">{t('Name, email and phone are always asked. Add what else you need:')}</p>
                  <div className="ev-checkgrid">
                    {FORM_FIELDS.map(f => (
                      <label key={f} className="check">
                        <input type="checkbox" checked={form.formFields.includes(f)} onChange={e => set('formFields', e.target.checked ? [...form.formFields, f] : form.formFields.filter(x => x !== f))} />
                        {t(FORM_FIELD_LABEL[f])}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              {form.joinMode === 'external' && (
                <Field label={t('Sign-up link')} error={err('externalUrl')} hint={t('Where people sign up: a Lichess tournament, a form, your website.')}>
                  <input className="input" dir="ltr" placeholder="https://lichess.org/tournament/…" value={form.externalUrl} onChange={e => set('externalUrl', e.target.value)} />
                </Field>
              )}
              {form.joinMode === 'contact' && (
                <fieldset className="ev-fieldset">
                  <legend>{t('How people reach you')}</legend>
                  <p className="field-hint">{t('Fill in one or more. Each one becomes a button on the event page.')}</p>
                  <div className="field-row">
                    <Field label={t('WhatsApp number')} optional hint={t('With the country code, for example +962 79 123 4567.')}>
                      <input className="input" type="tel" dir="ltr" maxLength={40} placeholder="+962 7…" value={form.joinContact.whatsapp || ''} onChange={e => set('joinContact', { ...form.joinContact, whatsapp: e.target.value })} />
                    </Field>
                    <Field label={t('Facebook page')} optional>
                      <input className="input" dir="ltr" maxLength={500} placeholder="https://facebook.com/…" value={form.joinContact.facebook || ''} onChange={e => set('joinContact', { ...form.joinContact, facebook: e.target.value })} />
                    </Field>
                    <Field label={t('Instagram')} optional>
                      <input className="input" dir="ltr" maxLength={500} placeholder="https://instagram.com/…" value={form.joinContact.instagram || ''} onChange={e => set('joinContact', { ...form.joinContact, instagram: e.target.value })} />
                    </Field>
                  </div>
                  {err('joinContact') && <span className="field-error">{err('joinContact')}</span>}
                  <p className="field-hint">{t('When someone confirms, add them in Manage registrations so your list stays in one place.')}</p>
                </fieldset>
              )}
              {(form.joinMode === 'register' || form.joinMode === 'contact') && (
                <label className="check ev-check">
                  <input type="checkbox" checked={form.showRegistered} onChange={e => set('showRegistered', e.target.checked)} />
                  <span><b>{t('Show how many people registered')}</b><small>{form.showRegistered ? t('Visitors see the number and the places left.') : t('Hidden: visitors only see “Few spots left” or “Full”. You still see everyone.')}</small></span>
                </label>
              )}
              <Field label={t('Who can play')} optional hint={t('For example: under 1600, juniors under 18, women only.')}>
                <input className="input" dir="auto" maxLength={200} value={form.eligibility} onChange={e => set('eligibility', e.target.value)} />
              </Field>
            </section>
          )}

          {step === 'money' && (
            <section>
              <h2>{t('Entry fee and prizes')}</h2>
              <div className="segmented" role="radiogroup" aria-label={t('Entry fee')}>
                <button type="button" role="radio" aria-checked={!form.paid} className={!form.paid ? 'is-on' : ''} onClick={() => set('paid', false)}>{t('Free')}</button>
                <button type="button" role="radio" aria-checked={form.paid} className={form.paid ? 'is-on' : ''} onClick={() => set('paid', true)}>{t('Paid')}</button>
              </div>
              {form.paid && (
                <fieldset className="ev-fieldset">
                  <legend>{t('Entry fee')}</legend>
                  <div className="field-row">
                    <Field label={t('Amount')} error={err('price')}><input className="input" type="number" min={0} step="0.5" inputMode="decimal" dir="ltr" value={form.price} onChange={e => set('price', e.target.value)} /></Field>
                    <Field label={t('Currency')} error={err('currency')}>
                      <select className="select" value={form.currency} onChange={e => set('currency', e.target.value)}>
                        {CURRENCIES.map(c => <option key={c.code} value={c.code}>{c.code} · {t(c.name)}</option>)}
                      </select>
                    </Field>
                  </div>
                  <Field label={t('How players pay')} error={err('paymentInfo')} hint={t('Chess Arena does not take the payment. Explain how: at the door, CliQ, bank transfer, or a payment link.')}>
                    <textarea className="input" dir="auto" rows={3} maxLength={2000} value={form.paymentInfo} onChange={e => set('paymentInfo', e.target.value)} />
                  </Field>
                </fieldset>
              )}
              <h3 className="ev-subhead">{t('Prizes')}</h3>
              <Rows rows={form.prizes} onChange={v => set('prizes', v)} max={LIMITS.prizes} empty={t('No prizes yet. First, second and third show as a podium.')} addLabel={t('Add a prize')}
                render={(row, update, i) => (<>
                  <input className="input ev-row-short" dir="auto" maxLength={60} aria-label={t('Place')} placeholder={[t('1st place'), t('2nd place'), t('3rd place')][i] || t('Best junior')} value={row.place || ''} onChange={e => update({ place: e.target.value })} />
                  <input className="input" dir="auto" maxLength={120} aria-label={t('Prize')} placeholder={t('For example: 100 JD and a trophy')} value={row.reward || ''} onChange={e => update({ reward: e.target.value })} />
                </>)} />
              {err('prizes') && <span className="field-error">{err('prizes')}</span>}
              <Field label={t('Note about prizes')} optional><input className="input" dir="auto" maxLength={300} value={form.prizeNote} onChange={e => set('prizeNote', e.target.value)} placeholder={t('For example: prizes are not shared')} /></Field>
            </section>
          )}

          {step === 'details' && (
            <section>
              <h2>{t('Details and schedule')}</h2>
              <Field label={t('About the event')} optional hint={t('What to expect, the format, what to bring. **Bold** and lists work.')}>
                <textarea className="input" dir="auto" rows={7} maxLength={20000} value={form.description} onChange={e => set('description', e.target.value)} />
              </Field>
              <Field label={t('Rules')} optional hint={t('Pairing system, tie-breaks, arrival time, phones, fair play.')}>
                <textarea className="input" dir="auto" rows={6} maxLength={20000} value={form.rules} onChange={e => set('rules', e.target.value)} />
              </Field>
              <h3 className="ev-subhead">{t('Schedule')}</h3>
              <Rows rows={form.schedule} onChange={v => set('schedule', v)} max={LIMITS.schedule} empty={t('Add rounds, breaks and the prize giving.')} addLabel={t('Add to the schedule')}
                render={(row, update) => (<>
                  <div className="ev-row-time"><DateTimeField compact label={t('Time')} placeholder={t('Time')} value={row.at || ''} min={form.start} max={form.end} onChange={v => update({ at: v })} /></div>
                  <input className="input" dir="auto" maxLength={120} aria-label={t('What happens')} placeholder={t('For example: Round 1')} value={row.title || ''} onChange={e => update({ title: e.target.value })} />
                </>)} />
              {err('schedule') && <span className="field-error">{err('schedule')}</span>}
              {event?.reviewStatus === 'approved' && (
                <Field label={t('Event status')} hint={t('Cancelling or postponing emails everyone registered.')}>
                  <select className="select" value={form.status} onChange={e => set('status', e.target.value)}>
                    <option value="scheduled">{t('Going ahead')}</option><option value="postponed">{t('Postponed')}</option>
                    <option value="cancelled">{t('Cancelled')}</option><option value="finished">{t('Finished')}</option>
                  </select>
                </Field>
              )}
            </section>
          )}

          {step === 'media' && (
            <section>
              <h2>{t('Photos and links')}</h2>
              <span className="field-label">{t('Poster')}</span>
              <div className="ev-cover-field">
                {form.coverImage ? <img src={form.coverImage} alt="" /> : <span className="ev-cover-empty"><ImagePlus size={22} /><small>{t('A wide picture works best (16:9)')}</small></span>}
                <span className="ev-cover-actions">
                  <label className="btn btn-sm"><Upload size={14} /> {uploading === 'cover' ? t('Uploading…') : form.coverImage ? t('Replace') : t('Upload a poster')}
                    <input hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={e => upload(e.target.files[0], 'cover')} />
                  </label>
                  {form.coverImage && <button type="button" className="btn btn-sm btn-quiet" onClick={() => set('coverImage', '')}>{t('Remove')}</button>}
                  {!form.coverImage && <small className="field-hint">{t('No poster? We set the title in the club colours for you.')}</small>}
                </span>
              </div>
              <span className="field-label">{t('Gallery')} <i>{t('optional')}</i></span>
              <div className="ev-gallery-field">
                {form.gallery.map((item, i) => (
                  <span key={`${item.url}-${i}`} className="ev-gallery-item">
                    {item.type === 'image' && <img src={item.url} alt="" />}
                    {item.type === 'video' && <video src={item.url} muted preload="metadata" />}
                    {item.type === 'youtube' && <img src={`https://i.ytimg.com/vi/${youtubeId(item.url)}/mqdefault.jpg`} alt="" />}
                    {item.type !== 'image' && <span className="ev-gallery-type">{item.type === 'youtube' ? <Youtube size={13} /> : '▶'}</span>}
                    <button type="button" aria-label={t('Remove')} onClick={() => set('gallery', form.gallery.filter((_, j) => j !== i))}><Trash2 size={13} /></button>
                  </span>
                ))}
                {form.gallery.length < LIMITS.gallery && (
                  <label className="ev-gallery-add">
                    <Plus size={18} /><small>{uploading === 'gallery' ? t('Uploading…') : t('Photo or video')}</small>
                    <input hidden type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" onChange={e => upload(e.target.files[0], 'gallery')} />
                  </label>
                )}
              </div>
              <div className="ev-inline-add">
                <input className="input" dir="ltr" placeholder={t('Paste a YouTube link')} value={youtube} onChange={e => setYoutube(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addYoutube(); } }} />
                <button type="button" className="btn btn-sm" onClick={addYoutube}><Youtube size={14} /> {t('Add video')}</button>
              </div>
              {err('gallery') && <span className="field-error">{err('gallery')}</span>}

              <h3 className="ev-subhead">{t('Links and contact')}</h3>
              <p className="field-hint">{t('Empty fields use your organizer profile.')}</p>
              <div className="field-row">
                {[...Object.keys(SOCIAL_NETWORKS), 'website'].map(key => (
                  <Field key={key} label={key === 'website' ? t('Website') : SOCIAL_NETWORKS[key].label} optional>
                    <input className="input" dir="ltr" placeholder={organizer?.socials?.[key] || (key === 'website' ? organizer?.website : '') || 'https://'} value={form.socials[key] || ''} onChange={e => set('socials', { ...form.socials, [key]: e.target.value })} />
                  </Field>
                ))}
              </div>
              {err('socials') && <span className="field-error">{err('socials')}</span>}
              <div className="field-row">
                <Field label={t('Contact email')} optional error={err('contactEmail')}><input className="input" type="email" dir="ltr" placeholder={organizer?.contactEmail || ''} value={form.contactEmail} onChange={e => set('contactEmail', e.target.value)} /></Field>
                <Field label={t('Contact phone')} optional error={err('contactPhone')}><input className="input" type="tel" dir="ltr" placeholder={organizer?.contactPhone || ''} value={form.contactPhone} onChange={e => set('contactPhone', e.target.value)} /></Field>
              </div>
            </section>
          )}

          {step === 'review' && (
            <section>
              <h2>{t('Review and send')}</h2>
              <div className="ev-final">
                <div className="ev-review-card">
                  <span className="field-label"><Eye size={14} /> {t('How the card looks')}</span>
                  <EventCard event={preview} href="#" onOpen={e => e.preventDefault()} />
                </div>
                <div className="ev-checklist">
                  {problemField ? (
                    <div className="ev-check-problem" role="alert">
                      <CircleAlert size={18} />
                      <span><b>{t('One thing to fix first')}</b>{t(problem[problemField])}</span>
                      <button className="btn btn-sm" onClick={() => goStep(problemStep)}>{t('Go to “{step}”', { step: t(STEPS.find(([k]) => k === problemStep)[1]) })}</button>
                    </div>
                  ) : (
                    <div className="ev-check-ok"><Check size={18} /> <span><b>{t('Everything needed is filled in.')}</b>{live ? t('Save to publish your changes.') : organizer?.verified ? t('You are a verified organizer: it goes live as soon as you send it.') : t('An admin checks new events, usually within a day. We will email you.')}</span></div>
                  )}
                  <ul className="ev-tips">
                    {!form.coverImage && <li><ImagePlus size={14} /> {t('A poster gets more people to open the event.')}</li>}
                    {!form.description && <li><Link2 size={14} /> {t('A few lines about the event help people decide.')}</li>}
                    {form.mode !== 'online' && !form.mapUrl && <li><MapPin size={14} /> {t('A map link saves players getting lost.')}</li>}
                    {form.joinMode === 'register' && !form.maxParticipants && <li><Users size={14} /> {t('No limit on places: is that right?')}</li>}
                  </ul>
                  {live ? (
                    <button className="btn btn-primary btn-lg" disabled={busy} onClick={saveLive}><Check size={17} /> {t('Save changes')}</button>
                  ) : (
                    <button className="btn btn-primary btn-lg" disabled={busy || !form.title.trim()} onClick={send}>
                      <Send size={17} /> {organizer?.verified ? t('Publish the event') : t('Send for review')}
                    </button>
                  )}
                  {!live && <p className="field-hint"><Lock size={12} /> {t('Until then, only you can see it.')}</p>}
                </div>
              </div>
            </section>
          )}

          <footer className="ev-step-nav">
            {index > 0 ? <button className="btn btn-quiet" onClick={() => goStep(STEPS[index - 1][0])}><ArrowLeft size={15} className="flip-rtl" /> {t('Back')}</button> : <span />}
            {index < STEPS.length - 1 && <button className="btn" onClick={() => goStep(STEPS[index + 1][0])}>{t('Next')}: {t(STEPS[index + 1][1])} <ArrowRight size={15} className="flip-rtl" /></button>}
          </footer>
        </div>
      </div>
    </div>
  );
}
