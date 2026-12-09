/** "Add to calendar": a Google Calendar link and an .ics file for every other calendar app. */

const stamp = iso => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Where the event happens, as one line for calendars. */
export function eventPlace(event) {
  if (event.mode === 'online') return event.onlineUrl || event.externalUrl || '';
  return [event.venue, event.address, event.city].filter(Boolean).join(', ');
}

export function googleCalendarUrl(event, pageUrl = '') {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${stamp(event.startsAt)}/${stamp(event.endsAt || event.startsAt)}`,
    details: [event.summary, pageUrl].filter(Boolean).join('\n\n'),
    location: eventPlace(event),
    ctz: event.timeZone || 'UTC',
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

/** RFC 5545 text escaping, and lines folded at 75 octets. */
const escape = value => String(value || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, m => `\\${m}`);
function fold(line) {
  const out = [];
  let rest = line;
  while (new TextEncoder().encode(rest).length > 75) {
    let cut = 75;
    while (new TextEncoder().encode(rest.slice(0, cut)).length > 75) cut -= 1;
    out.push(rest.slice(0, cut));
    rest = ` ${rest.slice(cut)}`;
  }
  out.push(rest);
  return out.join('\r\n');
}

export function icsFile(event, pageUrl = '', now = new Date()) {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Chess Arena//Events//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${event.id || event.slug}@chess-arena`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(event.startsAt)}`,
    `DTEND:${stamp(event.endsAt || event.startsAt)}`,
    `SUMMARY:${escape(event.title)}`,
    `DESCRIPTION:${escape([event.summary, pageUrl].filter(Boolean).join('\n\n'))}`,
    `LOCATION:${escape(eventPlace(event))}`,
    pageUrl ? `URL:${pageUrl}` : '',
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean);
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
