import { formatMoney } from '../commerce/money.js';
import { t } from '../i18n.js';

/** Plain sentences for the Studio activity feed (Studio → People), in the reader's language. */
export const TIER = { pro: 'Pro', premium: 'Premium' };
const MARK = { best: 'the best move', excellent: 'an excellent move', good: 'a good move', inaccuracy: 'an inaccuracy', mistake: 'a mistake', blunder: 'a blunder' };
const PUZZLE = { win: 'Solved a puzzle', loss: 'Missed a puzzle' };
const GAME = { win: 'Beat the bot {bot}', loss: 'Lost to the bot {bot}', draw: 'Drew against the bot {bot}' };
const PLAN = { active: 'Started {plan} for {days} days', pending: 'Asked for {plan} for {days} days' };
export const money = (n, currency) => (currency && currency !== 'USD' ? `${Number(n).toFixed(2)} ${currency}` : formatMoney(Number(n) || 0));
const signed = n => (n > 0 ? `+${n}` : `${n}`);
const change = delta => (delta ? ` (${signed(delta)})` : '');

/** One activity row in plain words: what the person did. */
export function describe(row) {
  const d = row.detail || {};
  const book = row.book ? `“${row.book}”` : t('a course'), lesson = row.lesson ? `“${row.lesson}”` : t('a lesson');
  const admin = d.admin || t('An admin'), plan = t(TIER[d.tier] || d.tier);
  switch (row.kind) {
    case 'account_created': return d.google ? t('Created an account with Google') : t('Created an account');
    case 'signup_complete': return t('Finished signing up');
    case 'signin_complete': return t('Signed in');
    case 'signup_view': return t('Opened the sign-up page');
    case 'onboarding_pick': return t('Answered the welcome questions');
    case 'visit': return t('Visited the site');
    case 'course_view': return t('Looked at {book}', { book });
    case 'search': return t('Searched the courses');
    case 'help_open': return t('Opened the help page');
    case 'app_open': return t('Opened the phone app');
    case 'puzzles_open': return t('Opened the puzzles');
    case 'road_open': return t('Opened the puzzle road');
    case 'practice_open': return t('Opened practice');
    case 'preview_start': return t('Tried the free sample of {book}', { book });
    case 'enroll': return t('Started the free course {book}', { book });
    case 'lesson_start': return t('Started {lesson} in {book}', { lesson, book });
    case 'lesson_complete': return t('Finished {lesson} in {book}', { lesson, book });
    case 'course_complete': return t('Finished the whole course {book}', { book });
    case 'badge_earned': return t('Earned the badge for {book}', { book });
    case 'voucher_earned': return t('Earned the finishing voucher for {book}', { book });
    case 'exercise_wrong': return t('Got an exercise wrong in {lesson}', { lesson });
    case 'exercise_skip': return t('Skipped an exercise in {lesson}', { lesson });
    case 'hint_used': return t('Opened a hint in {lesson}', { lesson });
    case 'problem_report': return t('Reported a problem in {lesson}', { lesson });
    case 'add_to_cart': return t('Added {book} to the cart', { book });
    case 'cart_view': return t('Looked at the cart');
    case 'checkout_start': return t('Started checking out');
    case 'purchase': return row.book ? t('Bought {book}', { book }) : t('Paid');
    case 'elodle_share': case 'share_result': return t('Shared a result');
    case 'rate_prompt': return t('Was asked to rate the app');
    case 'rate_click': return t('Opened the Google Play rating page');
    case 'puzzle': return `${t(PUZZLE[d.result] || 'Played a puzzle')}${d.rating ? ` ${t('rated {rating}', { rating: d.rating })}` : ''}${change(d.delta)}`;
    case 'bot_game': return `${t(GAME[d.result] || (d.status === 'active' ? 'Is playing the bot {bot}' : 'Played the bot {bot}'), { bot: d.bot || '' })}${d.timeClass ? ` (${t(d.timeClass)})` : ''}${d.moves ? ` · ${t('{n} moves', { n: Math.ceil(d.moves / 2) })}` : ''}`;
    case 'evaluate': return d.answered
      ? `${t(d.daily ? 'Evaluated a position (daily): {mark}, score {score}' : 'Evaluated a position: {mark}, score {score}', { mark: t(MARK[d.mark] || d.mark || 'answered'), score: d.score ?? '–' })}${change(d.delta)}`
      : t('Opened a position to evaluate');
    case 'elodle': return t(d.daily ? 'Played Elodle (daily): guessed {white} / {black}, score {score}' : 'Played Elodle: guessed {white} / {black}, score {score}', { white: d.white ?? '?', black: d.black ?? '?', score: d.score ?? '–' });
    case 'order': return `${t('Order {number}: {items}', { number: d.number || '', items: (d.items || []).join(', ') || t('courses') })} · ${money(d.total, d.currency)} · ${t(d.status)}`;
    case 'subscription': return d.gift
      ? t('Was given {plan} for {days} days', { plan, days: d.days })
      : `${t(PLAN[d.status] || 'Was refused {plan} for {days} days', { plan, days: d.days })} · ${money(d.amount, d.currency)}`;
    case 'review': return t('Rated {book} {rating} out of 5', { book, rating: d.rating });
    case 'support': return t('Asked for help: “{subject}”', { subject: d.subject || t(d.kind) });
    case 'gave_course': return t('{admin} gave them “{title}”', { admin, title: d.title });
    case 'took_course': return t('{admin} took back their “{title}”', { admin, title: d.title });
    case 'gave_plan': return t('{admin} gave them {plan} for {days} days, free', { admin, plan, days: d.days });
    case 'ended_plan': return t('{admin} ended their {plan} plan', { admin, plan });
    default: return row.kind.replace(/_/g, ' ');
  }
}
