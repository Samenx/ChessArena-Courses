/*
 * Our partners: the poster each one gets, and the checks on the list. Shared by the page, the Studio
 * and the API.
 */

const POSTERS = [['king', 'green'], ['queen', 'red'], ['rook', 'blue'], ['bishop', 'gold'], ['knight', 'teal'], ['pawn', 'plum']]
  .map(([piece, color]) => ({ piece, color }));

/** The chess piece and colour behind a partner, by their place in the list. */
export const posterFor = index => POSTERS[index % POSTERS.length];

export const MAX_PARTNERS = 63;
export const PARTNER_LIMITS = { name: 80, info: 600 };

/** An error that names the partner it is about, so the Studio can open it. */
function problem(message, index) { return Object.assign(new Error(message), { index }); }

function text(value) { return typeof value === 'string' ? value.trim() : ''; }

function linkOf(value, index) {
  const raw = text(value);
  if (!raw) return '';
  let url = null;
  try { url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`); } catch { /* reported below */ }
  if (!url || !['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.') || url.href.length > 500) throw problem('A partner’s link must be a website address, like https://example.com.', index);
  return url.href;
}

/** Checks and cleans the partner list. Throws an error with a message for the admin. */
export function normalizePartners(input) {
  if (!Array.isArray(input)) throw new Error('The partner list is not valid.');
  if (input.length > MAX_PARTNERS) throw new Error('There can be at most 63 partners.');
  const ids = new Set();
  return input.map((item, index) => {
    const name = text(item?.name), info = text(item?.info), infoAr = text(item?.infoAr), image = text(item?.image);
    if (!name) throw problem('Every partner needs a name.', index);
    if (name.length > PARTNER_LIMITS.name) throw problem('A partner’s name can be up to 80 characters.', index);
    if (info.length > PARTNER_LIMITS.info || infoAr.length > PARTNER_LIMITS.info) throw problem('The text about a partner can be up to 600 characters.', index);
    if (image && !/^\/media\/[\w.-]{1,200}$/.test(image)) throw problem('A partner’s image must be an uploaded picture.', index);
    let id = /^[\w-]{1,40}$/.test(item?.id || '') ? item.id : `p${index + 1}`;
    while (ids.has(id)) id = `${id.slice(0, 36)}-${index + 1}`;
    ids.add(id);
    return { id, name, image, link: linkOf(item.link, index), info, infoAr };
  });
}
