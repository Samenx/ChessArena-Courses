/**
 * Named opening positions (/openings.json: { "board side castling ep": "Opening name" }), loaded once
 * per page. Bot games use the names; bot building uses the positions as known theory that needs no engine.
 */
let openingsPromise = null;
export const loadOpenings = () => (openingsPromise ||= fetch('/openings.json').then(r => (r.ok ? r.json() : {})).catch(() => ({})));

/** The opening positions as a Set of FEN keys, for src/botcore/build.js. */
export const loadOpeningBook = async () => new Set(Object.keys(await loadOpenings()));
