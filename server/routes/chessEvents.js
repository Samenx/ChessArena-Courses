/**
 * Chess events and their organizers.
 *
 * Anyone signed in may organize. An event starts as a draft, is sent for review and shows publicly
 * once an admin approves it; a verified organizer's events are approved at once. After approval the
 * organizer edits freely (an admin can still unpublish). People register here (with a waitlist when
 * full), follow the organizer's own link, or just read about the event.
 */
import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { currentUser, requireUser } from '../lib/auth.js';
import { brandName } from '../features.js';
import { appUrl } from '../lib/mail.js';
import { sendEventEmail, eventLink } from '../lib/eventMail.js';
import { normalizeEvent, normalizeRegistration, slugify, KINDS, RATED, TIME_CONTROLS } from '../../src/events/validate.js';
import { normalizeOrganizer, handleFrom } from '../../src/events/organizer.js';
import { eventPhase, JOINABLE } from '../../src/events/status.js';
import { isShortMapLink, mapQuery } from '../../src/events/maps.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isAdmin = user => user?.role === 'admin';

// ---------- reading ----------

/** Counts of confirmed and waitlisted people, joined onto an event row. */
const COUNTS = `(SELECT COUNT(*) FROM chess_event_registrations r WHERE r.event_id=e.id AND r.state='confirmed')::int AS confirmed,
  (SELECT COUNT(*) FROM chess_event_registrations r WHERE r.event_id=e.id AND r.state='waitlisted')::int AS waitlisted`;
/** The organizer's public face, joined onto an event row. */
const ORGANIZER = `json_build_object('id',o.id,'handle',o.handle,'name',o.name,'type',o.type,'logo',o.logo,'verified',o.verified,
  'completed',(SELECT COUNT(*) FROM chess_events c WHERE c.organizer_id=o.id AND c.review_status='approved' AND c.status<>'cancelled' AND c.ends_at<NOW())::int,
  'contactEmail',o.contact_email,'contactPhone',o.contact_phone,'website',o.website,'socials',o.socials) AS organizer, o.suspended AS organizer_suspended`;
const SELECT_EVENT = `SELECT e.*, ${COUNTS}, ${ORGANIZER} FROM chess_events e JOIN event_organizers o ON o.id=e.organizer_id`;

const iso = value => (value ? new Date(value).toISOString() : '');

/** A database row as the API shows it. `full` adds the long texts; `manage` adds review details. */
function toEvent(row, { full = true, manage = false } = {}) {
  const event = {
    id: row.id, slug: row.slug, title: row.title, summary: row.summary, language: row.language, kind: row.kind,
    timeControl: row.time_control, timeControlDetail: row.time_control_detail, rated: row.rated,
    pairing: row.pairing || '', rounds: row.rounds ?? null, showRegistered: row.show_registered !== false,
    startsAt: iso(row.starts_at), endsAt: iso(row.ends_at), timeZone: row.time_zone, registrationClosesAt: iso(row.registration_closes_at),
    mode: row.mode, country: row.country, city: row.city, venue: row.venue,
    onlinePlatform: row.online_platform, joinMode: row.join_mode,
    maxParticipants: row.max_participants, waitlist: row.waitlist,
    price: Number(row.price), currency: row.currency.trim(), coverImage: row.cover_image,
    status: row.status, confirmed: row.confirmed ?? 0, waitlisted: row.waitlisted ?? 0,
    // An event with its own organizer name shows that name. The verified badge belongs to the
    // profile's name, so it is not lent to a name the organizer typed for one event.
    organizer: row.organizer_name ? { ...row.organizer, name: row.organizer_name, verified: false, profileName: row.organizer?.name } : row.organizer,
    organizerName: row.organizer_name || '', reviewStatus: row.review_status,
  };
  event.phase = eventPhase(event);
  if (full) Object.assign(event, {
    description: row.description, rules: row.rules, address: row.address, mapUrl: row.map_url, mapQuery: row.map_query,
    roundsNote: row.rounds_note || '', joinContact: row.join_contact || {},
    onlineUrl: row.online_url, externalUrl: row.external_url, formFields: row.form_fields, eligibility: row.eligibility,
    paymentInfo: row.payment_info, prizes: row.prizes, prizeNote: row.prize_note, schedule: row.schedule, gallery: row.gallery,
    socials: row.socials, contactEmail: row.contact_email, contactPhone: row.contact_phone,
  });
  if (manage) Object.assign(event, {
    reviewNote: row.review_note, reviewedAt: iso(row.reviewed_at), submittedAt: iso(row.submitted_at), autoApproved: row.auto_approved,
    createdAt: iso(row.created_at), updatedAt: iso(row.updated_at),
  });
  // The organizer chose not to show how many registered: the phase (full, few left) still shows.
  if (!manage && !event.showRegistered) { event.confirmed = null; event.waitlisted = null; }
  return event;
}

async function loadEvent(key, client = pool) {
  const byId = UUID.test(key);
  const { rows } = await client.query(`${SELECT_EVENT} WHERE ${byId ? 'e.id=$1' : 'e.slug=$1'}`, [key]);
  return rows[0] || null;
}

const canManage = (user, row) => Boolean(user) && (isAdmin(user) || row.owner_id === user.id);
/** Public: approved, and the organizer isn't suspended. */
const isPublic = row => row.review_status === 'approved' && !row.organizer_suspended;

// ---------- organizers ----------

const ORGANIZER_COLS = `id,handle,name,type,bio,logo,country,city,contact_email AS "contactEmail",contact_phone AS "contactPhone",website,socials,verified,
  verified_at AS "verifiedAt",suspended,created_at AS "createdAt"`;

async function organizerOf(userId, client = pool) {
  const { rows } = await client.query(`SELECT ${ORGANIZER_COLS} FROM event_organizers WHERE user_id=$1`, [userId]);
  return rows[0] || null;
}

async function freeHandle(wanted, client = pool) {
  for (let i = 0; i < 50; i += 1) {
    const handle = i ? `${wanted.slice(0, 26)}-${i + 1}` : wanted;
    const { rowCount } = await client.query('SELECT 1 FROM event_organizers WHERE handle=$1', [handle]);
    if (!rowCount) return handle;
  }
  return `${wanted.slice(0, 20)}-${Date.now().toString(36)}`;
}

/** The user's organizer profile, made from their account name the first time they organize. */
async function ensureOrganizer(user, client = pool) {
  const existing = await organizerOf(user.id, client);
  if (existing) return existing;
  const handle = await freeHandle(handleFrom(user.name), client);
  await client.query('INSERT INTO event_organizers(user_id,handle,name,contact_email) VALUES($1,$2,$3,$4) ON CONFLICT(user_id) DO NOTHING', [user.id, handle, user.name || 'Organizer', '']);
  return organizerOf(user.id, client);
}

async function organizerStats(id) {
  const { rows: [stats] } = await pool.query(
    `SELECT COUNT(*) FILTER (WHERE status<>'cancelled' AND ends_at<NOW())::int AS completed,
       COUNT(*) FILTER (WHERE status NOT IN ('cancelled','finished') AND ends_at>=NOW())::int AS upcoming,
       (SELECT COUNT(*) FROM chess_event_registrations r JOIN chess_events x ON x.id=r.event_id WHERE x.organizer_id=$1 AND x.review_status='approved' AND r.state='confirmed')::int AS players
     FROM chess_events WHERE organizer_id=$1 AND review_status='approved'`,
    [id],
  );
  return stats;
}

// ---------- saving ----------

async function uniqueSlug(title, exceptId = null) {
  const base = slugify(title);
  for (let i = 0; i < 50; i += 1) {
    const slug = i ? `${base}-${i + 1}` : base;
    if (UUID.test(slug)) continue;
    const { rowCount } = await pool.query('SELECT 1 FROM chess_events WHERE slug=$1 AND id IS DISTINCT FROM $2::uuid', [slug, exceptId]);
    if (!rowCount) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/** Follows a maps.app.goo.gl link to the full Google Maps address (one request, a few hops, 4 s). */
export async function expandMapLink(link, fetcher = fetch) {
  let url = link;
  for (let hop = 0; hop < 4 && isShortMapLink(url); hop += 1) {
    const response = await fetcher(url, { redirect: 'manual', signal: AbortSignal.timeout(4000) });
    const next = response.headers.get('location');
    if (!next) break;
    url = new URL(next, url).href;
  }
  return mapQuery(url) || '';
}

async function withMapQuery(event) {
  if (event.mapUrl && !event.mapQuery && isShortMapLink(event.mapUrl)) {
    try { event.mapQuery = await expandMapLink(event.mapUrl); } catch { event.mapQuery = ''; }
  }
  return event;
}

const COLUMNS = {
  title: 'title', summary: 'summary', description: 'description', rules: 'rules', language: 'language', kind: 'kind',
  timeControl: 'time_control', timeControlDetail: 'time_control_detail', rated: 'rated', startsAt: 'starts_at', endsAt: 'ends_at',
  timeZone: 'time_zone', registrationClosesAt: 'registration_closes_at', mode: 'mode', country: 'country', city: 'city', venue: 'venue',
  address: 'address', mapUrl: 'map_url', mapQuery: 'map_query', onlinePlatform: 'online_platform', onlineUrl: 'online_url',
  joinMode: 'join_mode', externalUrl: 'external_url', maxParticipants: 'max_participants', waitlist: 'waitlist', formFields: 'form_fields',
  eligibility: 'eligibility', price: 'price', currency: 'currency', paymentInfo: 'payment_info', prizes: 'prizes', prizeNote: 'prize_note',
  schedule: 'schedule', coverImage: 'cover_image', gallery: 'gallery', socials: 'socials', contactEmail: 'contact_email',
  contactPhone: 'contact_phone', status: 'status', pairing: 'pairing', rounds: 'rounds', roundsNote: 'rounds_note',
  joinContact: 'join_contact', showRegistered: 'show_registered', organizerName: 'organizer_name',
};
const JSON_FIELDS = new Set(['formFields', 'prizes', 'schedule', 'gallery', 'socials', 'joinContact']);
const DATE_FIELDS = new Set(['startsAt', 'endsAt', 'registrationClosesAt']);
const dbValue = (key, value) => (JSON_FIELDS.has(key) ? JSON.stringify(value) : DATE_FIELDS.has(key) ? value || null : value);

/** Reads a validation error into a 400 with the field, so the form can point at it. */
function invalid(res, error) {
  return send(res, 400, { error: error.message, field: error.field || null });
}

// ---------- registrations ----------

/** Moves the first people on the waitlist up while there is room. Returns the promoted rows. */
async function fillFromWaitlist(client, row) {
  if (!row.waitlist) return [];
  const { rows: [{ confirmed }] } = await client.query("SELECT COUNT(*)::int AS confirmed FROM chess_event_registrations WHERE event_id=$1 AND state='confirmed'", [row.id]);
  const room = row.max_participants ? row.max_participants - confirmed : 0;
  if (room <= 0 || new Date(row.starts_at) <= new Date()) return [];
  const { rows } = await client.query(
    `UPDATE chess_event_registrations SET state='confirmed',updated_at=NOW() WHERE id IN (
       SELECT id FROM chess_event_registrations WHERE event_id=$1 AND state='waitlisted' ORDER BY created_at LIMIT $2)
     RETURNING id,user_id,name,email`,
    [row.id, room],
  );
  return rows;
}

async function waitlistPosition(eventId, registrationId) {
  const { rows: [r] } = await pool.query(
    `SELECT COUNT(*)::int AS ahead FROM chess_event_registrations w, chess_event_registrations me
     WHERE me.id=$2 AND w.event_id=$1 AND w.state='waitlisted' AND w.created_at<=me.created_at`,
    [eventId, registrationId],
  );
  return r.ahead;
}

const REGISTRATION_COLS = `id,name,email,phone,answers,state,paid,checked_in AS "checkedIn",created_at AS "createdAt",added_by IS NOT NULL AS manual`;

/** A CSV cell: quoted, and a leading = + - @ neutralised so spreadsheets don't run it as a formula. */
const csvCell = value => {
  let text = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

// ---------- emails ----------

async function brand() { try { return await brandName(pool); } catch { return 'Chess Arena'; } }

async function emailAdminsForReview(row) {
  const { rows } = await pool.query("SELECT email,display_name AS name FROM users WHERE role='admin'");
  const b = await brand();
  for (const admin of rows) sendEventEmail('review', admin, { event: toEvent(row), brand: b, link: `${appUrl()}/studio` });
}

async function emailOwner(kind, row, extra = {}) {
  const { rows: [owner] } = await pool.query('SELECT email,display_name AS name FROM users WHERE id=$1', [row.owner_id]);
  if (owner) sendEventEmail(kind, owner, { event: toEvent(row), brand: await brand(), link: eventLink(row, kind === 'rejected' ? '/edit' : kind === 'newRegistrations' ? '/manage' : ''), ...extra });
}

/** At most one "new registrations" email per event every 10 minutes. */
async function digestOwner(eventId) {
  const { rows: [row] } = await pool.query(
    `UPDATE chess_events SET last_digest_at=NOW() WHERE id=$1 AND (last_digest_at IS NULL OR last_digest_at < NOW() - INTERVAL '10 minutes') RETURNING *`,
    [eventId],
  );
  if (!row) return;
  const { rows: [{ count }] } = await pool.query("SELECT COUNT(*)::int AS count FROM chess_event_registrations WHERE event_id=$1 AND state='confirmed'", [eventId]);
  emailOwner('newRegistrations', row, { count });
}

async function emailPeople(kind, row, people) {
  const b = await brand();
  for (const person of people.filter(p => p.email)) sendEventEmail(kind, person, { event: toEvent(row), brand: b, link: eventLink(row) });
}

/**
 * Before an organizer's account is deleted (which deletes their events): their upcoming public
 * events and the people registered, so they can be told the event is cancelled.
 */
export async function eventsToCancel(userId, client = pool) {
  const { rows } = await client.query(`${SELECT_EVENT} WHERE e.owner_id=$1 AND e.status<>'cancelled' AND e.ends_at>=NOW()`, [userId]);
  const notices = [];
  for (const row of rows.filter(isPublic)) {
    const { rows: people } = await client.query("SELECT email,name FROM chess_event_registrations WHERE event_id=$1 AND state IN ('confirmed','waitlisted')", [row.id]);
    if (people.length) notices.push({ row: { ...row, status: 'cancelled' }, people });
  }
  return notices;
}

/** Emails those people. The event page is gone, so the button opens the events list. */
export async function emailCancelled(notices) {
  if (!notices.length) return;
  const b = await brand();
  for (const { row, people } of notices)
    for (const person of people) sendEventEmail('cancelled', person, { event: toEvent(row), brand: b, link: `${appUrl()}/events` });
}

/** Hourly: a reminder to everyone confirmed for an event starting in the next 24 hours. */
export async function sendEventReminders() {
  const { rows } = await pool.query(
    `UPDATE chess_event_registrations r SET reminded_at=NOW()
     FROM chess_events e WHERE e.id=r.event_id AND r.state='confirmed' AND r.reminded_at IS NULL AND r.email<>'' AND e.review_status='approved'
       AND e.status='scheduled' AND e.starts_at > NOW() AND e.starts_at <= NOW() + INTERVAL '24 hours'
     RETURNING r.email, r.name, e.id AS event_id`,
  );
  const byEvent = new Map();
  for (const r of rows) byEvent.set(r.event_id, [...(byEvent.get(r.event_id) || []), r]);
  for (const [id, people] of byEvent) {
    const row = await loadEvent(id);
    if (row) await emailPeople('reminder', row, people);
  }
  return rows.length;
}

// ---------- the routes ----------

export async function handleChessEventRoute(req, res, url) {
  const { pathname } = url;
  const method = req.method;
  if (pathname.startsWith('/api/organizers')) return organizerRoutes(req, res, url);
  if (pathname.startsWith('/api/admin/chess-events') || pathname.startsWith('/api/admin/organizers')) return adminRoutes(req, res, url);
  if (!pathname.startsWith('/api/chess-events')) return NOT_HANDLED;

  // The public list.
  if (method === 'GET' && pathname === '/api/chess-events') {
    const params = url.searchParams;
    // when: past, all, or (by default, as on the home page) only events that haven't ended.
    const past = params.get('when') === 'past';
    const all = params.get('when') === 'all';
    const where = ["e.review_status='approved'", 'NOT o.suspended', 'e.starts_at IS NOT NULL'];
    if (!all) where.push(past ? 'e.ends_at < NOW()' : 'e.ends_at >= NOW()');
    const values = [];
    const add = (sql, value) => { values.push(value); where.push(sql.replace('?', `$${values.length}`)); };
    if (params.get('mode') === 'online') where.push("e.mode IN ('online','hybrid')");
    if (params.get('mode') === 'in_person') where.push("e.mode IN ('in_person','hybrid')");
    const list = (key, allowed) => String(params.get(key) || '').split(',').filter(v => allowed.includes(v));
    if (/^[A-Z]{2}$/.test(params.get('country') || '')) add('e.country=?', params.get('country'));
    const kinds = list('kind', KINDS);
    if (kinds.length) add('e.kind = ANY(?)', kinds);
    const clocks = list('tc', TIME_CONTROLS);
    if (clocks.length) add('e.time_control = ANY(?)', clocks);
    const rated = list('rated', RATED);
    if (rated.length) add('e.rated = ANY(?)', rated);
    if (params.get('price') === 'free') where.push('e.price=0');
    if (params.get('price') === 'paid') where.push('e.price>0');
    if (params.get('open') === '1') where.push("e.join_mode='register' AND e.status='scheduled' AND e.ends_at >= NOW() AND (e.registration_closes_at IS NULL OR e.registration_closes_at > NOW())");
    // Whole days (YYYY-MM-DD): an event matches when it runs on any day of the range.
    const day = key => { const v = params.get(key) || ''; return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : ''; };
    if (day('from')) add('e.ends_at >= ?::date', day('from'));
    if (day('to')) add("e.starts_at < ?::date + INTERVAL '1 day'", day('to'));
    if (params.get('organizer') && /^[a-z0-9-]{2,40}$/.test(params.get('organizer'))) add('o.handle=?', params.get('organizer'));
    const q = String(params.get('q') || '').trim().slice(0, 80);
    if (q) {
      values.push(`%${q.replace(/[\\%_]/g, m => `\\${m}`)}%`);
      const n = `$${values.length}`;
      where.push(`(e.title ILIKE ${n} OR e.city ILIKE ${n} OR e.summary ILIKE ${n} OR o.name ILIKE ${n} OR e.organizer_name ILIKE ${n})`);
    }
    const SORTS = {
      // All: what's coming, soonest first, then what's over, most recent first.
      soon: all
        ? '(e.ends_at < NOW()) ASC, CASE WHEN e.ends_at >= NOW() THEN e.starts_at END ASC, e.starts_at DESC'
        : `e.starts_at ${past ? 'DESC' : 'ASC'}`,
      new: 'e.created_at DESC',
      cheap: 'e.price ASC, e.starts_at ASC',
      dear: 'e.price DESC, e.starts_at ASC',
      popular: 'confirmed DESC, e.starts_at ASC',
    };
    const order = SORTS[params.get('sort')] || SORTS.soon;
    const limit = Math.min(120, Math.max(1, Number(params.get('limit')) || 24));
    const offset = Math.min(5000, Math.max(0, Math.floor(Number(params.get('offset')) || 0)));
    const filter = where.join(' AND ');
    const [{ rows }, { rows: [{ total }] }, { rows: countries }] = await Promise.all([
      pool.query(`${SELECT_EVENT} WHERE ${filter} ORDER BY ${order}, e.id LIMIT ${limit} OFFSET ${offset}`, values),
      pool.query(`SELECT COUNT(*)::int AS total FROM chess_events e JOIN event_organizers o ON o.id=e.organizer_id WHERE ${filter}`, values),
      pool.query("SELECT DISTINCT e.country FROM chess_events e JOIN event_organizers o ON o.id=e.organizer_id WHERE e.review_status='approved' AND NOT o.suspended AND e.country<>'' ORDER BY 1"),
    ]);
    return send(res, 200, { events: rows.map(row => toEvent(row, { full: false })), total, countries: countries.map(c => c.country) });
  }

  if (method === 'GET' && pathname === '/api/chess-events/mine') {
    const user = await requireUser(req, res);
    if (!user) return;
    const { rows } = await pool.query(`${SELECT_EVENT} WHERE e.owner_id=$1 ORDER BY e.created_at DESC`, [user.id]);
    return send(res, 200, { events: rows.map(row => toEvent(row, { full: false, manage: true })), organizer: await organizerOf(user.id) });
  }

  if (method === 'GET' && pathname === '/api/chess-events/registered') {
    const user = await requireUser(req, res);
    if (!user) return;
    const { rows } = await pool.query(
      `${SELECT_EVENT.replace('FROM chess_events e', ', r.state AS my_state, r.id AS my_id FROM chess_events e')}
       JOIN chess_event_registrations r ON r.event_id=e.id AND r.user_id=$1 AND r.state<>'cancelled'
       WHERE e.review_status='approved' ORDER BY e.starts_at DESC`,
      [user.id],
    );
    return send(res, 200, { events: rows.map(row => ({ ...toEvent(row, { full: false }), myState: row.my_state })) });
  }

  if (method === 'POST' && pathname === '/api/chess-events') {
    const user = await requireUser(req, res);
    if (!user) return;
    const organizer = await ensureOrganizer(user);
    if (organizer.suspended) return send(res, 403, { error: 'Your organizer profile is suspended. Contact us through Help and support.' });
    let event;
    try { event = await withMapQuery(normalizeEvent(await body(req))); } catch (error) { return invalid(res, error); }
    const keys = Object.keys(COLUMNS);
    const slug = await uniqueSlug(event.title);
    const { rows: [created] } = await pool.query(
      `INSERT INTO chess_events(slug,owner_id,organizer_id,${keys.map(k => COLUMNS[k]).join(',')})
       VALUES($1,$2,$3,${keys.map((k, i) => `$${i + 4}`).join(',')}) RETURNING id`,
      [slug, user.id, organizer.id, ...keys.map(k => dbValue(k, event[k]))],
    );
    return send(res, 201, toEvent(await loadEvent(created.id), { manage: true }));
  }

  const match = pathname.match(/^\/api\/chess-events\/([^/]+)(?:\/([a-z]+))?(?:\/([0-9a-f-]{36}))?$/i);
  if (!match) return NOT_HANDLED;
  const [, rawKey, action = '', subId] = match;
  const key = decodeURIComponent(rawKey);
  const row = await loadEvent(key);
  if (!row) return send(res, 404, { error: 'Event not found.' });
  const user = await currentUser(req);
  const manager = canManage(user, row);

  // One event's page.
  if (method === 'GET' && !action) {
    if (!isPublic(row) && !manager) return send(res, 404, { error: 'Event not found.' });
    const event = toEvent(row, { manage: manager });
    event.canManage = manager;
    if (user) {
      const { rows: [mine] } = await pool.query("SELECT id,state,name,email,phone,answers FROM chess_event_registrations WHERE event_id=$1 AND user_id=$2 AND state<>'cancelled'", [row.id, user.id]);
      if (mine) event.mine = { state: mine.state, position: mine.state === 'waitlisted' ? await waitlistPosition(row.id, mine.id) : null };
    }
    const { rows: [stats] } = await pool.query(
      "SELECT COUNT(*) FILTER (WHERE review_status='approved' AND status<>'cancelled' AND ends_at<NOW())::int AS completed FROM chess_events WHERE organizer_id=$1",
      [row.organizer_id],
    );
    event.organizer = { ...event.organizer, completed: stats.completed };
    return send(res, 200, event);
  }

  if (method === 'PATCH' && !action) {
    if (!manager) return send(res, 403, { error: 'Only the organizer can edit this event.' });
    const before = toEvent(row);
    let event;
    const complete = row.review_status === 'pending' || row.review_status === 'approved';
    try {
      event = await withMapQuery(normalizeEvent(await body(req), { complete, now: 0, confirmed: row.confirmed }));
    } catch (error) { return invalid(res, error); }
    const keys = Object.keys(COLUMNS);
    const slug = row.review_status === 'approved' || event.title === row.title ? row.slug : await uniqueSlug(event.title, row.id);
    await pool.query(
      `UPDATE chess_events SET slug=$2,${keys.map((k, i) => `${COLUMNS[k]}=$${i + 3}`).join(',')},updated_at=NOW() WHERE id=$1`,
      [row.id, slug, ...keys.map(k => dbValue(k, event[k]))],
    );
    const after = await loadEvent(row.id);
    // Tell the people registered when the event is called off or moved.
    if ((event.status === 'cancelled' || event.status === 'postponed') && before.status !== event.status && isPublic(after)) {
      const { rows: people } = await pool.query("SELECT email,name FROM chess_event_registrations WHERE event_id=$1 AND state IN ('confirmed','waitlisted')", [row.id]);
      emailPeople(event.status, after, people);
    }
    if (event.maxParticipants !== before.maxParticipants || event.waitlist !== before.waitlist) {
      const promoted = await withEvent(row.id, fillFromWaitlist);
      if (promoted.length) emailPeople('promoted', after, promoted);
    }
    return send(res, 200, { ...toEvent(await loadEvent(row.id), { manage: true }), canManage: true });
  }

  if (method === 'POST' && action === 'submit') {
    if (!manager) return send(res, 403, { error: 'Only the organizer can submit this event.' });
    if (row.review_status === 'approved' || row.review_status === 'pending') return send(res, 409, { error: 'This event was already sent.' });
    const { rows: [organizer] } = await pool.query('SELECT verified,suspended FROM event_organizers WHERE id=$1', [row.organizer_id]);
    if (organizer.suspended) return send(res, 403, { error: 'Your organizer profile is suspended. Contact us through Help and support.' });
    try { normalizeEvent(toEvent(row), { complete: true }); } catch (error) { return invalid(res, error); }
    if (organizer.verified) {
      await pool.query("UPDATE chess_events SET review_status='approved',auto_approved=TRUE,review_note='',reviewed_at=NOW(),reviewed_by=NULL,submitted_at=NOW() WHERE id=$1", [row.id]);
    } else {
      await pool.query("UPDATE chess_events SET review_status='pending',review_note='',submitted_at=NOW() WHERE id=$1", [row.id]);
      emailAdminsForReview(row);
    }
    return send(res, 200, { ...toEvent(await loadEvent(row.id), { manage: true }), canManage: true });
  }

  if (method === 'DELETE' && !action) {
    if (!manager) return send(res, 403, { error: 'Only the organizer can delete this event.' });
    if (row.confirmed + row.waitlisted > 0 && !isAdmin(user)) return send(res, 409, { error: 'People are registered for this event. Cancel it instead, so they are told.' });
    await pool.query('DELETE FROM chess_events WHERE id=$1', [row.id]);
    return send(res, 200, { ok: true });
  }

  // Joining.
  if (action === 'register' && method === 'POST') {
    const signedIn = await requireUser(req, res);
    if (!signedIn) return;
    if (!isPublic(row)) return send(res, 404, { error: 'Event not found.' });
    if (row.join_mode !== 'register') return send(res, 409, { error: 'This event takes sign-ups elsewhere.' });
    let entry;
    try { entry = normalizeRegistration(await body(req), row.form_fields); } catch (error) { return invalid(res, error); }
    const client = await pool.connect();
    let state;
    let registrationId;
    try {
      await client.query('BEGIN');
      const locked = await loadEventForUpdate(client, row.id);
      const phase = eventPhase(toEvent(locked, { full: false }));
      if (!JOINABLE.has(phase)) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Registration for this event is closed.' }); }
      const { rows: [existing] } = await client.query('SELECT id,state FROM chess_event_registrations WHERE event_id=$1 AND user_id=$2', [row.id, signedIn.id]);
      if (existing && existing.state !== 'cancelled') { await client.query('ROLLBACK'); return send(res, 409, { error: 'You are already registered for this event.' }); }
      const full = locked.max_participants && locked.confirmed >= locked.max_participants;
      if (full && !locked.waitlist) { await client.query('ROLLBACK'); return send(res, 409, { error: 'This event is full.' }); }
      state = full ? 'waitlisted' : 'confirmed';
      const { rows: [saved] } = await client.query(
        `INSERT INTO chess_event_registrations(event_id,user_id,name,email,phone,answers,state) VALUES($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT(event_id,user_id) DO UPDATE SET name=EXCLUDED.name,email=EXCLUDED.email,phone=EXCLUDED.phone,answers=EXCLUDED.answers,
           state=EXCLUDED.state,paid=FALSE,checked_in=FALSE,reminded_at=NULL,created_at=NOW(),updated_at=NOW()
         RETURNING id`,
        [row.id, signedIn.id, entry.name, entry.email, entry.phone, JSON.stringify(entry.answers), state],
      );
      registrationId = saved.id;
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally { client.release(); }
    const position = state === 'waitlisted' ? await waitlistPosition(row.id, registrationId) : null;
    const fresh = await loadEvent(row.id);
    sendEventEmail(state === 'waitlisted' ? 'waitlisted' : 'registered', { email: entry.email, name: entry.name },
      { event: toEvent(fresh), brand: await brand(), link: eventLink(fresh), position });
    if (state === 'confirmed') digestOwner(row.id);
    return send(res, 201, { state, position, confirmed: fresh.confirmed, waitlisted: fresh.waitlisted });
  }

  if (action === 'register' && method === 'DELETE') {
    const signedIn = await requireUser(req, res);
    if (!signedIn) return;
    const client = await pool.connect();
    let promoted = [];
    try {
      await client.query('BEGIN');
      const locked = await loadEventForUpdate(client, row.id);
      const { rows: [was] } = await client.query(
        "UPDATE chess_event_registrations SET state='cancelled',updated_at=NOW() WHERE event_id=$1 AND user_id=$2 AND state<>'cancelled' RETURNING id",
        [row.id, signedIn.id],
      );
      if (!was) { await client.query('ROLLBACK'); return send(res, 404, { error: 'You are not registered for this event.' }); }
      promoted = await fillFromWaitlist(client, locked);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally { client.release(); }
    const fresh = await loadEvent(row.id);
    if (promoted.length) emailPeople('promoted', fresh, promoted);
    return send(res, 200, { ok: true, confirmed: fresh.confirmed, waitlisted: fresh.waitlisted });
  }

  // The organizer's list of people.
  if (action === 'registrations' && method === 'GET') {
    if (!manager) return send(res, user ? 403 : 401, { error: user ? 'Only the organizer can see registrations.' : 'Sign in required.' });
    const { rows } = await pool.query(
      `SELECT ${REGISTRATION_COLS} FROM chess_event_registrations
       WHERE event_id=$1 ORDER BY CASE state WHEN 'confirmed' THEN 0 WHEN 'waitlisted' THEN 1 ELSE 2 END, created_at`,
      [row.id],
    );
    if (url.searchParams.get('format') === 'csv') {
      const extra = row.form_fields || [];
      const head = ['Name', 'Email', 'Phone', 'Status', 'Paid', 'Checked in', 'Registered', 'Added by organizer', ...extra];
      const lines = [head, ...rows.filter(r => r.state !== 'cancelled').map(r => [
        r.name, r.email, r.phone, r.state, r.paid ? 'yes' : 'no', r.checkedIn ? 'yes' : 'no', new Date(r.createdAt).toISOString(), r.manual ? 'yes' : 'no', ...extra.map(f => r.answers?.[f] ?? ''),
      ])].map(cols => cols.map(csvCell).join(','));
      res.writeHead(200, {
        'content-type': 'text/csv; charset=utf-8', 'cache-control': 'no-store',
        'content-disposition': `attachment; filename="${row.slug.replace(/[^\w-]/g, '') || 'event'}-registrations.csv"`,
      });
      return res.end(`﻿${lines.join('\r\n')}\r\n`);
    }
    return send(res, 200, { registrations: rows });
  }

  // The organizer adds someone by hand: a player who signed up by phone, WhatsApp or at the club.
  if (action === 'registrations' && method === 'POST' && !subId) {
    if (!manager) return send(res, user ? 403 : 401, { error: user ? 'Only the organizer can add people.' : 'Sign in required.' });
    const data = await body(req);
    let entry;
    try { entry = normalizeRegistration(data, row.form_fields, { manual: true }); } catch (error) { return invalid(res, error); }
    const wanted = data.state === 'waitlisted' ? 'waitlisted' : 'confirmed';
    const client = await pool.connect();
    let saved;
    try {
      await client.query('BEGIN');
      const locked = await loadEventForUpdate(client, row.id);
      if (entry.email) {
        const { rowCount } = await client.query("SELECT 1 FROM chess_event_registrations WHERE event_id=$1 AND lower(email)=lower($2) AND state<>'cancelled'", [row.id, entry.email]);
        if (rowCount) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Someone with this email is already on the list.', field: 'email' }); }
      }
      if (wanted === 'confirmed' && locked.max_participants && locked.confirmed >= locked.max_participants) {
        await client.query('ROLLBACK');
        return send(res, 409, { error: 'All places are taken. Add them to the waitlist, or raise the maximum in the event settings.', field: 'state' });
      }
      ({ rows: [saved] } = await client.query(
        `INSERT INTO chess_event_registrations(event_id,user_id,name,email,phone,answers,state,paid,added_by) VALUES($1,NULL,$2,$3,$4,$5,$6,$7,$8)
         RETURNING ${REGISTRATION_COLS}`,
        [row.id, entry.name, entry.email, entry.phone, JSON.stringify(entry.answers), wanted, wanted === 'confirmed' && data.paid === true, user.id],
      ));
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally { client.release(); }
    if (data.notify === true && entry.email && isPublic(row)) {
      const fresh = await loadEvent(row.id);
      const position = wanted === 'waitlisted' ? await waitlistPosition(row.id, saved.id) : null;
      sendEventEmail(wanted === 'waitlisted' ? 'waitlisted' : 'registered', { email: entry.email, name: entry.name }, { event: toEvent(fresh), brand: await brand(), link: eventLink(fresh), position });
    }
    return send(res, 201, saved);
  }

  if (action === 'registrations' && method === 'PATCH' && subId) {
    if (!manager) return send(res, 403, { error: 'Only the organizer can change registrations.' });
    const data = await body(req);
    const sets = [];
    const values = [subId, row.id];
    if (typeof data.paid === 'boolean') { values.push(data.paid); sets.push(`paid=$${values.length}`); }
    if (typeof data.checkedIn === 'boolean') { values.push(data.checkedIn); sets.push(`checked_in=$${values.length}`); }
    if (data.state === 'confirmed' || data.state === 'cancelled') { values.push(data.state); sets.push(`state=$${values.length}`); }
    if (!sets.length) return send(res, 400, { error: 'Nothing to change.' });
    const { before, updated, full, promoted } = await withEvent(row.id, async (client, locked) => {
      const { rows: [before] } = await client.query('SELECT state,email,name FROM chess_event_registrations WHERE id=$1 AND event_id=$2', [subId, row.id]);
      if (!before) return {};
      if (data.state === 'confirmed' && before.state !== 'confirmed' && locked.max_participants && locked.confirmed >= locked.max_participants) return { before, full: true };
      const { rows: [updated] } = await client.query(
      `UPDATE chess_event_registrations SET ${sets.join(',')},updated_at=NOW() WHERE id=$1 AND event_id=$2
       RETURNING ${REGISTRATION_COLS}`,
      values,
      );
      return { before, updated, promoted: before.state === 'confirmed' && updated.state === 'cancelled' ? await fillFromWaitlist(client, locked) : [] };
    });
    if (!before) return send(res, 404, { error: 'Registration not found.' });
    if (full) return send(res, 409, { error: 'All places are taken. Raise the maximum in the event settings first.' });
    const fresh = await loadEvent(row.id);
    if (before.state === 'waitlisted' && updated.state === 'confirmed') emailPeople('promoted', fresh, [updated]);
    if (promoted.length) emailPeople('promoted', fresh, promoted);
    return send(res, 200, updated);
  }

  return send(res, 405, { error: 'Method not allowed.' });
}

async function loadEventForUpdate(client, id) {
  await client.query('SELECT id FROM chess_events WHERE id=$1 FOR UPDATE', [id]);
  return loadEvent(id, client);
}

/** Runs `work(client, event)` with the event held, so places are never counted by two people at once. */
async function withEvent(id, work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client, await loadEventForUpdate(client, id));
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}

// ---------- organizer profiles ----------

async function organizerRoutes(req, res, url) {
  const { pathname } = url;
  if (pathname === '/api/organizers/me') {
    const user = await requireUser(req, res);
    if (!user) return;
    if (req.method === 'GET') return send(res, 200, await ensureOrganizer(user));
    if (req.method === 'PUT') {
      const current = await ensureOrganizer(user);
      let profile;
      try { profile = normalizeOrganizer(await body(req)); } catch (error) { return invalid(res, error); }
      const handle = profile.handle || current.handle;
      if (handle !== current.handle) {
        const { rowCount } = await pool.query('SELECT 1 FROM event_organizers WHERE handle=$1 AND id<>$2', [handle, current.id]);
        if (rowCount) return send(res, 409, { error: 'That profile address is taken. Try another.', field: 'handle' });
      }
      await pool.query(
        `UPDATE event_organizers SET handle=$2,name=$3,type=$4,bio=$5,logo=$6,country=$7,city=$8,contact_email=$9,contact_phone=$10,website=$11,socials=$12,updated_at=NOW() WHERE id=$1`,
        [current.id, handle, profile.name, profile.type, profile.bio, profile.logo, profile.country, profile.city, profile.contactEmail, profile.contactPhone, profile.website, JSON.stringify(profile.socials)],
      );
      return send(res, 200, await organizerOf(user.id));
    }
    return send(res, 405, { error: 'Method not allowed.' });
  }
  const match = pathname.match(/^\/api\/organizers\/([a-z0-9-]{2,40})$/);
  if (!match || req.method !== 'GET') return NOT_HANDLED;
  const { rows: [organizer] } = await pool.query(`SELECT ${ORGANIZER_COLS} FROM event_organizers WHERE handle=$1`, [match[1]]);
  if (!organizer || organizer.suspended) return send(res, 404, { error: 'Organizer not found.' });
  const stats = await organizerStats(organizer.id);
  const { rows } = await pool.query(
    `${SELECT_EVENT} WHERE e.organizer_id=$1 AND e.review_status='approved' AND e.starts_at IS NOT NULL ORDER BY e.starts_at DESC LIMIT 200`,
    [organizer.id],
  );
  const events = rows.map(row => toEvent(row, { full: false }));
  const now = Date.now();
  const { suspended, ...shown } = organizer;
  return send(res, 200, {
    ...shown,
    completed: stats.completed,
    upcomingCount: stats.upcoming,
    players: stats.players >= 10 ? stats.players : null,
    upcoming: events.filter(e => new Date(e.endsAt).getTime() >= now).reverse(),
    past: events.filter(e => new Date(e.endsAt).getTime() < now),
  });
}

// ---------- admin ----------

async function adminRoutes(req, res, url) {
  const admin = await currentUser(req);
  if (!admin) return send(res, 401, { error: 'Sign in required.' });
  if (!isAdmin(admin)) return send(res, 403, { error: 'Admin access required.' });
  const { pathname } = url;
  const method = req.method;

  if (method === 'GET' && pathname === '/api/admin/chess-events') {
    const review = ['pending', 'approved', 'rejected', 'draft'].includes(url.searchParams.get('review')) ? url.searchParams.get('review') : 'pending';
    const { rows } = await pool.query(
      `${SELECT_EVENT.replace('FROM chess_events e', ', o.verified AS organizer_verified FROM chess_events e')} WHERE e.review_status=$1
       ORDER BY ${review === 'pending' ? 'e.submitted_at ASC' : 'e.updated_at DESC'} LIMIT 200`,
      [review],
    );
    const { rows: [counts] } = await pool.query(
      "SELECT COUNT(*) FILTER (WHERE review_status='pending')::int AS pending FROM chess_events",
    );
    return send(res, 200, { events: rows.map(row => toEvent(row, { manage: true })), pending: counts.pending });
  }

  const eventAction = pathname.match(/^\/api\/admin\/chess-events\/([0-9a-f-]{36})\/(approve|reject|unpublish)$/i);
  if (method === 'POST' && eventAction) {
    const [, id, action] = eventAction;
    const row = await loadEvent(id);
    if (!row) return send(res, 404, { error: 'Event not found.' });
    if (action === 'approve') {
      if (row.review_status === 'approved') return send(res, 409, { error: 'This event was already approved.' });
      await pool.query("UPDATE chess_events SET review_status='approved',review_note='',reviewed_by=$2,reviewed_at=NOW(),auto_approved=FALSE WHERE id=$1", [id, admin.id]);
      emailOwner('approved', row);
    } else if (action === 'reject') {
      const note = String((await body(req)).note || '').trim().slice(0, 1000);
      if (!note) return send(res, 400, { error: 'Write the reason, so the organizer knows what to change.' });
      if (row.review_status === 'rejected') return send(res, 409, { error: 'This event was already rejected.' });
      await pool.query("UPDATE chess_events SET review_status='rejected',review_note=$3,reviewed_by=$2,reviewed_at=NOW() WHERE id=$1", [id, admin.id, note]);
      emailOwner('rejected', row, { note });
    } else {
      if (row.review_status !== 'approved') return send(res, 409, { error: 'Only a public event can be unpublished.' });
      const note = String((await body(req)).note || '').trim().slice(0, 1000);
      await pool.query("UPDATE chess_events SET review_status='rejected',review_note=$3,reviewed_by=$2,reviewed_at=NOW() WHERE id=$1", [id, admin.id, note || 'Unpublished by an admin.']);
      emailOwner('rejected', row, { note: note || 'Unpublished by an admin.' });
    }
    return send(res, 200, toEvent(await loadEvent(id), { manage: true }));
  }

  if (method === 'GET' && pathname === '/api/admin/organizers') {
    const values = [];
    const where = [];
    const verified = url.searchParams.get('verified');
    if (verified === 'yes') where.push('o.verified');
    if (verified === 'no') where.push('NOT o.verified');
    if (verified === 'suspended') where.push('o.suspended');
    const q = String(url.searchParams.get('q') || '').trim().slice(0, 80);
    if (q) { values.push(`%${q.replace(/[\\%_]/g, m => `\\${m}`)}%`); where.push(`(o.name ILIKE $1 OR o.handle ILIKE $1 OR u.email ILIKE $1)`); }
    const { rows } = await pool.query(
      `SELECT o.id,o.handle,o.name,o.type,o.logo,o.country,o.city,o.verified,o.verified_at AS "verifiedAt",o.verified_note AS "verifiedNote",o.suspended,
         o.created_at AS "createdAt",u.email AS "accountEmail",u.display_name AS "accountName",
         (SELECT COUNT(*) FROM chess_events e WHERE e.organizer_id=o.id)::int AS events,
         (SELECT COUNT(*) FROM chess_events e WHERE e.organizer_id=o.id AND e.review_status='approved' AND e.status<>'cancelled' AND e.ends_at<NOW())::int AS completed
       FROM event_organizers o JOIN users u ON u.id=o.user_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY o.verified DESC, o.created_at DESC LIMIT 300`,
      values,
    );
    return send(res, 200, { organizers: rows });
  }

  const organizerAction = pathname.match(/^\/api\/admin\/organizers\/([0-9a-f-]{36})\/(verify|unverify|suspend|unsuspend)$/i);
  if (method === 'POST' && organizerAction) {
    const [, id, action] = organizerAction;
    const note = String((await body(req)).note || '').trim().slice(0, 500);
    const sql = {
      verify: 'UPDATE event_organizers SET verified=TRUE,verified_at=NOW(),verified_by=$2,verified_note=$3,updated_at=NOW() WHERE id=$1',
      unverify: "UPDATE event_organizers SET verified=FALSE,verified_at=NULL,verified_by=NULL,verified_note=$3,updated_at=NOW() WHERE id=$1 AND $2::uuid IS NOT NULL",
      suspend: 'UPDATE event_organizers SET suspended=TRUE,verified=FALSE,verified_note=$3,updated_at=NOW() WHERE id=$1 AND $2::uuid IS NOT NULL',
      unsuspend: 'UPDATE event_organizers SET suspended=FALSE,updated_at=NOW() WHERE id=$1 AND $2::uuid IS NOT NULL AND $3::text IS NOT NULL',
    }[action];
    const { rowCount } = await pool.query(sql, [id, admin.id, note]);
    if (!rowCount) return send(res, 404, { error: 'Organizer not found.' });
    return send(res, 200, { ok: true });
  }

  return NOT_HANDLED;
}
