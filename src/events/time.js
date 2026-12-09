/**
 * Event times. An event happens at a wall-clock time in its own time zone ("10:00 in Amman"); the
 * database keeps the instant in UTC. These helpers convert both ways with Intl, no time zone library.
 */

/** True when `zone` is an IANA time zone this runtime knows. */
export function validTimeZone(zone) {
  if (typeof zone !== 'string' || !zone || zone.length > 64) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return true; } catch { return false; }
}

/** The viewer's own time zone, or UTC. */
export function localTimeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}

function partsIn(date, zone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date);
  const get = type => Number(parts.find(part => part.type === type)?.value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour') % 24, minute: get('minute'), second: get('second') };
}

/** Minutes `zone` is ahead of UTC at the instant `date`. */
export function zoneOffset(date, zone) {
  const p = partsIn(date, zone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

/** "2026-12-20T10:00" in `zone` → ISO instant (UTC). Returns '' for an empty or invalid value. */
export function zonedToIso(local, zone) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(local || ''));
  if (!match || !validTimeZone(zone)) return '';
  const [, y, mo, d, h, mi] = match.map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  // Two passes settle the offset across daylight-saving changes.
  let instant = wall - zoneOffset(new Date(wall), zone) * 60000;
  instant = wall - zoneOffset(new Date(instant), zone) * 60000;
  return new Date(instant).toISOString();
}

/** ISO instant → "2026-12-20T10:00" as the clock reads in `zone` (for <input type="datetime-local">). */
export function isoToZoned(iso, zone) {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime()) || !validTimeZone(zone)) return '';
  const p = partsIn(date, zone);
  const pad = n => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** Common time zones offered first in the picker; any valid IANA zone is accepted. */
export const COMMON_ZONES = [
  'Asia/Amman', 'Asia/Riyadh', 'Asia/Dubai', 'Asia/Qatar', 'Asia/Kuwait', 'Asia/Baghdad', 'Asia/Beirut', 'Asia/Jerusalem', 'Africa/Cairo',
  'Africa/Casablanca', 'Africa/Tunis', 'Africa/Algiers', 'Europe/Istanbul', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Europe/Madrid',
  'Europe/Moscow', 'Asia/Kolkata', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Sydney', 'America/New_York', 'America/Chicago', 'America/Denver',
  'America/Los_Angeles', 'America/Sao_Paulo', 'UTC',
];
