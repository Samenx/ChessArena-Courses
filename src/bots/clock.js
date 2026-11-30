/**
 * Game clock for bot games. The server is the authority: it stores each side's remaining time and
 * when the current turn started, and charges the elapsed time when a move arrives.
 */
export const CLOCK_PRESETS = [
  { id: 'none', label: 'No clock' },
  { id: '3+2', minutes: 3, increment: 2 },
  { id: '5+0', minutes: 5, increment: 0 },
  { id: '10+0', minutes: 10, increment: 0 },
  { id: '15+10', minutes: 15, increment: 10 },
];

/** { initial, increment } in ms for a preset id, or null for an untimed game. */
export function clockFor(id) {
  const preset = CLOCK_PRESETS.find(item => item.id === id && item.minutes);
  return preset ? { initial: preset.minutes * 60_000, increment: preset.increment * 1000 } : null;
}

/**
 * Charges the side to move for the time since its turn started. Returns the new remaining times and
 * whether that side ran out (`flagged`). Increment is added only for a move made in time.
 */
export function chargeMove({ white, black, increment = 0 }, side, elapsed) {
  const left = (side === 'w' ? white : black) - Math.max(0, elapsed);
  if (left <= 0) return { white: side === 'w' ? 0 : white, black: side === 'b' ? 0 : black, flagged: true };
  const next = left + increment;
  return { white: side === 'w' ? next : white, black: side === 'b' ? next : black, flagged: false };
}

/** Remaining time of each side right now, counting down the side to move. */
export function liveClock({ white, black, turnStartedAt }, sideToMove, now = Date.now()) {
  const running = Math.max(0, now - new Date(turnStartedAt).getTime());
  return { white: sideToMove === 'w' ? Math.max(0, white - running) : white, black: sideToMove === 'b' ? Math.max(0, black - running) : black };
}

/** "4:05", or "0:09.4" in the last ten seconds. */
export function formatClock(ms) {
  const value = Math.max(0, ms);
  if (value < 10_000) return `0:0${(value / 1000).toFixed(1)}`.replace('0:010', '0:10');
  const total = Math.ceil(value / 1000);
  const minutes = Math.floor(total / 60);
  return `${minutes}:${String(total % 60).padStart(2, '0')}`;
}
