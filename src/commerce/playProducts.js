/**
 * Google Play product ids, shared by the server, the app and the Studio.
 *  - A course: a one-time product whose id the admin types in the course settings (course_<name>).
 *  - A Pro or Premium pass: a one-time product named <tier>_<plan id>, e.g. pro_d30 or premium_d90,
 *    one per plan length in Site settings → Pricing. Passes do not renew, like the site's plans.
 */
const PASS = /^(pro|premium)_d(\d{1,3})$/;
const PRODUCT = /^[a-z0-9][a-z0-9_.]{2,98}$/;

export const passProductId = (tier, planId) => `${tier}_${planId}`;

/** { tier, days } for a pass product id, or null. */
export function parsePass(productId) {
  const m = PASS.exec(String(productId || ''));
  if (!m) return null;
  const days = Number(m[2]);
  return days >= 1 && days <= 366 ? { tier: m[1], days } : null;
}

/** A course's Play product id as the admin typed it: '' for none, or throws with what is wrong. */
export function normalizePlayProductId(value) {
  const id = String(value ?? '').trim().toLowerCase();
  if (!id) return '';
  if (!PRODUCT.test(id)) throw new Error('A Google Play product ID is 3 to 99 lowercase letters, digits, _ or ., starting with a letter or digit.');
  if (PASS.test(id)) throw new Error('That ID is reserved for the Pro and Premium passes. Use something like course_' + id.replace(/\W/g, '') + '.');
  return id;
}

/** The pass products for the current plans: [{ productId, tier, planId, days }]. */
export function passProducts(settings = {}) {
  const list = [];
  for (const [tier, plans] of [['pro', settings.plans || []], ['premium', settings.premiumPlans || []]])
    for (const plan of plans) list.push({ productId: passProductId(tier, plan.id), tier, planId: plan.id, days: plan.days });
  return list;
}
