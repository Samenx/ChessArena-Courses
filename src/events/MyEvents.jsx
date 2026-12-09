import React, { useEffect, useState } from 'react';
import { BadgeCheck, CalendarPlus, Eye, PencilLine, Upload, Users } from 'lucide-react';
import { api, uploadFile } from '../app/api.js';
import { t, tn } from '../i18n.js';
import { Dialog, EmptyState } from '../ui/common.jsx';
import { inAppClick } from '../app/Nav.jsx';
import { pathFor } from '../app/routes.js';
import { SOCIAL_NETWORKS } from '../branding/site.js';
import { ORGANIZER_TYPES, ORGANIZER_TYPE_LABEL } from './organizer.js';
import { allCountries, shortDate } from './format.js';
import { Poster, PhaseBadge } from './EventCard.jsx';
import Sticker from './Illustrations.jsx';

const REVIEW_LABEL = { draft: 'Draft', pending: 'Waiting for approval', approved: 'Public', rejected: 'Changes needed' };

/** The organizer's public profile: name, logo, about, contact and social links. */
export function OrganizerDialog({ onClose, onSaved, notify }) {
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const countries = React.useMemo(() => allCountries(), []);
  useEffect(() => { api('/api/organizers/me').then(setForm).catch(e => setError({ message: e.message })); }, []);
  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const save = async e => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const saved = await api('/api/organizers/me', { method: 'PUT', body: form });
      notify(t('Organizer profile saved.'));
      onSaved?.(saved);
      onClose();
    } catch (err) { setError({ field: err.data?.field, message: err.message }); } finally { setBusy(false); }
  };
  const logo = async file => {
    if (!file) return;
    try { set('logo', (await uploadFile(file)).url); } catch (err) { notify(err.message); }
  };
  const fieldError = name => (error?.field === name ? <span className="field-error">{error.message}</span> : null);
  return (
    <Dialog title={t('Organizer profile')} onClose={onClose} wide
      footer={<><button className="btn btn-quiet" type="button" onClick={onClose}>{t('Cancel')}</button><button className="btn btn-primary" form="ev-organizer" disabled={busy || !form}>{t('Save profile')}</button></>}>
      {!form ? <span className="spinner" /> : (
        <form id="ev-organizer" className="ev-organizer-form" onSubmit={save}>
          <p className="field-hint">{t('Every event you organize shows this profile. Players can see your past events and how many you completed.')}</p>
          <div className="ev-org-logo-field">
            <span className="ev-org-logo is-big">{form.logo ? <img src={form.logo} alt="" /> : <span aria-hidden="true">{(form.name || '?').slice(0, 1)}</span>}</span>
            <label className="btn btn-sm"><Upload size={14} /> {form.logo ? t('Replace logo') : t('Upload a logo')}<input hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={e => logo(e.target.files[0])} /></label>
            {form.logo && <button type="button" className="btn btn-sm btn-quiet" onClick={() => set('logo', '')}>{t('Remove')}</button>}
            {form.verified && <span className="ev-tag-verified"><BadgeCheck size={14} /> {t('Verified')}</span>}
          </div>
          <div className="field-row">
            <label className="field"><span className="field-label">{t('Name')}</span><input className="input" dir="auto" maxLength={200} required value={form.name} onChange={e => set('name', e.target.value)} />{fieldError('name')}</label>
            <label className="field"><span className="field-label">{t('Who you are')}</span>
              <select className="select" value={form.type} onChange={e => set('type', e.target.value)}>{ORGANIZER_TYPES.map(k => <option key={k} value={k}>{t(ORGANIZER_TYPE_LABEL[k])}</option>)}</select>
            </label>
          </div>
          <label className="field"><span className="field-label">{t('Profile address')}</span>
            <span className="ev-handle"><span dir="ltr">{window.location.host}/organizers/</span><input className="input" dir="ltr" maxLength={30} value={form.handle} onChange={e => set('handle', e.target.value.toLowerCase())} /></span>
            {fieldError('handle')}
          </label>
          <label className="field"><span className="field-label">{t('About')} <i>{t('optional')}</i></span><textarea className="input" dir="auto" rows={3} maxLength={1500} value={form.bio} onChange={e => set('bio', e.target.value)} /></label>
          <div className="field-row">
            <label className="field"><span className="field-label">{t('Country')} <i>{t('optional')}</i></span>
              <select className="select" value={form.country} onChange={e => set('country', e.target.value)}><option value="">—</option>{countries.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
            </label>
            <label className="field"><span className="field-label">{t('City')} <i>{t('optional')}</i></span><input className="input" dir="auto" maxLength={80} value={form.city} onChange={e => set('city', e.target.value)} /></label>
          </div>
          <div className="field-row">
            <label className="field"><span className="field-label">{t('Contact email')} <i>{t('optional')}</i></span><input className="input" type="email" dir="ltr" value={form.contactEmail} onChange={e => set('contactEmail', e.target.value)} />{fieldError('contactEmail')}</label>
            <label className="field"><span className="field-label">{t('Contact phone')} <i>{t('optional')}</i></span><input className="input" type="tel" dir="ltr" value={form.contactPhone} onChange={e => set('contactPhone', e.target.value)} />{fieldError('contactPhone')}</label>
            <label className="field"><span className="field-label">{t('Website')} <i>{t('optional')}</i></span><input className="input" dir="ltr" placeholder="https://" value={form.website} onChange={e => set('website', e.target.value)} />{fieldError('website')}</label>
          </div>
          <div className="field-row">
            {Object.entries(SOCIAL_NETWORKS).map(([key, net]) => (
              <label key={key} className="field"><span className="field-label">{net.label} <i>{t('optional')}</i></span><input className="input" dir="ltr" placeholder="https://" value={form.socials?.[key] || ''} onChange={e => set('socials', { ...form.socials, [key]: e.target.value })} /></label>
            ))}
          </div>
          {fieldError('socials')}
          {error && !['name', 'handle', 'contactEmail', 'contactPhone', 'website', 'socials'].includes(error.field) && <p className="field-error" role="alert">{error.message}</p>}
          {!form.verified && <p className="field-hint"><BadgeCheck size={13} /> {t('Verified organizers get a badge and their events go live without waiting. Chess Arena verifies clubs and organizers it has confirmed; ask through Help and support.')}</p>}
        </form>
      )}
    </Dialog>
  );
}

/** Events I organize and events I'm going to. */
export default function MyEvents({ go, notify, openEvent, openEdit, openManage, openOrganizer }) {
  const [tab, setTab] = useState('organizing');
  const [mine, setMine] = useState(null);
  const [going, setGoing] = useState(null);
  const [profile, setProfile] = useState(false);
  const load = () => {
    api('/api/chess-events/mine').then(setMine).catch(e => notify(e.message));
    api('/api/chess-events/registered').then(d => setGoing(d.events)).catch(() => setGoing([]));
  };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps
  const link = (view, slug, action) => ({ href: pathFor({ view, activeId: slug }), onClick: e => inAppClick(e, () => action(slug)) });
  const organizer = mine?.organizer;
  return (
    <div className="page ev-mine">
      <header className="page-head">
        <div>
          <h1>{t('My events')}</h1>
          {organizer && (
            <p className="lede ev-mine-org">
              {t('Organizing as')} <a className="link" {...link('organizer', organizer.handle, openOrganizer)}>{organizer.name}</a>
              {organizer.verified && <span className="ev-tag-verified"><BadgeCheck size={14} /> {t('Verified')}</span>}
              <button className="link-quiet" onClick={() => setProfile(true)}>{t('Edit profile')}</button>
            </p>
          )}
        </div>
        <button className="btn btn-primary" onClick={() => go('eventNew')}><CalendarPlus size={16} /> {t('Create an event')}</button>
      </header>
      <div className="segmented" role="tablist">
        <button role="tab" aria-selected={tab === 'organizing'} className={tab === 'organizing' ? 'is-on' : ''} onClick={() => setTab('organizing')}>{t('Organizing')}{mine ? ` (${mine.events.length})` : ''}</button>
        <button role="tab" aria-selected={tab === 'going'} className={tab === 'going' ? 'is-on' : ''} onClick={() => setTab('going')}>{t('Going to')}{going ? ` (${going.length})` : ''}</button>
      </div>

      {tab === 'organizing' && (!mine ? <span className="spinner" /> : mine.events.length === 0 ? (
        <EmptyState glyph={<Sticker name="tournament" size={96} play="loop" />} title={t('You have not organized an event yet')} action={<button className="btn btn-primary" onClick={() => go('eventNew')}><CalendarPlus size={16} /> {t('Create an event')}</button>}>
          {t('A tournament, a simul or a club night: put it on the board in a few minutes.')}
        </EmptyState>
      ) : (
        <ul className="ev-mine-list">
          {mine.events.map(event => (
            <li key={event.id} className="ev-mine-row">
              <a className="ev-mine-thumb" {...link('event', event.slug, openEvent)}><Poster event={event} /></a>
              <span className="ev-mine-main">
                <a className="ev-mine-title" dir="auto" {...link('event', event.slug, openEvent)}>{event.title}</a>
                <span className="muted">{event.startsAt ? shortDate(event) : t('No date yet')}{event.reviewStatus === 'approved' ? ` · ${tn(event.confirmed, '{n} registered', '{n} registered')}${event.waitlisted ? ` · ${tn(event.waitlisted, '{n} waiting', '{n} waiting')}` : ''}` : ''}</span>
                <span className="ev-mine-tags">
                  <span className={`ev-review is-${event.reviewStatus}`}>{t(REVIEW_LABEL[event.reviewStatus])}</span>
                  {event.reviewStatus === 'approved' && <PhaseBadge phase={event.phase} />}
                </span>
                {event.reviewStatus === 'rejected' && event.reviewNote && <small className="ev-review-note" dir="auto">{t('The reviewer wrote')}: {event.reviewNote}</small>}
              </span>
              <span className="ev-mine-actions">
                <a className="btn btn-sm btn-quiet" {...link('event', event.slug, openEvent)}><Eye size={14} /> {t('View')}</a>
                <a className="btn btn-sm" {...link('eventEdit', event.slug, openEdit)}><PencilLine size={14} /> {t('Edit')}</a>
                {event.reviewStatus === 'approved' && (event.joinMode === 'register' || event.joinMode === 'contact') && <a className="btn btn-sm btn-primary" {...link('eventManage', event.slug, openManage)}><Users size={14} /> {t('Registrations')}</a>}
              </span>
            </li>
          ))}
        </ul>
      ))}

      {tab === 'going' && (!going ? <span className="spinner" /> : going.length === 0 ? (
        <EmptyState glyph={<Sticker name="register" size={96} play="loop" />} title={t('No events yet')} action={<button className="btn btn-primary" onClick={() => go('events')}>{t('Find an event')}</button>}>{t('Events you register for show here.')}</EmptyState>
      ) : (
        <ul className="ev-mine-list">
          {going.map(event => (
            <li key={event.id} className="ev-mine-row">
              <a className="ev-mine-thumb" {...link('event', event.slug, openEvent)}><Poster event={event} /></a>
              <span className="ev-mine-main">
                <a className="ev-mine-title" dir="auto" {...link('event', event.slug, openEvent)}>{event.title}</a>
                <span className="muted">{shortDate(event)} · {event.city || event.organizer?.name}</span>
                <span className="ev-mine-tags">
                  <span className={`ev-review ${event.myState === 'confirmed' ? 'is-approved' : 'is-pending'}`}>{event.myState === 'confirmed' ? t('Registered') : t('On the waitlist')}</span>
                  <PhaseBadge phase={event.phase} />
                </span>
              </span>
            </li>
          ))}
        </ul>
      ))}
      {profile && <OrganizerDialog notify={notify} onClose={() => setProfile(false)} onSaved={load} />}
    </div>
  );
}
