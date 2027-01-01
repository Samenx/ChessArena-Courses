import React from 'react';
import { BadgeCheck, MapPin, Monitor, Users } from 'lucide-react';
import { t, tn } from '../i18n.js';
import { PHASE_LABEL, spotsLeft } from './status.js';
import { PieceSign } from '../puzzles/Art.jsx';
import { dateBlock, flag, money, placeLine, KIND_GLYPH } from './format.js';
import { KIND_LABEL, RATED_LABEL, TIME_CONTROL_LABEL } from './validate.js';
import Sticker from './Illustrations.jsx';

/** The event's picture, or a typeset poster in the club colours when there is none. */
export function Poster({ event, className = '' }) {
  if (event.coverImage) return <span className={`ev-poster ${className}`}><img src={event.coverImage} alt="" loading="lazy" /></span>;
  return (
    <span className={`ev-poster is-typeset is-${event.kind} ${className}`} aria-hidden="true">
      <span className="ev-poster-glyph"><PieceSign name={KIND_GLYPH[event.kind] || 'knight'} /></span>
      <span className="ev-poster-title" dir="auto">{event.title}</span>
    </span>
  );
}

export function PhaseBadge({ phase, className = '' }) {
  return <span className={`ev-phase is-${phase} ${className}`}>{t(PHASE_LABEL[phase] || 'Upcoming')}</span>;
}

export function VerifiedMark({ size = 14 }) {
  return <BadgeCheck size={size} className="ev-verified" aria-label={t('Verified organizer')} />;
}

// Only states worth a badge on the picture: "Registration open" is the normal case and goes unsaid.
const LOUD_PHASES = new Set(['few', 'waitlist', 'live', 'closed', 'postponed', 'cancelled', 'finished']);

/**
 * One event in the results: the picture with its date and kind sticker, then where, what,
 * who and how full, and the price at the bottom.
 */
export default function EventCard({ event, onOpen, href }) {
  const date = dateBlock(event);
  const left = spotsLeft(event);
  // Hidden counts: no "n going" and no places left, only the phase badge.
  const max = event.showRegistered !== false && event.confirmed != null ? Number(event.maxParticipants) || 0 : 0;
  const muted = event.phase === 'finished' || event.phase === 'cancelled';
  const clock = [event.timeControl && t(TIME_CONTROL_LABEL[event.timeControl]), event.timeControlDetail].filter(Boolean).join(' ');
  const tags = [
    event.rated === 'fide' || event.rated === 'national' ? t(RATED_LABEL[event.rated]) : '',
    clock,
    Number(event.rounds) ? tn(Number(event.rounds), '{n} round', '{n} rounds') : '',
  ].filter(Boolean);
  const free = !Number(event.price);
  return (
    <a className={`ev-card ${muted ? 'is-muted' : ''} is-${event.phase}`} href={href} onClick={onOpen}>
      <span className="ev-card-media">
        <Poster event={event} />
        {event.startsAt && (
          <span className="ev-date" aria-hidden="true">
            <b>{date.day}</b><span>{date.month}</span><small className={date.otherYear ? 'is-year' : ''}>{date.otherYear ? date.year : date.weekday}</small>
          </span>
        )}
        {LOUD_PHASES.has(event.phase) && <PhaseBadge phase={event.phase} className="ev-card-phase" />}
        <Sticker name={event.kind} size={50} className="ev-card-sticker" />
      </span>
      <span className="ev-card-body">
        <span className="ev-card-place">
          {event.mode === 'online' ? <Monitor size={13} aria-hidden="true" /> : <MapPin size={13} aria-hidden="true" />}
          <span>{event.mode !== 'online' && flag(event.country) ? `${flag(event.country)} ` : ''}{placeLine(event)}</span>
        </span>
        <b className="ev-card-title" dir="auto">{event.title}</b>
        <span className="ev-card-kind">{t(KIND_LABEL[event.kind] || 'Tournament')}</span>
        {event.organizer && (
          <span className="ev-card-by">
            <span dir="auto">{event.organizer.name}</span>{event.organizer.verified && <VerifiedMark size={13} />}
            {event.confirmed > 0 && <span className="ev-card-going">{tn(event.confirmed, '{n} going', '{n} going')}</span>}
          </span>
        )}
        {tags.length > 0 && <span className="ev-card-tags">{tags.map(tag => <span key={tag} className="ev-tag">{tag}</span>)}</span>}
        <span className="ev-card-foot">
          <span className="ev-card-price">
            <b className={`ev-price ${free ? 'is-free' : ''}`}>{free ? t('Free entry') : money(event.price, event.currency)}</b>
            {!free && <small>{t('entry fee')}</small>}
          </span>
          {event.joinMode === 'register' && max > 0 && !muted && (
            <span className={`ev-spots ${left !== null && left <= Math.max(2, max * 0.1) ? 'is-low' : ''}`} title={t('{n} of {max} places taken', { n: event.confirmed, max })}>
              <Users size={13} aria-hidden="true" /> {left === 0 ? t('Full') : t('{n} left', { n: left })}
            </span>
          )}
        </span>
      </span>
    </a>
  );
}
