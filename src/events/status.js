/**
 * What an event looks like to people right now. One function decides the badge on the card, the join
 * button and the order of the list, so they never disagree.
 *
 * Phases: cancelled · postponed · finished · live · closed · waitlist · few · open · upcoming
 * ("upcoming" is an event people don't register for on this site: external link or info only).
 */
export function eventPhase(event, now = Date.now()) {
  const time = typeof now === 'number' ? now : new Date(now).getTime();
  if (event.status === 'cancelled') return 'cancelled';
  if (event.status === 'postponed') return 'postponed';
  const start = new Date(event.startsAt).getTime();
  const end = new Date(event.endsAt || event.startsAt).getTime();
  if (event.status === 'finished' || (Number.isFinite(end) && time >= end)) return 'finished';
  if (Number.isFinite(start) && time >= start) return 'live';
  if (event.joinMode !== 'register') return 'upcoming';
  const closes = event.registrationClosesAt ? new Date(event.registrationClosesAt).getTime() : start;
  if (Number.isFinite(closes) && time >= closes) return 'closed';
  const max = Number(event.maxParticipants) || 0;
  const taken = Number(event.confirmed) || 0;
  if (max && taken >= max) return event.waitlist ? 'waitlist' : 'closed';
  if (max && taken * 2 >= max && max - taken <= Math.max(2, Math.ceil(max * 0.1))) return 'few';
  return 'open';
}

/** Phases in which someone can still sign up (straight in, or onto the waitlist). */
export const JOINABLE = new Set(['open', 'few', 'waitlist']);

/** English label for each phase; the screens translate it with t(). */
export const PHASE_LABEL = {
  cancelled: 'Cancelled',
  postponed: 'Postponed',
  finished: 'Finished',
  live: 'Happening now',
  closed: 'Registration closed',
  waitlist: 'Full · waitlist open',
  few: 'Few spots left',
  open: 'Registration open',
  upcoming: 'Upcoming',
};

/** Spots left, or null when there is no limit. */
export function spotsLeft(event) {
  const max = Number(event.maxParticipants) || 0;
  return max ? Math.max(0, max - (Number(event.confirmed) || 0)) : null;
}
