/**
 * The brand name appears in every page's title. Reading it once and keeping it (until an admin saves
 * new brand settings) spares the database a query per page view, so a sleeping hosted database is
 * not woken by health pings or crawlers.
 */
let cached = null;

export async function cachedBrandName(load) {
  if (cached === null) cached = (await load()) || '';
  return cached;
}

export function forgetBrandName() {
  cached = null;
}
