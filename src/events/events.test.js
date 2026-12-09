import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEvent, eventProblem, normalizeRegistration, slugify, youtubeId } from './validate.js';
import { eventPhase, spotsLeft } from './status.js';
import { mapQuery, isShortMapLink, mapEmbedUrl, directionsUrl } from './maps.js';
import { zonedToIso, isoToZoned, validTimeZone } from './time.js';
import { icsFile, googleCalendarUrl } from './calendar.js';
import { normalizeOrganizer, handleFrom, validHandle } from './organizer.js';

const NOW = Date.parse('2026-12-01T00:00:00Z');
const base = {
  title: 'Amman Open 2026', summary: 'Seven rounds of rapid chess.', kind: 'tournament', timeZone: 'Asia/Amman',
  startsAt: '2026-12-20T07:00:00Z', endsAt: '2026-12-20T15:00:00Z', mode: 'in_person', country: 'jo', city: 'Amman', venue: 'Chess Club',
  joinMode: 'register', maxParticipants: 32, waitlist: true, price: 10, currency: 'JOD', paymentInfo: 'Pay at the door.',
};
const complete = { complete: true, now: NOW };

test('a complete event passes and is cleaned', () => {
  const e = normalizeEvent(base, complete);
  assert.equal(e.country, 'JO');
  assert.equal(e.price, 10);
  assert.equal(e.status, 'scheduled');
  assert.equal(e.waitlist, true);
});

test('a draft may be incomplete, but a submitted event may not', () => {
  assert.doesNotThrow(() => normalizeEvent({ title: 'My event' }));
  assert.throws(() => normalizeEvent({ title: 'My event' }, complete), /starts/);
});

test('the rules between fields', () => {
  assert.deepEqual(Object.keys(eventProblem({ ...base, endsAt: base.startsAt }, complete)), ['endsAt']);
  assert.deepEqual(Object.keys(eventProblem({ ...base, registrationClosesAt: '2026-12-21T00:00:00Z' }, complete)), ['registrationClosesAt']);
  assert.match(eventProblem({ ...base, startsAt: '2026-11-01T07:00:00Z', endsAt: '2026-11-01T09:00:00Z' }, complete).startsAt, /past/);
  assert.match(eventProblem({ ...base, paymentInfo: '' }, complete).paymentInfo, /pay/);
  assert.doesNotThrow(() => normalizeEvent({ ...base, price: 0, paymentInfo: '' }, complete));
  assert.ok(eventProblem({ ...base, city: '' }, complete).city);
  assert.ok(eventProblem({ ...base, venue: '', address: '' }, complete).venue);
  assert.ok(eventProblem({ ...base, mode: 'online', onlinePlatform: 'lichess' }, complete).onlineUrl);
  assert.doesNotThrow(() => normalizeEvent({ ...base, mode: 'online', country: '', city: '', venue: '', onlinePlatform: 'lichess', onlineUrl: 'https://lichess.org/swiss/abc' }, complete));
  assert.ok(eventProblem({ ...base, joinMode: 'external' }, complete).externalUrl);
  assert.ok(eventProblem({ ...base, externalUrl: 'http://x.com' }).externalUrl);
  assert.ok(eventProblem({ ...base, maxParticipants: 10 }, { ...complete, confirmed: 12 }).maxParticipants);
  assert.equal(normalizeEvent({ ...base, maxParticipants: '' }).waitlist, false, 'no waitlist without a limit');
});

test('lists: prizes, schedule, gallery, socials', () => {
  const e = normalizeEvent({
    ...base,
    prizes: [{ place: '1st', reward: '100 JD' }, { place: '', reward: '' }],
    schedule: [{ at: '2026-12-20T09:00:00Z', title: 'Round 2' }, { at: '2026-12-20T07:00:00Z', title: 'Round 1' }],
    gallery: [{ type: 'youtube', url: 'https://youtu.be/dQw4w9WgXcQ' }, { type: 'image', url: '/media/a.jpg' }],
    socials: { instagram: 'https://instagram.com/club', website: 'https://club.jo' },
  }, complete);
  assert.equal(e.prizes.length, 1);
  assert.deepEqual(e.schedule.map(r => r.title), ['Round 1', 'Round 2']);
  assert.equal(e.gallery[0].url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(e.socials.website, 'https://club.jo/');
  assert.ok(eventProblem({ ...base, socials: { instagram: 'https://facebook.com/x' } }).socials);
  assert.ok(eventProblem({ ...base, gallery: [{ type: 'youtube', url: 'https://vimeo.com/1' }] }).gallery);
  assert.ok(eventProblem({ ...base, schedule: [{ at: '2027-02-01T00:00:00Z', title: 'Later' }] }).schedule);
});

test('youtube ids', () => {
  assert.equal(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://example.com/watch?v=dQw4w9WgXcQ'), '');
});

test('registration answers', () => {
  const r = normalizeRegistration({ name: 'Sam', email: 'sam@x.io', phone: '+962 79 000 0000', answers: { rating: '1500', fideId: '123456', club: 'X', secret: 'no' } }, ['rating', 'fideId']);
  assert.deepEqual(r.answers, { rating: 1500, fideId: '123456' });
  assert.throws(() => normalizeRegistration({ name: 'Sam', email: 'sam@x.io' }), /phone/);
  assert.throws(() => normalizeRegistration({ name: 'Sam', email: 'sam@x.io', phone: '0790000000', answers: { fideId: 'abc' } }, ['fideId']), /digits/);
});

test('slugs', () => {
  assert.equal(slugify('Amman Open 2026!'), 'amman-open-2026');
  assert.equal(slugify('بطولة عمّان'), 'بطولة-عمان');
  assert.equal(slugify('!!!'), 'event');
});

test('phases', () => {
  const e = { ...base, confirmed: 0, status: 'scheduled' };
  assert.equal(eventPhase(e, NOW), 'open');
  assert.equal(eventPhase({ ...e, confirmed: 30 }, NOW), 'few');
  assert.equal(eventPhase({ ...e, confirmed: 32 }, NOW), 'waitlist');
  assert.equal(eventPhase({ ...e, confirmed: 32, waitlist: false }, NOW), 'closed');
  assert.equal(eventPhase({ ...e, registrationClosesAt: '2026-11-30T00:00:00Z' }, NOW), 'closed');
  assert.equal(eventPhase(e, Date.parse('2026-12-20T08:00:00Z')), 'live');
  assert.equal(eventPhase(e, Date.parse('2026-12-21T00:00:00Z')), 'finished');
  assert.equal(eventPhase({ ...e, status: 'cancelled' }, NOW), 'cancelled');
  assert.equal(eventPhase({ ...e, joinMode: 'external' }, NOW), 'upcoming');
  assert.equal(spotsLeft({ maxParticipants: 32, confirmed: 30 }), 2);
  assert.equal(spotsLeft({ maxParticipants: null }), null);
});

test('map links', () => {
  assert.equal(mapQuery('Amman Chess Club, Amman'), 'Amman Chess Club, Amman');
  assert.equal(mapQuery('https://www.google.com/maps/@31.9539,35.9106,15z'), '31.9539,35.9106');
  assert.equal(mapQuery('https://www.google.com/maps/place/Amman+Chess+Club/@31.95,35.91,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d31.9512!4d35.9087'), '31.9512,35.9087');
  assert.equal(mapQuery('https://www.google.com/maps/place/Amman+Chess+Club/@31.95,35.91,17z'), 'Amman Chess Club');
  assert.equal(mapQuery('https://maps.google.com/?q=Royal+Cultural+Centre'), 'Royal Cultural Centre');
  assert.equal(mapQuery('https://www.google.com/maps/search/?api=1&query=Abdali+Mall'), 'Abdali Mall');
  assert.equal(mapQuery('https://evil.example/maps?q=x'), null);
  assert.equal(mapQuery('https://maps.app.goo.gl/abc123'), null);
  assert.equal(isShortMapLink('https://maps.app.goo.gl/abc123'), true);
  assert.equal(mapQuery(''), '');
  assert.match(mapEmbedUrl('31.9,35.9'), /output=embed/);
  assert.match(directionsUrl('Abdali Mall'), /destination=Abdali%20Mall/);
});

test('time zones', () => {
  assert.equal(validTimeZone('Asia/Amman'), true);
  assert.equal(validTimeZone('Mars/Base'), false);
  assert.equal(zonedToIso('2026-12-20T10:00', 'Asia/Amman'), '2026-12-20T07:00:00.000Z');
  assert.equal(isoToZoned('2026-12-20T07:00:00.000Z', 'Asia/Amman'), '2026-12-20T10:00');
  // across a daylight-saving change: New York is UTC-4 in July, UTC-5 in December
  assert.equal(zonedToIso('2026-07-04T12:00', 'America/New_York'), '2026-07-04T16:00:00.000Z');
  assert.equal(zonedToIso('2026-12-04T12:00', 'America/New_York'), '2026-12-04T17:00:00.000Z');
  assert.equal(zonedToIso('bad', 'UTC'), '');
});

test('calendar', () => {
  const e = { ...base, id: 'abc' };
  const ics = icsFile(e, 'https://x.test/events/amman', new Date('2026-12-01T00:00:00Z'));
  assert.match(ics, /DTSTART:20261220T070000Z\r\n/);
  assert.match(ics, /LOCATION:Chess Club\\, Amman/);
  assert.ok(ics.split('\r\n').every(line => new TextEncoder().encode(line).length <= 75));
  assert.match(googleCalendarUrl(e), /dates=20261220T070000Z%2F20261220T150000Z/);
});

test('organizer profiles', () => {
  assert.equal(handleFrom('Amman Chess Club'), 'amman-chess-club');
  assert.equal(handleFrom('نادي'), 'organizer');
  assert.equal(validHandle('amman-chess'), true);
  assert.equal(validHandle('admin'), false);
  assert.equal(validHandle('a--b'), false);
  const o = normalizeOrganizer({ name: 'Amman Chess Club', type: 'club', socials: { facebook: 'https://facebook.com/acc' }, website: 'https://acc.jo' });
  assert.equal(o.type, 'club');
  assert.equal(o.socials.facebook, 'https://facebook.com/acc');
  assert.equal(normalizeOrganizer({ name: 'X' }).name, 'X', 'any name, even one letter');
  assert.throws(() => normalizeOrganizer({ name: '  ' }), /organizer name/i);
  assert.throws(() => normalizeOrganizer({ name: 'Club', handle: 'Bad Handle' }), /profile address/);
});

test('events can be planned up to five calendar years ahead', async () => {
  const { YEARS_AHEAD } = await import('./validate.js');
  const last = new Date().getUTCFullYear() + YEARS_AHEAD;
  const at = year => ({ title: 'Far away open', timeZone: 'UTC', startsAt: `${year}-06-01T10:00:00.000Z`, endsAt: `${year}-06-01T14:00:00.000Z` });
  assert.equal(YEARS_AHEAD, 5);
  assert.doesNotThrow(() => normalizeEvent(at(last)));
  assert.throws(() => normalizeEvent(at(last + 1)), new RegExp(`end of ${last}`));
});

test('date shortcuts on the events page are whole days on the visitor calendar', async () => {
  const { presetRange } = await import('./dates.js');
  const wed = new Date(2026, 11, 9, 15); // Wednesday 9 December 2026
  assert.deepEqual(presetRange('today', wed), ['2026-12-09', '2026-12-09']);
  assert.deepEqual(presetRange('week', wed), ['2026-12-09', '2026-12-15']);
  assert.deepEqual(presetRange('month', wed), ['2026-12-09', '2027-01-07']);
  assert.deepEqual(presetRange('weekend', wed), ['2026-12-11', '2026-12-13']);
  assert.deepEqual(presetRange('weekend', new Date(2026, 11, 12, 9)), ['2026-12-12', '2026-12-13']); // on Saturday: from today
  assert.deepEqual(presetRange('', wed), ['', '']);
});

test('how the rounds are played', () => {
  const e = normalizeEvent({ ...base, pairing: 'swiss', rounds: '7', roundsNote: ' Rounds 1-4 on Friday. ' }, complete);
  assert.equal(e.pairing, 'swiss');
  assert.equal(e.rounds, 7);
  assert.equal(e.roundsNote, 'Rounds 1-4 on Friday.');
  assert.equal(normalizeEvent(base, complete).rounds, null);
  assert.throws(() => normalizeEvent({ ...base, rounds: 0 }), /1 to 99/);
  assert.throws(() => normalizeEvent({ ...base, rounds: 2.5 }), /1 to 99/);
  assert.throws(() => normalizeEvent({ ...base, pairing: 'lottery' }), /pairing/i);
});

test('joining by contacting the organizer', () => {
  const contact = { ...base, joinMode: 'contact' };
  assert.throws(() => normalizeEvent(contact, complete), /WhatsApp number, or a Facebook or Instagram/);
  const e = normalizeEvent({ ...contact, joinContact: { whatsapp: '+962 79 123 4567', facebook: 'facebook.com/ammanchess', instagram: '@amman.chess' } }, complete);
  assert.deepEqual(e.joinContact, { whatsapp: '+962 79 123 4567', facebook: 'https://facebook.com/ammanchess', instagram: 'https://www.instagram.com/amman.chess/' });
  assert.throws(() => normalizeEvent({ ...contact, joinContact: { whatsapp: '0791234' } }), /country code/);
  assert.throws(() => normalizeEvent({ ...contact, joinContact: { facebook: 'https://example.com/x' } }), /Facebook/);
  assert.equal(normalizeEvent(base).showRegistered, true);
  assert.equal(normalizeEvent({ ...base, showRegistered: false }).showRegistered, false);
});

test('people the organizer adds by hand need only a name', () => {
  assert.throws(() => normalizeRegistration({ name: 'Sami' }), /email/);
  assert.deepEqual(normalizeRegistration({ name: 'Sami' }, [], { manual: true }), { name: 'Sami', email: '', phone: '', answers: {} });
  assert.throws(() => normalizeRegistration({ name: '' }, [], { manual: true }), /name/i);
  assert.throws(() => normalizeRegistration({ name: 'Sami', email: 'nope' }, [], { manual: true }), /valid email/);
});
