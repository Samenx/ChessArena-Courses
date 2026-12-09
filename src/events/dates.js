/** Date shortcuts for browsing events, as whole days (YYYY-MM-DD) on the visitor's own calendar. */

const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plusDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** A date preset as a whole-day range on the visitor's own calendar. "This weekend" is Friday to Sunday. */
export function presetRange(preset, now = new Date()) {
  if (preset === 'today') return [dayKey(now), dayKey(now)];
  if (preset === 'week') return [dayKey(now), dayKey(plusDays(now, 6))];
  if (preset === 'month') return [dayKey(now), dayKey(plusDays(now, 29))];
  if (preset === 'weekend') {
    const day = now.getDay(); // Sunday 0 … Saturday 6
    const friday = day === 0 ? plusDays(now, -2) : day === 6 ? plusDays(now, -1) : plusDays(now, 5 - day);
    return [dayKey(day === 0 || day === 6 ? now : friday), dayKey(plusDays(friday, 2))];
  }
  return ['', ''];
}
