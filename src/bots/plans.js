/**
 * Subscriptions and what they open. Shared by the server (rules, settings, checkout) and the app.
 *
 *   Free     one Fast bot (latest 50 games), unlimited games
 *   Pro      up to 10 bots, Fast or In-depth (200 games)
 *   Premium  everything in Pro, Master bots (the newest 200 games in full, openings and tactics from up to 2,000) and every course
 *
 * Each paid tier is sold in several lengths at different prices (monthly, 3 months, yearly...).
 */

/** Subscription tiers, weakest first. */
export const SUB_TIERS = Object.freeze(['pro', 'premium']);
export const SUB_TIER_NAMES = Object.freeze({ pro: 'Pro', premium: 'Premium' });

/** True when `subscription` ({ tier }) includes everything `tier` does. Premium includes Pro. */
export function tierAtLeast(subscription, tier) {
  if (!subscription) return false;
  return SUB_TIERS.indexOf(subscription.tier || 'pro') >= SUB_TIERS.indexOf(tier);
}

/** Kinds of bot: how many games each learns from and which subscription it needs (null: free). */
export const BOT_TIERS = Object.freeze({
  fast: { games: 50, needs: null, name: 'Fast' },
  deep: { games: 200, needs: 'pro', name: 'In-depth' },
  master: { games: 2000, needs: 'premium', name: 'Master' },
});
export const botTierName = tier => BOT_TIERS[tier]?.name || 'In-depth';

/** Bots one account may keep: one without a subscription, this many with one. */
export const FREE_BOTS = 1;
export const SUBSCRIBER_BOTS = 10;

export const MAX_PLANS = 4;
export const DEFAULT_PLANS = Object.freeze([
  { id: 'd30', days: 30, price: 5, featured: false },
  { id: 'd90', days: 90, price: 12, featured: true },
  { id: 'd365', days: 365, price: 40, featured: false },
]);
export const DEFAULT_PREMIUM_PLANS = Object.freeze([
  { id: 'd30', days: 30, price: 12, featured: false },
  { id: 'd90', days: 90, price: 30, featured: true },
  { id: 'd365', days: 365, price: 100, featured: false },
]);

/**
 * Validated plans, shortest first, one per length. Settings saved before plans existed have a single
 * `price` and `days`; they become one plan. Nothing stored at all gives DEFAULT_PLANS.
 */
export function normalizePlans(input = {}, defaults = DEFAULT_PLANS) {
  let list = input.plans;
  if (!Array.isArray(list)) list = input.price !== undefined || input.days !== undefined ? [{ days: input.days ?? 30, price: input.price ?? 5 }] : defaults;
  if (!list.length) throw new Error('Add at least one plan.');
  if (list.length > MAX_PLANS) throw new Error(`At most ${MAX_PLANS} plans.`);
  const seen = new Set();
  const plans = list.map(raw => {
    const days = Number(raw.days), price = Number(raw.price);
    if (!Number.isInteger(days) || days < 1 || days > 366) throw new Error('A plan lasts 1 to 366 days.');
    if (!Number.isFinite(price) || price < 0 || price > 10000) throw new Error('A plan price must be between 0 and 10000.');
    if (seen.has(days)) throw new Error('Two plans have the same length.');
    seen.add(days);
    return { id: `d${days}`, days, price: Math.round(price * 100) / 100, featured: Boolean(raw.featured) };
  }).sort((a, b) => a.days - b.days);
  // at most one "most popular" plan
  let featured = false;
  for (const plan of plans) { if (plan.featured && featured) plan.featured = false; featured ||= plan.featured; }
  return plans;
}

/** English name of a plan length; translate it with t(). */
export function planName(days) {
  const names = { 7: 'Weekly', 30: 'Monthly', 90: '3 months', 180: '6 months', 365: 'Yearly', 366: 'Yearly' };
  return names[days] || '{n} days';
}

/** Translated plan name. `translate(text, params)` is t() in the app or a language-bound translate on the server. */
export const planLabel = (days, translate = (s, p) => s.replace('{n}', p?.n)) => translate(planName(days), { n: days });

/**
 * Percent saved compared with paying the shortest plan's daily rate for the same number of days.
 * 0 for the shortest plan, and below 5% (not worth a badge).
 */
export function savings(plan, plans) {
  const base = plans[0];
  if (!base || plan.days <= base.days || !base.price) return 0;
  const percent = Math.round((1 - plan.price / (base.price / base.days * plan.days)) * 100);
  return percent >= 5 ? percent : 0;
}
