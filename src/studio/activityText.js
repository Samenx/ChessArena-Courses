import { formatMoney } from '../commerce/money.js';

/** Plain-English sentences for the Studio activity feed (Studio → People). */
export const TIER = { pro: 'Pro', premium: 'Premium' };
const MARK = { best: 'the best move', excellent: 'an excellent move', good: 'a good move', inaccuracy: 'an inaccuracy', mistake: 'a mistake', blunder: 'a blunder' };
export const money = (n, currency) => (currency && currency !== 'USD' ? `${Number(n).toFixed(2)} ${currency}` : formatMoney(Number(n) || 0));
const signed = n => (n > 0 ? `+${n}` : `${n}`);

/** One activity row in plain words: what the person did. */
export function describe(row) {
  const d = row.detail || {}, book = row.book ? `“${row.book}”` : 'a course', lesson = row.lesson ? `“${row.lesson}”` : 'a lesson';
  switch (row.kind) {
    case 'account_created': return d.google ? 'Created an account with Google' : 'Created an account';
    case 'signup_complete': return 'Finished signing up';
    case 'signin_complete': return 'Signed in';
    case 'signup_view': return 'Opened the sign-up page';
    case 'onboarding_pick': return 'Answered the welcome questions';
    case 'visit': return 'Visited the site';
    case 'course_view': return `Looked at ${book}`;
    case 'search': return 'Searched the courses';
    case 'help_open': return 'Opened the help page';
    case 'app_open': return 'Opened the phone app';
    case 'puzzles_open': return 'Opened the puzzles';
    case 'road_open': return 'Opened the puzzle road';
    case 'practice_open': return 'Opened practice';
    case 'preview_start': return `Tried the free sample of ${book}`;
    case 'enroll': return `Started the free course ${book}`;
    case 'lesson_start': return `Started ${lesson} in ${book}`;
    case 'lesson_complete': return `Finished ${lesson} in ${book}`;
    case 'course_complete': return `Finished the whole course ${book}`;
    case 'badge_earned': return `Earned the badge for ${book}`;
    case 'voucher_earned': return `Earned the finishing voucher for ${book}`;
    case 'exercise_wrong': return `Got an exercise wrong in ${lesson}`;
    case 'exercise_skip': return `Skipped an exercise in ${lesson}`;
    case 'hint_used': return `Opened a hint in ${lesson}`;
    case 'problem_report': return `Reported a problem in ${lesson}`;
    case 'add_to_cart': return `Added ${book} to the cart`;
    case 'cart_view': return 'Looked at the cart';
    case 'checkout_start': return 'Started checking out';
    case 'purchase': return row.book ? `Bought ${book}` : 'Paid';
    case 'elodle_share': case 'share_result': return 'Shared a result';
    case 'rate_prompt': return 'Was asked to rate the app';
    case 'rate_click': return 'Opened the Google Play rating page';
    case 'puzzle': return `${d.result === 'win' ? 'Solved' : d.result === 'loss' ? 'Missed' : 'Played'} a puzzle${d.rating ? ` rated ${d.rating}` : ''}${d.delta ? ` (${signed(d.delta)})` : ''}`;
    case 'bot_game': {
      const result = { win: 'beat', loss: 'lost to', draw: 'drew against' }[d.result] || (d.status === 'active' ? 'is playing' : 'played');
      return `${result[0].toUpperCase()}${result.slice(1)} the bot ${d.bot || ''}${d.timeClass ? ` (${d.timeClass})` : ''}${d.moves ? ` · ${Math.ceil(d.moves / 2)} moves` : ''}`;
    }
    case 'evaluate': return d.answered ? `Evaluated a position${d.daily ? ' (daily)' : ''}: ${MARK[d.mark] || d.mark || 'answered'}, score ${d.score ?? '–'}${d.delta ? ` (${signed(d.delta)})` : ''}` : 'Opened a position to evaluate';
    case 'elodle': return `Played Elodle${d.daily ? ' (daily)' : ''}: guessed ${d.white ?? '?'} / ${d.black ?? '?'}, score ${d.score ?? '–'}`;
    case 'order': return `Order ${d.number || ''}: ${(d.items || []).join(', ') || 'courses'} · ${money(d.total, d.currency)} · ${d.status}`;
    case 'subscription': return d.gift ? `Was given ${TIER[d.tier] || d.tier} for ${d.days} days` : `${d.status === 'active' ? 'Started' : d.status === 'pending' ? 'Asked for' : 'Was refused'} ${TIER[d.tier] || d.tier} for ${d.days} days · ${money(d.amount, d.currency)}`;
    case 'review': return `Rated ${book} ${d.rating} out of 5`;
    case 'support': return `Asked for help: “${d.subject || d.kind}”`;
    case 'gave_course': return `${d.admin || 'An admin'} gave them “${d.title}”`;
    case 'took_course': return `${d.admin || 'An admin'} took back their “${d.title}”`;
    case 'gave_plan': return `${d.admin || 'An admin'} gave them ${TIER[d.tier] || d.tier} for ${d.days} days, free`;
    case 'ended_plan': return `${d.admin || 'An admin'} ended their ${TIER[d.tier] || d.tier} plan`;
    default: return row.kind.replace(/_/g, ' ');
  }
}
