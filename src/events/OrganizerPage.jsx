import React, { useEffect, useState } from 'react';
import { ArrowLeft, BadgeCheck, Globe, Mail, Phone, Send } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { t, tn } from '../i18n.js';
import { EmptyState } from '../ui/common.jsx';
import { inAppClick } from '../app/Nav.jsx';
import { pathFor } from '../app/routes.js';
import { ORGANIZER_TYPE_LABEL } from './organizer.js';
import { countryName, flag } from './format.js';
import { EventGrid } from './EventsPage.jsx';
import { SocialLinks } from './EventPage.jsx';
import Sticker from './Illustrations.jsx';

/** An organizer's public page: who they are, whether we verified them, and every event they ran. */
export default function OrganizerPage({ handle, go, openEvent, setTitle }) {
  const [org, setOrg] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('upcoming');
  useEffect(() => {
    api(`/api/organizers/${enc(handle)}`).then(o => { setOrg(o); setTitle?.(o.name); if (!o.upcoming.length) setTab('past'); }).catch(e => setError(e.status === 404 ? 'missing' : e.message));
  }, [handle]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error === 'missing') return <div className="page"><EmptyState page glyph={<Sticker name="empty" size={96} play="loop" />} title={t('Organizer not found')} action={<button className="btn btn-primary" onClick={() => go('events')}>{t('See all events')}</button>} /></div>;
  if (error) return <div className="page"><p className="field-error">{error}</p></div>;
  if (!org) return <div className="page loading" aria-busy="true"><span className="spinner" /></div>;
  const since = new Date(org.createdAt).getFullYear();
  const where = [org.city, countryName(org.country)].filter(Boolean).join(t(', '));
  const events = tab === 'upcoming' ? org.upcoming : org.past;
  return (
    <div className="page ev-org-page">
      <nav className="crumbs"><a className="link-quiet" href={pathFor({ view: 'events' })} onClick={e => inAppClick(e, () => go('events'))}><ArrowLeft size={14} className="flip-rtl" /> {t('Chess events')}</a></nav>
      <header className="ev-org-hero">
        <span className="ev-org-logo is-huge">{org.logo ? <img src={org.logo} alt="" /> : <span aria-hidden="true">{org.name.slice(0, 1)}</span>}</span>
        <div className="ev-org-intro">
          <span className="eyebrow">{t(ORGANIZER_TYPE_LABEL[org.type] || 'Organizer')}{where ? ` · ${flag(org.country)} ${where}` : ''}</span>
          <h1 dir="auto">{org.name} {org.verified && <BadgeCheck size={26} className="ev-verified" aria-label={t('Verified organizer')} />}</h1>
          {org.verified && <p className="ev-org-verified"><BadgeCheck size={15} /> {t('Verified organizer: Chess Arena has confirmed who runs it.')}</p>}
          {org.bio && <p className="ev-org-bio" dir="auto">{org.bio}</p>}
          <div className="ev-org-contact">
            {org.contactEmail && <a className="btn btn-sm btn-quiet" href={`mailto:${org.contactEmail}`}><Mail size={14} /> {t('Email')}</a>}
            {org.contactPhone && <a className="btn btn-sm btn-quiet" href={`tel:${org.contactPhone.replace(/[^\d+]/g, '')}`} dir="ltr"><Phone size={14} /> {org.contactPhone}</a>}
            {org.contactPhone && <a className="btn btn-sm btn-quiet" href={`https://wa.me/${org.contactPhone.replace(/[^\d]/g, '')}`} target="_blank" rel="noreferrer"><Send size={14} /> {t('WhatsApp')}</a>}
            {org.website && <a className="btn btn-sm btn-quiet" href={org.website} target="_blank" rel="noreferrer noopener"><Globe size={14} /> {t('Website')}</a>}
            <SocialLinks socials={org.socials} />
          </div>
        </div>
        <dl className="ev-org-stats">
          <div><dt>{t('Completed events')}</dt><dd>{org.completed}</dd></div>
          <div><dt>{t('Upcoming')}</dt><dd>{org.upcomingCount}</dd></div>
          {org.players != null && <div><dt>{t('Players hosted')}</dt><dd>{org.players}</dd></div>}
          <div><dt>{t('On Chess Arena since')}</dt><dd>{since}</dd></div>
        </dl>
      </header>
      <div className="segmented" role="tablist">
        <button role="tab" aria-selected={tab === 'upcoming'} className={tab === 'upcoming' ? 'is-on' : ''} onClick={() => setTab('upcoming')}>{t('Upcoming')} ({org.upcoming.length})</button>
        <button role="tab" aria-selected={tab === 'past'} className={tab === 'past' ? 'is-on' : ''} onClick={() => setTab('past')}>{t('Past events')} ({org.past.length})</button>
      </div>
      {events.length ? <EventGrid events={events} openEvent={openEvent} /> : (
        <EmptyState glyph={<Sticker name="camp" size={96} play="loop" />} title={tab === 'upcoming' ? t('No upcoming events') : t('No past events yet')}>
          {tab === 'upcoming' ? tn(org.past.length, 'They ran {n} event before.', 'They ran {n} events before.') : ''}
        </EmptyState>
      )}
    </div>
  );
}
