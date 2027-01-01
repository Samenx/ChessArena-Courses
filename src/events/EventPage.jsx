import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, CalendarDays, CalendarPlus, Check, ChevronDown, Clock, Copy, ExternalLink, Facebook, Globe, Instagram, Languages, ListOrdered, Mail,
  MapPin, Medal, MessageCircle, Monitor, Navigation, PencilLine, Phone, Send, Share2, ShieldCheck, Ticket, Trophy, Users, Youtube,
} from 'lucide-react';
import { api, enc } from '../app/api.js';
import { t, tn } from '../i18n.js';
import { Dialog, EmptyState } from '../ui/common.jsx';
import Prose from '../ui/Prose.jsx';
import useConfirm from '../ui/useConfirm.jsx';
import { inAppClick } from '../app/Nav.jsx';
import { pathFor } from '../app/routes.js';
import { JOINABLE, spotsLeft } from './status.js';
import { PLATFORM_LABEL, RATED_LABEL, youtubeId } from './validate.js';
import { ORGANIZER_TYPE_LABEL } from './organizer.js';
import { mapEmbedUrl, directionsUrl } from './maps.js';
import { googleCalendarUrl, icsFile } from './calendar.js';
import { countryName, dateRange, differentZone, flag, kindLine, money, placeLine, roundsLine, sameDay, timeOf, viewerZone, zoneCity } from './format.js';
import { PhaseBadge, Poster, VerifiedMark } from './EventCard.jsx';
import Sticker from './Illustrations.jsx';
import AnswerFields from './AnswerFields.jsx';

const REVIEW_BANNER = {
  draft: ['Draft', 'Only you can see this event. Send it for review when it is ready.'],
  pending: ['Waiting for approval', 'An admin is reviewing this event. It will be public once approved.'],
  rejected: ['Not approved yet', 'Change what the reviewer asked for, then send it again.'],
};

function relative(iso) {
  const diff = new Date(iso).getTime() - Date.now();
  const lang = document.documentElement.lang === 'ar' ? 'ar' : 'en';
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const hours = Math.round(diff / 3600000);
  if (Math.abs(hours) < 48) return rtf.format(hours, 'hour');
  return rtf.format(Math.round(diff / 86400000), 'day');
}

/** Photos, uploaded videos and YouTube videos: one large view and a row of thumbnails. */
function Gallery({ event }) {
  const items = useMemo(() => [...(event.coverImage ? [{ type: 'image', url: event.coverImage }] : []), ...(event.gallery || [])], [event]);
  const [index, setIndex] = useState(0);
  const item = items[index];
  if (!item) return <div className="ev-hero-media"><Poster event={event} /></div>;
  const yt = item.type === 'youtube' ? youtubeId(item.url) : '';
  return (
    <div className="ev-hero-media">
      <div className="ev-stage">
        {item.type === 'image' && <img src={item.url} alt="" />}
        {item.type === 'video' && <video src={item.url} controls playsInline preload="metadata" />}
        {yt && <iframe src={`https://www.youtube-nocookie.com/embed/${yt}`} title={t('Video')} allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" loading="lazy" />}
      </div>
      {items.length > 1 && (
        <div className="ev-thumbs" role="tablist" aria-label={t('Photos and videos')}>
          {items.map((it, i) => (
            <button key={`${it.url}-${i}`} role="tab" aria-selected={i === index} className={i === index ? 'is-on' : ''} onClick={() => setIndex(i)} aria-label={t('Item {n}', { n: i + 1 })}>
              {it.type === 'image' && <img src={it.url} alt="" loading="lazy" />}
              {it.type === 'video' && <span className="ev-thumb-play">▶</span>}
              {it.type === 'youtube' && <img src={`https://i.ytimg.com/vi/${youtubeId(it.url)}/mqdefault.jpg`} alt="" loading="lazy" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** "Add to calendar" and "Share": small menus that close on a click elsewhere. */
function Menu({ label, icon, children }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const close = () => setOpen(false);
    const id = setTimeout(() => document.addEventListener('click', close), 0);
    return () => { clearTimeout(id); document.removeEventListener('click', close); };
  }, [open]);
  return (
    <span className="ev-menu">
      <button className="btn btn-sm btn-quiet" aria-expanded={open} onClick={() => setOpen(o => !o)}>{icon} {label} <ChevronDown size={13} /></button>
      {open && <span className="ev-menu-list" role="menu">{children}</span>}
    </span>
  );
}

function CalendarMenu({ event, pageUrl }) {
  const download = () => {
    const blob = new Blob([icsFile(event, pageUrl)], { type: 'text/calendar;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${event.slug || 'event'}.ics`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  return (
    <Menu label={t('Add to calendar')} icon={<CalendarPlus size={15} />}>
      <a role="menuitem" href={googleCalendarUrl(event, pageUrl)} target="_blank" rel="noreferrer">{t('Google Calendar')}</a>
      <button role="menuitem" onClick={download}>{t('Apple, Outlook and others (.ics)')}</button>
    </Menu>
  );
}

function ShareMenu({ event, pageUrl, notify }) {
  const text = `${event.title} · ${dateRange(event)}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(pageUrl); notify(t('Link copied.')); } catch { notify(t('Could not copy the link.')); }
  };
  if (typeof navigator !== 'undefined' && navigator.share && window.matchMedia?.('(pointer: coarse)').matches) {
    return <button className="btn btn-sm btn-quiet" onClick={() => navigator.share({ title: event.title, text, url: pageUrl }).catch(() => {})}><Share2 size={15} /> {t('Share')}</button>;
  }
  return (
    <Menu label={t('Share')} icon={<Share2 size={15} />}>
      <a role="menuitem" href={`https://wa.me/?text=${enc(`${text}\n${pageUrl}`)}`} target="_blank" rel="noreferrer">{t('WhatsApp')}</a>
      <a role="menuitem" href={`https://www.facebook.com/sharer/sharer.php?u=${enc(pageUrl)}`} target="_blank" rel="noreferrer">{t('Facebook')}</a>
      <a role="menuitem" href={`https://t.me/share/url?url=${enc(pageUrl)}&text=${enc(text)}`} target="_blank" rel="noreferrer">{t('Telegram')}</a>
      <button role="menuitem" onClick={copy}><Copy size={14} /> {t('Copy link')}</button>
    </Menu>
  );
}

/** The sign-up form: name, email and phone, plus the questions the organizer asked for. */
function RegisterDialog({ event, user, onClose, onDone }) {
  const [form, setForm] = useState({ name: user?.name || '', email: user?.email || '', phone: '', answers: {} });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const answer = (key, value) => setForm(f => ({ ...f, answers: { ...f.answers, [key]: value } }));
  const waitlist = event.phase === 'waitlist';
  const submit = async e => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const result = await api(`/api/chess-events/${enc(event.id)}/register`, { method: 'POST', body: form });
      onDone(result);
    } catch (err) {
      setError({ field: err.data?.field, message: err.message });
    } finally { setBusy(false); }
  };
  const fieldError = name => (error?.field === name ? <span className="field-error">{error.message}</span> : null);
  return (
    <Dialog title={waitlist ? t('Join the waitlist') : t('Register for {title}', { title: event.title })} onClose={onClose}
      footer={<><button className="btn btn-quiet" type="button" onClick={onClose}>{t('Cancel')}</button><button className="btn btn-primary" form="ev-register" disabled={busy}>{busy ? t('Sending…') : waitlist ? t('Join the waitlist') : t('Confirm registration')}</button></>}>
      <form id="ev-register" className="ev-register" onSubmit={submit}>
        {waitlist && <p className="ev-note">{t('The event is full. If someone cancels, the first person on the waitlist gets the place.')}</p>}
        <label className="field"><span className="field-label">{t('Full name')}</span><input className="input" required autoComplete="name" value={form.name} onChange={e => set('name', e.target.value)} />{fieldError('name')}</label>
        <div className="field-row">
          <label className="field"><span className="field-label">{t('Email')}</span><input className="input" type="email" dir="ltr" required autoComplete="email" value={form.email} onChange={e => set('email', e.target.value)} />{fieldError('email')}</label>
          <label className="field"><span className="field-label">{t('Phone')}</span><input className="input" type="tel" dir="ltr" required autoComplete="tel" placeholder="+962 7…" value={form.phone} onChange={e => set('phone', e.target.value)} />{fieldError('phone')}</label>
        </div>
        <AnswerFields fields={event.formFields} answers={form.answers} onAnswer={answer} fieldError={fieldError} />
        {error && !['name', 'email', 'phone', ...(event.formFields || [])].includes(error.field) && <p className="field-error" role="alert">{error.message}</p>}
        <p className="field-hint">{t('Only the organizer sees your details. They are never shown on the page.')}</p>
      </form>
    </Dialog>
  );
}

/** The box beside the poster: price, places, and the one thing to do next. */
function JoinBox({ event, user, onRegister, onLeave, onSignIn, pageUrl }) {
  const counted = event.showRegistered !== false && event.confirmed != null;
  const left = spotsLeft(event);
  const max = counted ? Number(event.maxParticipants) || 0 : 0;
  const mine = event.mine;
  const ended = event.phase === 'finished' || event.phase === 'cancelled';
  const platform = PLATFORM_LABEL[event.onlinePlatform];
  let action;
  if (event.joinMode === 'register') {
    if (mine?.state === 'confirmed') {
      action = (
        <div className="ev-joined">
          <Sticker name="registered" play="once" size={64} />
          <span className="ev-joined-mark"><Check size={18} /> {t('You are registered')}</span>
          {!ended && <CalendarMenu event={event} pageUrl={pageUrl} />}
          {!ended && event.phase !== 'live' && <button className="link-quiet ev-leave" onClick={onLeave}>{t('Cancel my registration')}</button>}
        </div>
      );
    } else if (mine?.state === 'waitlisted') {
      action = (
        <div className="ev-joined is-waiting">
          <Sticker name="waitlisted" play="once" size={64} />
          <span className="ev-joined-mark"><Clock size={18} /> {t('You are number {n} on the waitlist', { n: mine.position })}</span>
          <span className="field-hint">{t('If a place opens up and you are first, it is yours. Check here or in My events.')}</span>
          <button className="link-quiet ev-leave" onClick={onLeave}>{t('Leave the waitlist')}</button>
        </div>
      );
    } else if (JOINABLE.has(event.phase)) {
      action = <button className="btn btn-primary btn-lg btn-block" onClick={user ? onRegister : onSignIn}><Ticket size={17} /> {event.phase === 'waitlist' ? t('Join the waitlist') : t('Register')}</button>;
    } else {
      action = <p className="ev-closed">{ended ? t(event.phase === 'cancelled' ? 'This event was cancelled.' : 'This event has finished.') : event.phase === 'postponed' ? t('Postponed: the new date will be announced here.') : t('Registration is closed.')}</p>;
    }
  } else if (event.joinMode === 'external' && event.externalUrl) {
    action = ended ? <p className="ev-closed">{t(event.phase === 'cancelled' ? 'This event was cancelled.' : 'This event has finished.')}</p> : (
      <a className="btn btn-primary btn-lg btn-block" href={event.externalUrl} target="_blank" rel="noreferrer noopener">
        {platform && event.mode !== 'in_person' ? t('Join on {platform}', { platform: t(platform) }) : t('Sign up on the organizer’s page')} <ExternalLink size={15} />
      </a>
    );
  } else if (event.joinMode === 'contact') {
    const links = contactLinks(event);
    action = ended ? <p className="ev-closed">{t(event.phase === 'cancelled' ? 'This event was cancelled.' : 'This event has finished.')}</p> : (
      <div className="ev-contact-join">
        <span className="field-hint">{t('To join, message the organizer:')}</span>
        {links.map(({ key, href, Icon, label }, i) => (
          <a key={key} className={`btn ${i === 0 ? 'btn-primary btn-lg' : ''} btn-block`} href={href} target="_blank" rel="noreferrer noopener"><Icon size={17} /> {label}</a>
        ))}
      </div>
    );
  } else {
    action = <p className="ev-closed">{ended ? t('This event has finished.') : t('No sign-up needed: just come along.')}</p>;
  }
  return (
    <aside className="buy-box ev-join">
      <div className="ev-join-price">
        <b className={Number(event.price) ? '' : 'is-free'}>{money(event.price, event.currency)}</b>
        <span>{Number(event.price) ? t('entry fee') : t('free entry')}</span>
      </div>
      {event.joinMode === 'register' && max > 0 && (
        <div className="ev-join-spots">
          <span>{left === 0 ? t('All {max} places are taken', { max }) : t('{n} of {max} places left', { n: left, max })}</span>
          <span className="ev-spots-bar is-big" aria-hidden="true"><i style={{ width: `${Math.min(100, (event.confirmed / max) * 100)}%` }} /></span>
          {event.waitlisted > 0 && <small>{tn(event.waitlisted, '{n} person on the waitlist', '{n} people on the waitlist')}</small>}
        </div>
      )}
      {event.joinMode !== 'register' && counted && event.confirmed > 0 && (
        <p className="ev-join-count"><Users size={14} /> {tn(event.confirmed, '{n} person registered', '{n} people registered')}</p>
      )}
      {action}
      {event.joinMode === 'register' && JOINABLE.has(event.phase) && (event.registrationClosesAt || event.startsAt) && !mine && (
        <p className="ev-deadline"><Clock size={13} /> {t('Registration closes {when}', { when: relative(event.registrationClosesAt || event.startsAt) })}</p>
      )}
      {Number(event.price) > 0 && event.paymentInfo && (
        <details className="ev-pay">
          <summary>{t('How to pay')}</summary>
          <p dir="auto">{event.paymentInfo}</p>
        </details>
      )}
      {!user && event.joinMode === 'register' && JOINABLE.has(event.phase) && <p className="field-hint">{t('Sign in first: it takes a minute, and your place is saved to your account.')}</p>}
    </aside>
  );
}

/** The buttons of the "contact me" way of joining: WhatsApp first, with a message ready to send. */
function contactLinks(event) {
  const c = event.joinContact || {};
  const hello = t('Hello, I would like to join {title}.', { title: event.title });
  return [
    c.whatsapp && { key: 'whatsapp', href: `https://wa.me/${c.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(hello)}`, Icon: MessageCircle, label: t('Message on WhatsApp') },
    c.facebook && { key: 'facebook', href: c.facebook, Icon: Facebook, label: t('Message on Facebook') },
    c.instagram && { key: 'instagram', href: c.instagram, Icon: Instagram, label: t('Message on Instagram') },
  ].filter(Boolean);
}

const SOCIAL_ICON = { facebook: Facebook, instagram: Instagram, youtube: Youtube, website: Globe };
const SOCIAL_LABEL = { facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', x: 'X', whatsapp: 'WhatsApp', website: 'Website' };

export function SocialLinks({ socials = {} }) {
  const entries = Object.entries(socials).filter(([, url]) => url);
  if (!entries.length) return null;
  return (
    <span className="ev-socials">
      {entries.map(([key, url]) => {
        const Icon = SOCIAL_ICON[key];
        return <a key={key} href={url} target="_blank" rel="noreferrer noopener" aria-label={t(SOCIAL_LABEL[key] || key)} title={t(SOCIAL_LABEL[key] || key)}>{Icon ? <Icon size={16} /> : <b>{(SOCIAL_LABEL[key] || key).slice(0, 2)}</b>}</a>;
      })}
    </span>
  );
}

export function OrganizerCard({ organizer, event, openOrganizer }) {
  const email = event?.contactEmail || organizer.contactEmail;
  const phone = event?.contactPhone || organizer.contactPhone;
  const socials = { ...(organizer.socials || {}), ...(organizer.website ? { website: organizer.website } : {}), ...(event?.socials || {}) };
  const whatsapp = phone ? `https://wa.me/${phone.replace(/[^\d]/g, '')}` : '';
  // A name typed for this one event: the profile's logo, type, history and page belong to another name.
  const ownName = Boolean(organizer.profileName);
  if (ownName) return (
    <div className="ev-org">
      <div className="ev-org-head">
        <span className="ev-org-logo"><span aria-hidden="true">{organizer.name.slice(0, 1)}</span></span>
        <span><b dir="auto">{organizer.name}</b></span>
      </div>
      <div className="ev-org-contact">
        {email && <a className="btn btn-sm btn-quiet" href={`mailto:${email}`}><Mail size={14} /> {t('Email')}</a>}
        {phone && <a className="btn btn-sm btn-quiet" href={`tel:${phone.replace(/[^\d+]/g, '')}`} dir="ltr"><Phone size={14} /> {phone}</a>}
        {phone && <a className="btn btn-sm btn-quiet" href={whatsapp} target="_blank" rel="noreferrer"><Send size={14} /> {t('WhatsApp')}</a>}
        <SocialLinks socials={socials} />
      </div>
    </div>
  );
  return (
    <div className="ev-org">
      <a className="ev-org-head" href={pathFor({ view: 'organizer', activeId: organizer.handle })} onClick={e => inAppClick(e, () => openOrganizer(organizer.handle))}>
        <span className="ev-org-logo">{organizer.logo ? <img src={organizer.logo} alt="" /> : <span aria-hidden="true">{organizer.name.slice(0, 1)}</span>}</span>
        <span>
          <b dir="auto">{organizer.name} {organizer.verified && <VerifiedMark size={16} />}</b>
          <small>{t(ORGANIZER_TYPE_LABEL[organizer.type] || 'Organizer')}{organizer.completed > 0 && <> · {tn(organizer.completed, '{n} completed event', '{n} completed events')}</>}</small>
        </span>
      </a>
      {organizer.verified && <p className="ev-org-verified"><ShieldCheck size={14} /> {t('Verified organizer: Chess Arena has confirmed who runs it.')}</p>}
      <div className="ev-org-contact">
        {email && <a className="btn btn-sm btn-quiet" href={`mailto:${email}`}><Mail size={14} /> {t('Email')}</a>}
        {phone && <a className="btn btn-sm btn-quiet" href={`tel:${phone.replace(/[^\d+]/g, '')}`} dir="ltr"><Phone size={14} /> {phone}</a>}
        {phone && <a className="btn btn-sm btn-quiet" href={whatsapp} target="_blank" rel="noreferrer"><Send size={14} /> {t('WhatsApp')}</a>}
        <SocialLinks socials={socials} />
      </div>
      <a className="link ev-org-more" href={pathFor({ view: 'organizer', activeId: organizer.handle })} onClick={e => inAppClick(e, () => openOrganizer(organizer.handle))}>{t('See all their events')} →</a>
    </div>
  );
}

/** One event: what, when, where, how to join, schedule, prizes, rules, map, organizer. */
export default function EventPage({ slug, user, go, notify, openEvent, openOrganizer, openEdit, openManage, onSignIn, setTitle }) {
  const [event, setEvent] = useState(null);
  const [error, setError] = useState('');
  const [registering, setRegistering] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  const load = () => api(`/api/chess-events/${enc(slug)}`).then(e => { setEvent(e); setTitle?.(e.title); }).catch(e => setError(e.status === 404 ? 'missing' : e.message));
  useEffect(() => { load(); }, [slug, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error === 'missing') {
    return <div className="page"><EmptyState page glyph={<Sticker name="empty" size={96} play="loop" />} title={t('Event not found')} action={<button className="btn btn-primary" onClick={() => go('events')}>{t('See all events')}</button>}>{t('It may have been removed, or it is not public yet.')}</EmptyState></div>;
  }
  if (error) return <div className="page"><p className="field-error" role="alert">{error}</p></div>;
  if (!event) return <div className="page loading" aria-busy="true"><span className="spinner" /></div>;

  const pageUrl = `${window.location.origin}${pathFor({ view: 'event', activeId: event.slug })}`;
  const leave = async () => {
    const waiting = event.mine?.state === 'waitlisted';
    const ok = await confirm({ title: waiting ? t('Leave the waitlist?') : t('Cancel your registration?'), message: waiting ? t('You will lose your place in the queue.') : t('Your place goes to the next person on the waitlist, if there is one.'), action: waiting ? t('Leave the waitlist') : t('Cancel registration'), danger: true });
    if (!ok) return;
    try { await api(`/api/chess-events/${enc(event.id)}/register`, { method: 'DELETE' }); notify(t('Your registration is cancelled.')); load(); } catch (e) { notify(e.message); }
  };
  const submit = async () => {
    setBusy(true);
    try {
      const next = await api(`/api/chess-events/${enc(event.id)}/submit`, { method: 'POST' });
      setEvent(e => ({ ...e, ...next }));
      notify(next.reviewStatus === 'approved' ? t('Your event is live.') : t('Sent for review. Follow it in My events.'));
    } catch (e) {
      notify(e.message);
      if (e.data?.field) openEdit(event.slug);
    } finally { setBusy(false); }
  };
  const banner = event.canManage && REVIEW_BANNER[event.reviewStatus];
  const where = [event.venue, event.address, event.city, countryName(event.country)].filter(Boolean).join(t(', '));
  const mapQ = event.mapQuery || [event.venue, event.address, event.city, countryName(event.country)].filter(Boolean).join(', ');
  const hasPlace = event.mode !== 'online';
  const sections = [
    event.description && ['about', t('About')],
    event.roundsNote && ['rounds', t('Rounds')],
    event.schedule?.length > 0 && ['schedule', t('Schedule')],
    (event.prizes?.length > 0 || event.prizeNote) && ['prizes', t('Prizes')],
    event.rules && ['rules', t('Rules')],
    ['location', hasPlace ? t('Location') : t('Where to play')],
    ['organizer', t('Organizer')],
  ].filter(Boolean);
  const firstContact = event.joinMode === 'contact' ? contactLinks(event)[0] : null;
  const podium = (event.prizes || []).slice(0, 3);
  const morePrizes = (event.prizes || []).slice(3);
  const facts = [
    [CalendarDays, <>{dateRange(event)} <span className="muted">({zoneCity(event.timeZone)})</span>{differentZone(event) && <small className="ev-yourtime">{t('Your time')}: {dateRange(event, viewerZone())}</small>}</>],
    [event.mode === 'online' ? Monitor : MapPin, <>{event.mode !== 'online' && flag(event.country)} {placeLine(event)}{event.venue && event.mode !== 'online' ? <span className="muted"> · {event.venue}</span> : null}</>],
    roundsLine(event) && [ListOrdered, roundsLine(event)],
    event.rated && [Medal, t(RATED_LABEL[event.rated])],
    event.eligibility && [Users, <span dir="auto">{event.eligibility}</span>],
    [Languages, event.language === 'ar' ? t('Arabic') : t('English')],
  ].filter(Boolean);

  return (
    <div className={`page product ev-detail ${event.phase === 'cancelled' ? 'is-cancelled' : ''} has-mobile-bar`}>
      {confirmDialog}
      {banner && (
        <div className={`banner ev-banner is-${event.reviewStatus}`}>
          {event.reviewStatus === 'pending' && <Sticker name="review" play="once" size={46} tilt={false} />}
          <span className="ev-banner-text"><b>{t(banner[0])}.</b> {event.reviewStatus === 'rejected' && event.reviewNote ? <>{t('The reviewer wrote')}: <q dir="auto">{event.reviewNote}</q></> : t(banner[1])}</span>
          <span className="ev-banner-actions">
            <button className="btn btn-sm" onClick={() => openEdit(event.slug)}><PencilLine size={14} /> {t('Edit')}</button>
            {(event.reviewStatus === 'draft' || event.reviewStatus === 'rejected') && <button className="btn btn-sm btn-primary" disabled={busy} onClick={submit}>{t('Send for review')}</button>}
          </span>
        </div>
      )}
      {event.canManage && event.reviewStatus === 'approved' && (
        <div className="banner ev-banner is-approved">
          <span><b>{t('Your event is public.')}</b> {tn(event.confirmed, '{n} person registered', '{n} people registered')}</span>
          <span className="ev-banner-actions">
            <button className="btn btn-sm" onClick={() => openEdit(event.slug)}><PencilLine size={14} /> {t('Edit')}</button>
            <button className="btn btn-sm btn-primary" onClick={() => openManage(event.slug)}><Users size={14} /> {t('Manage registrations')}</button>
          </span>
        </div>
      )}
      <nav className="crumbs"><a className="link-quiet" href={pathFor({ view: 'events' })} onClick={e => inAppClick(e, () => go('events'))}><ArrowLeft size={14} className="flip-rtl" /> {t('Chess events')}</a></nav>

      <div className="ev-top">
        <Gallery event={event} />
        <div className="ev-info">
          <div className="ev-info-tags">
            <Sticker name={event.kind} play="once" size={40} className="ev-a-sticker-in" />
            <PhaseBadge phase={event.phase} />
            <span className="eyebrow">{kindLine(event)}</span>
          </div>
          <h1 dir="auto">{event.title}</h1>
          {event.summary && <p className="ev-summary" dir="auto">{event.summary}</p>}
          <p className="byline">
            {t('Organized by')}{' '}
            {event.organizer.profileName ? <b dir="auto">{event.organizer.name}</b>
              : <a className="link" href={pathFor({ view: 'organizer', activeId: event.organizer.handle })} onClick={e => inAppClick(e, () => openOrganizer(event.organizer.handle))}>{event.organizer.name}</a>}
            {event.organizer.verified && <VerifiedMark size={15} />}
          </p>
          <ul className="product-facts ev-facts">
            {facts.map(([Icon, content], i) => <li key={i}><Icon size={15} /> <span>{content}</span></li>)}
          </ul>
          <div className="ev-actions">
            {event.startsAt && event.phase !== 'finished' && event.phase !== 'cancelled' && <CalendarMenu event={event} pageUrl={pageUrl} />}
            <ShareMenu event={event} pageUrl={pageUrl} notify={notify} />
          </div>
        </div>
        <JoinBox event={event} user={user} pageUrl={pageUrl} onRegister={() => setRegistering(true)} onLeave={leave} onSignIn={onSignIn} />
      </div>

      {sections.length > 2 && (
        <nav className="ev-tabs" aria-label={t('On this page')}>
          {sections.map(([id, label]) => <a key={id} href={`#ev-${id}`}>{label}</a>)}
        </nav>
      )}

      <div className="ev-sections">
        {event.description && (
          <section id="ev-about" className="ev-section"><h2>{t('About')}</h2><Prose text={event.description} /></section>
        )}
        {event.roundsNote && (
          <section id="ev-rounds" className="ev-section">
            <h2>{t('How the rounds are played')}</h2>
            {roundsLine(event) && <p className="ev-rounds-line"><ListOrdered size={16} /> {roundsLine(event)}</p>}
            <Prose text={event.roundsNote} />
          </section>
        )}
        {event.schedule?.length > 0 && (
          <section id="ev-schedule" className="ev-section">
            <h2>{t('Schedule')}</h2>
            <ol className="ev-timeline">
              {event.schedule.map((row, i) => (
                <li key={i}>
                  <time dateTime={row.at}>{timeOf(row.at, event.timeZone, !oneDay(event))}</time>
                  <span><b dir="auto">{row.title}</b>{row.note && <small dir="auto">{row.note}</small>}</span>
                </li>
              ))}
            </ol>
            <p className="field-hint">{t('Times are in {zone} time.', { zone: zoneCity(event.timeZone) })}</p>
          </section>
        )}
        {(event.prizes?.length > 0 || event.prizeNote) && (
          <section id="ev-prizes" className="ev-section">
            <h2>{t('Prizes')}</h2>
            {podium.length > 0 && (
              <ol className="ev-podium">
                {podium.map((prize, i) => (
                  <li key={i} className={`is-${i + 1}`}><Trophy size={20} /><span className="ev-podium-place" dir="auto">{prize.place}</span><b dir="auto">{prize.reward}</b></li>
                ))}
              </ol>
            )}
            {morePrizes.length > 0 && <ul className="ev-prize-list">{morePrizes.map((p, i) => <li key={i}><span dir="auto">{p.place}</span><b dir="auto">{p.reward}</b></li>)}</ul>}
            {event.prizeNote && <p className="field-hint" dir="auto">{event.prizeNote}</p>}
          </section>
        )}
        {event.rules && (
          <section id="ev-rules" className="ev-section"><h2>{t('Rules')}</h2><Prose text={event.rules} /></section>
        )}
        <section id="ev-location" className="ev-section">
          <h2>{hasPlace ? t('Location') : t('Where to play')}</h2>
          {hasPlace && (
            <div className="ev-location">
              <div>
                <p className="ev-address" dir="auto"><MapPin size={16} /> {where || t('Venue to be announced')}</p>
                {mapQ && <a className="btn btn-sm" href={directionsUrl(mapQ)} target="_blank" rel="noreferrer"><Navigation size={14} /> {t('Get directions')}</a>}
              </div>
              {mapQ && <iframe className="ev-map" title={t('Map')} src={mapEmbedUrl(mapQ)} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />}
            </div>
          )}
          {event.mode !== 'in_person' && (
            <p className="ev-online"><Monitor size={16} /> {t('Played online on {platform}.', { platform: t(PLATFORM_LABEL[event.onlinePlatform] || 'Online') })}{' '}
              {event.onlineUrl && <a className="link" href={event.onlineUrl} target="_blank" rel="noreferrer noopener">{t('Open the online room')} <ExternalLink size={13} /></a>}
            </p>
          )}
        </section>
        <section id="ev-organizer" className="ev-section">
          <h2>{t('Organizer')}</h2>
          <OrganizerCard organizer={event.organizer} event={event} openOrganizer={openOrganizer} />
        </section>
      </div>

      <div className="mobile-buy-bar ev-mobile-bar">
        <b>{money(event.price, event.currency)}</b>
        {event.joinMode === 'register' && JOINABLE.has(event.phase) && !event.mine
          ? <button className="btn btn-primary" onClick={user ? () => setRegistering(true) : onSignIn}>{event.phase === 'waitlist' ? t('Join the waitlist') : t('Register')}</button>
          : event.mine ? <span className="ev-joined-mark"><Check size={16} /> {event.mine.state === 'waitlisted' ? t('On the waitlist') : t('Registered')}</span>
            : event.joinMode === 'external' && event.externalUrl && !['finished', 'cancelled'].includes(event.phase)
              ? <a className="btn btn-primary" href={event.externalUrl} target="_blank" rel="noreferrer noopener">{t('Sign up')} <ExternalLink size={14} /></a>
              : firstContact && !['finished', 'cancelled'].includes(event.phase)
                ? <a className="btn btn-primary" href={firstContact.href} target="_blank" rel="noreferrer noopener"><firstContact.Icon size={15} /> {t('Contact to join')}</a>
                : <PhaseBadge phase={event.phase} />}
      </div>

      {registering && (
        <RegisterDialog event={event} user={user} onClose={() => setRegistering(false)} onDone={result => {
          setRegistering(false);
          notify(result.state === 'waitlisted' ? t('You are on the waitlist.') : t('You are registered. See you there!'));
          load();
        }} />
      )}
    </div>
  );
}

function oneDay(event) {
  return !event.endsAt || sameDay(event.startsAt, event.endsAt, event.timeZone);
}
