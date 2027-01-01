import React, { useEffect, useState } from 'react';
import { Check, Copy, EyeOff, RefreshCw, Trash2 } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { promoProblem } from '../commerce/promo.js';
import { EmptyState } from '../ui/common.jsx';
import { currentCurrency, formatMoney } from '../commerce/money.js';
import { KingGlyph } from '../ui/pieces.jsx';
import { dateLocale, t } from '../i18n.js';

// ---------------------------------------------------------------- analytics

const FUNNEL = [
  ['visit', 'Visited the site'],
  ['course_view', 'Opened a course page'],
  ['signup_view', 'Opened sign-up'],
  ['signup_complete', 'Created an account'],
  ['add_to_cart', 'Added a paid course to the cart'],
  ['enroll', 'Enrolled in a free course'],
  ['purchase', 'Got a paid course'],
  ['lesson_start', 'Started a lesson'],
  ['lesson_complete', 'Completed a lesson'],
  ['course_complete', 'Completed a course'],
];
const BOT_FUNNEL = [
  ['created', 'Started a bot'],
  ['ready', 'Got a bot built'],
  ['played', 'Played a bot'],
  ['won', 'Beat a bot'],
  ['shared', 'Shared a result picture'],
  ['joined', 'Joined a friend’s bot'],
  ['subscribed', 'Started Pro or Premium'],
];
const STRUGGLE_LABEL = { exercise_wrong: 'Wrong answers', exercise_skip: 'Skipped', hint_used: 'Hints opened' };

export function AnalyticsPanel() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = () => { setError(''); api(`/api/admin/analytics?days=${days}`).then(setData).catch(e => setError(e.message)); };
  useEffect(load, [days]);
  if (error) return <p className="callout callout-bad">{t(error)}</p>;
  if (!data) return <div className="loading"><span className="spinner" /></div>;
  const people = key => data.funnel[key]?.people || 0;
  const titleOf = id => data.courses.find(c => c.id === id)?.title || id;
  return (
    <div className="analytics">
      <div className="filters">
        <div className="segmented" role="radiogroup" aria-label={t('Time range')}>
          {[7, 30, 90, 365].map(d => <button key={d} className={days === d ? 'is-on' : ''} onClick={() => setDays(d)}>{d === 365 ? t('12 months') : t('{d} days', { d })}</button>)}
        </div>
        <button className="btn btn-sm btn-quiet" onClick={load}><RefreshCw size={14} /> {t('Refresh')}</button>
      </div>

      <section className="panel">
        <header className="panel-head"><div><h3>{t('Learner funnel')}</h3><p className="muted small">{t('Distinct people (signed-in accounts or browsers) who reached each step in the last {days} days. The percentage is the share of all visitors.', { days })}</p></div></header>
        <Funnel steps={FUNNEL.map(([key, label]) => [label, people(key)])} of="visitors" />
      </section>

      {data.bots && (
        <section className="panel">
          <header className="panel-head"><div><h3>{t('Bot funnel')}</h3><p className="muted small">{t('People who reached each step with the chess bots in the last {days} days. The percentage is the share of people who started a bot.', { days })}</p></div></header>
          <Funnel steps={BOT_FUNNEL.map(([key, label]) => [label, data.bots[key] || 0])} />
        </section>
      )}

      {data.app && (
        <section className="panel">
          <header className="panel-head"><div><h3>{t('Phone app')}</h3><p className="muted small">{t('The Android app, notifications and ratings. Devices and daily reminders are totals now; the rest are for the last {days} days.', { days })}</p></div></header>
          <dl className="stat-row">
            {[[t('Opened the app'), data.app.opened], [t('Allowed notifications'), data.app.notifications], [t('Daily reminder on'), data.app.daily], [t('Asked to rate'), data.app.ratePrompts], [t('Opened the Play rating page'), data.app.rateClicks], [t('Reviews reported'), data.app.reviewReports]].map(([label, n]) => (
              <div key={label}><dt>{t(label)}</dt><dd>{n}</dd></div>
            ))}
          </dl>
        </section>
      )}

      {data.guess && (
        <section className="panel">
          <header className="panel-head"><div><h3>{t('Elodle')}</h3><p className="muted small">{t('Guesses in the last {days} days. Extra games are the ones Pro players take after the daily game. Games waiting is a total now.', { days })}</p></div></header>
          <dl className="stat-row">
            {[[t('Daily guesses'), data.guess.daily], [t('Extra games'), data.guess.extra], ['Players', data.guess.players], [t('Pro players'), data.guess.proPlayers], [t('Average score (of 200)'), data.guess.averageScore], [t('Results shared'), data.guess.shares], [t('Games waiting'), data.guess.pool]].map(([label, n]) => (
              <div key={label}><dt>{t(label)}</dt><dd>{n}</dd></div>
            ))}
          </dl>
        </section>
      )}

      <section className="panel">
        <header className="panel-head"><div><h3>{t('Courses')}</h3><p className="muted small">{t('Which courses learners use. Learners, started and completed are all-time; views and wrong answers are for the selected period.')}</p></div></header>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('Course')}</th><th className="num">{t('Views')}</th><th className="num">{t('Sample tries')}</th><th className="num">{t('Learners')}</th><th className="num">{t('Started')}</th><th className="num">{t('Completed')}</th><th className="num">{t('Avg. progress')}</th><th className="num">{t('Badges')}</th><th className="num">{t('Wrong answers')}</th></tr></thead>
            <tbody>
              {data.courses.map(c => (
                <tr key={c.id}>
                  <td>{c.title} {c.status !== 'published' && <span className="badge">{t(c.status)}</span>}</td>
                  <td className="num">{c.views}</td><td className="num">{c.previews}</td><td className="num">{c.learners}</td><td className="num">{c.started}</td>
                  <td className="num">{c.completed}{c.started ? <small className="muted"> ({Math.round(c.completed / c.started * 100)}%)</small> : null}</td>
                  <td className="num">{c.avg_progress}%</td><td className="num">{c.badges}</td><td className="num">{c.wrong_moves}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="analytics-pair">
        <section className="panel">
          <header className="panel-head"><div><h3>{t('Where learners stop')}</h3><p className="muted small">{t('The last lesson opened by learners who have not finished the course and have not been back for 7 days.')}</p></div></header>
          {data.stops.length ? (
            <table className="table"><thead><tr><th>{t('Course')}</th><th>{t('Lesson')}</th><th className="num">{t('Learners')}</th></tr></thead>
              <tbody>{data.stops.slice(0, 15).map((row, i) => <tr key={i}><td>{titleOf(row.bookId)}</td><td>{row.lesson}</td><td className="num">{row.learners}</td></tr>)}</tbody></table>
          ) : <p className="muted small">{t('No stalled learners yet.')}</p>}
        </section>
        <section className="panel">
          <header className="panel-head"><div><h3>{t('Where learners struggle')}</h3><p className="muted small">{t('Exercises and quizzes with the most wrong answers, skips and hints in the period.')}</p></div></header>
          {data.struggles.length ? (
            <table className="table"><thead><tr><th>{t('Course · lesson')}</th><th>{t('Signal')}</th><th className="num">{t('Times')}</th><th className="num">{t('People')}</th></tr></thead>
              <tbody>{data.struggles.slice(0, 15).map((row, i) => <tr key={i}><td>{titleOf(row.bookId)} · {row.lesson}</td><td>{t(STRUGGLE_LABEL[row.name]) || row.name}</td><td className="num">{row.times}</td><td className="num">{row.people}</td></tr>)}</tbody></table>
          ) : <p className="muted small">{t('No exercise data yet.')}</p>}
        </section>
      </div>

      <section className="panel">
        <header className="panel-head"><div><h3>{t('Day by day')}</h3></div></header>
        {data.daily.length ? (
          <div className="table-wrap"><table className="table"><thead><tr><th>{t('Day')}</th><th className="num">{t('Visitors')}</th><th className="num">{t('Sign-ups')}</th><th className="num">{t('Enrolments')}</th><th className="num">{t('Lessons completed')}</th></tr></thead>
            <tbody>{data.daily.slice().reverse().map(row => <tr key={row.day}><td>{row.day}</td><td className="num">{row.visitors}</td><td className="num">{row.signups}</td><td className="num">{row.enrollments}</td><td className="num">{row.lessons}</td></tr>)}</tbody></table></div>
        ) : <p className="muted small">{t('No activity recorded yet. Data starts collecting from now on.')}</p>}
      </section>
    </div>
  );
}

/** A funnel from [label, people] steps; each step shows its share of the one above. */
/** Steps are not strictly one after another, so each one is compared with the first. */
function Funnel({ steps, of = 'the first step' }) {
  const top = Math.max(1, ...steps.map(([, n]) => n));
  return (
    <ol className="funnel">
      {steps.map(([label, n], i) => {
        const rate = i && steps[0][1] && n <= steps[0][1] ? Math.round(n / steps[0][1] * 100) : null;
        return (
          <li key={label} title={rate !== null ? t('{label}: {n} people ({rate}% of {of})', { label: t(label), n, rate, of: t(of) }) : t('{label}: {n} people', { label: t(label), n })}>
            <span className="funnel-label">{t(label)}</span>
            <span className="funnel-track"><span className="funnel-bar" style={{ width: `${Math.max(n ? 1.5 : 0, n / top * 100)}%` }} /></span>
            <span className="funnel-value"><b>{n}</b>{rate !== null && <small>{rate}%</small>}</span>
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------- promo codes

const EMPTY_PROMO = { code: '', type: 'percent', value: '', expiresAt: '', maxUses: '', active: true, appliesTo: 'courses', bookId: '', subTier: '', oneBook: false };
// "Works on" is one select: what the code covers, then which course or which plans.
const scopeValue = form => (form.appliesTo === 'subscriptions' ? `subscriptions:${form.subTier || ''}` : form.appliesTo === 'all' ? 'all:' : form.oneBook ? 'one:' : `courses:${form.bookId || ''}`);
const fromScope = value => {
  const [scope, target] = value.split(':');
  if (scope === 'one') return { appliesTo: 'courses', bookId: '', subTier: '', oneBook: true };
  return { appliesTo: scope, bookId: scope === 'courses' ? target : '', subTier: scope === 'subscriptions' ? target : '', oneBook: false };
};
const SCOPE_HINTS = {
  one: 'The discount comes off one course only. If the cart has several, it comes off the most expensive one.',
  course: 'The discount applies only to this course (in either language). In a cart without it, the code is declined.',
  subscriptions: 'Learners type the code when they subscribe to the chess bots. A 100% code starts the subscription at once, with no payment to confirm.',
  all: 'Works in the cart for any course, and when subscribing to the chess bots.',
};
const scopeLabel = promo => (promo.appliesTo === 'subscriptions'
  ? (promo.subTier ? promo.subTier === 'premium' ? t('Premium subscriptions') : t('Pro subscriptions') : t('Bot subscriptions'))
  : promo.appliesTo === 'all' ? t('Courses and subscriptions') : null);
const dateInput = iso => (iso ? new Date(iso).toISOString().slice(0, 10) : '');

const sentence = text => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Promo codes. `mine`: an instructor's own codes, each for one of their books (`books` holds only those).
 * `added`: a code made elsewhere on the page, to show in the list. `changes`: goes up when uses may have changed.
 */
export function PromoPanel({ notify, books = [], mine = false, added = null, changes = 0, onCopyLink = null }) {
  const url = mine ? '/api/instructor/promos' : '/api/admin/promos';
  const empty = mine ? { ...EMPTY_PROMO, bookId: books[0]?.id || '' } : EMPTY_PROMO;
  // One entry per course: language editions share a code, so list only the main (first) edition.
  const courses = books.filter(book => !book.editionGroup || books.find(item => item.editionGroup === book.editionGroup)?.id === book.id);
  const [list, setList] = useState(null);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api(url).then(setList).catch(e => notify(e.message)); }, [changes]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (added) setList(old => [added, ...(old || []).filter(p => p.id !== added.id)]); }, [added]);
  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    // The expiry date is inclusive: the code works until the end of that day.
    const body = { ...form, expiresAt: form.expiresAt ? `${form.expiresAt}T23:59:59` : '' };
    try {
      const saved = editing
        ? await api(`${url}/${enc(editing)}`, { method: 'PATCH', body })
        : await api(url, { method: 'POST', body });
      setList(old => (editing ? old.map(p => (p.id === saved.id ? saved : p)) : [saved, ...old]));
      setForm(empty); setEditing(null);
      notify(editing ? t('Promo code updated.') : t('Promo code {code} created.', { code: saved.code }));
    } catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  const toggle = async promo => {
    try {
      const saved = await api(`${url}/${enc(promo.id)}`, { method: 'PATCH', body: { ...promo, active: !promo.active } });
      setList(old => old.map(p => (p.id === saved.id ? saved : p)));
    } catch (e) { notify(e.message); }
  };
  const remove = async promo => {
    if (!window.confirm(t('Delete the promo code {code}?', { code: promo.code }))) return;
    try { await api(`${url}/${enc(promo.id)}`, { method: 'DELETE' }); setList(old => old.filter(p => p.id !== promo.id)); } catch (e) { notify(e.message); }
  };
  return (
    <div className="stack">
      <form className="panel stack" onSubmit={submit}>
        <header className="panel-head"><div><h3>{editing ? t('Edit {code}', { code: form.code }) : t('New promo code')}</h3><p className="muted small">{mine ? t('Students type the code on the page of your book. Below 100% the price goes down and they pay you the rest on WhatsApp. A 100% code gives them the book at once.') : t('Learners type the code in their cart, or when subscribing to the chess bots. Each account can use a code once. A 100% code makes it free.')}</p></div></header>
        <div className="field-row">
          <label className="field"><span className="field-label">{t('Code')}</span><input className="input" required value={form.code} onChange={e => setForm({ ...form, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') })} maxLength={40} placeholder="SPRING25" dir="ltr" /></label>
          <label className="field"><span className="field-label">{t('Discount')}</span>
            <span className="inline-form one-line">
              <input className="input" required type="number" min="0.01" step="0.01" max={form.type === 'percent' ? 100 : undefined} value={form.value} onChange={e => setForm({ ...form, value: e.target.value })} />
              <select className="select" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}><option value="percent">{t('% off')}</option><option value="amount">{t('{symbol} off', { symbol: currentCurrency().symbol })}</option></select>
            </span>
          </label>
        </div>
        <div className="field-row">
          <label className="field"><span className="field-label">{t('Expires')} <i>{t('last day it works · empty = never')}</i></span><input className="input" type="date" value={form.expiresAt} onChange={e => setForm({ ...form, expiresAt: e.target.value })} /></label>
          <label className="field"><span className="field-label">{t('How many people can use it')} <i>{t('empty = unlimited')}</i></span><input className="input" type="number" min="1" step="1" value={form.maxUses} onChange={e => setForm({ ...form, maxUses: e.target.value })} /></label>
        </div>
        {mine ? (
          <label className="field"><span className="field-label">{t('Works on this book')}</span>
            <select className="select" required value={form.bookId} onChange={e => setForm({ ...form, bookId: e.target.value })}>{courses.map(book => <option key={book.id} value={book.id}>{book.title}</option>)}</select>
            <span className="field-hint">{t('A use is counted when the student gets the book, not when they press Buy.')}</span>
          </label>
        ) : <label className="field"><span className="field-label">{t('Works on')}</span>
          <select className="select" value={scopeValue(form)} onChange={e => setForm({ ...form, ...fromScope(e.target.value) })}>
            <optgroup label={t('Courses')}>
              <option value="courses:">{t('All courses — the whole cart')}</option>
              <option value="one:">{t('Any one course — the learner picks')}</option>
              {form.bookId && !courses.some(book => book.id === form.bookId) && <option value={`courses:${form.bookId}`}>{list?.find(p => p.bookId === form.bookId)?.bookTitle || t('Selected course')}</option>}
              {courses.map(book => <option key={book.id} value={`courses:${book.id}`}>{book.status !== 'published' ? t('Only “{title}” (draft)', { title: book.title }) : t('Only “{title}”', { title: book.title })}</option>)}
            </optgroup>
            <optgroup label={t('Chess bot subscriptions')}>
              <option value="subscriptions:">{t('Any plan, Pro or Premium')}</option>
              <option value="subscriptions:pro">{t('Pro plans only')}</option>
              <option value="subscriptions:premium">{t('Premium plans only')}</option>
            </optgroup>
            <optgroup label={t('Both')}>
              <option value="all:">{t('All courses and every subscription plan')}</option>
            </optgroup>
          </select>
          {(form.bookId || form.oneBook || form.appliesTo !== 'courses') && <span className="field-hint">{form.bookId ? t(SCOPE_HINTS.course) : form.oneBook ? t(SCOPE_HINTS.one) : t(SCOPE_HINTS[form.appliesTo])}</span>}
        </label>}
        <label className="check"><input type="checkbox" checked={form.active} onChange={e => setForm({ ...form, active: e.target.checked })} /> {t('Active')}</label>
        <div className="inline-form">
          <button className="btn btn-primary" disabled={busy}>{editing ? t('Save changes') : t('Create promo code')}</button>
          {editing && <button type="button" className="btn btn-quiet" onClick={() => { setEditing(null); setForm(empty); }}>{t('Cancel')}</button>}
        </div>
      </form>
      <section className="panel">
        <header className="panel-head"><div><h3>{t('Promo codes')}</h3></div><span className="muted small">{t('{n} codes', { n: list?.length || 0 })}</span></header>
        {!list ? <span className="spinner" /> : list.length ? (
          <div className="table-wrap"><table className="table table-cards">
            <thead><tr><th>{t('Code')}</th><th>{t('Discount')}</th><th>{t('Works on')}</th><th>{t('Expires')}</th><th className="num">{t('Used')}</th><th>{t('Status')}</th><th /></tr></thead>
            <tbody>{list.map(promo => {
              const problem = promoProblem(promo);
              return (
                <tr key={promo.id}>
                  <td><code>{promo.code}</code></td>
                  <td data-label={t('Discount')}>{rewardOff(promo)}</td>
                  <td data-label={t('Works on')}>{scopeLabel(promo) || (promo.bookId ? <span dir="auto">{promo.bookTitle}</span> : promo.oneBook ? t('Any one course') : <span className="muted">{t('All courses')}</span>)}</td>
                  <td data-label={t('Expires')}>{promo.expiresAt ? new Date(promo.expiresAt).toLocaleDateString(dateLocale()) : t('Never')}</td>
                  <td className="num" data-label={t('Used')}>{promo.usedCount}{promo.maxUses ? ` / ${promo.maxUses}` : ''}</td>
                  <td data-label={t('Status')}>{problem ? <span className="badge badge-draft badge-off">{sentence(t(problem.replace('That promo code ', '').replace(/\.$/, '')))}</span> : <span className="badge badge-published"><Check size={11} /> {t('Usable')}</span>}</td>
                  <td><div className="row-actions">
                    {onCopyLink && !problem && <button className="btn btn-sm btn-quiet" onClick={() => onCopyLink(promo)}>{t('Copy link')}</button>}
                    <button className="btn btn-sm btn-quiet" onClick={() => toggle(promo)}>{promo.active ? t('Deactivate') : t('Activate')}</button>
                    <button className="btn btn-sm btn-quiet" onClick={() => { setEditing(promo.id); setForm({ code: promo.code, type: promo.type, value: promo.value, expiresAt: dateInput(promo.expiresAt), maxUses: promo.maxUses ?? '', active: promo.active, appliesTo: promo.appliesTo || 'courses', bookId: promo.bookId || '', subTier: promo.subTier || '', oneBook: promo.oneBook === true }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>{t('Edit')}</button>
                    <button className="icon-btn icon-btn-sm danger-text" onClick={() => remove(promo)} aria-label={t('Delete {code}', { code: promo.code })}><Trash2 size={14} /></button>
                  </div></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        ) : <EmptyState glyph="%" title={t('No promo codes yet')}>{t('Create one above.')}</EmptyState>}
      </section>
      {!mine && <RewardPanel notify={notify} courses={courses} />}
    </div>
  );
}

// ---------------------------------------------------------------- course-finish vouchers

const EMPTY_REWARD = { bookId: '', type: 'percent', value: '', use: 'all', targetBookId: '', validDays: '', active: true };
const rewardUse = r => (r.targetBookId ? t('Only “{targetTitle}”', { targetTitle: r.targetTitle || t('a course') }) : r.oneBook ? t('Any one course') : t('All courses in the cart'));
const rewardOff = r => (r.type === 'amount' ? t('{price} off', { price: formatMoney(r.value) }) : `${Number(r.value)}${t('% off')}`);

/** Courses that give each learner a personal one-use voucher when they finish every lesson. */
function RewardPanel({ notify, courses }) {
  const [list, setList] = useState(null);
  const [form, setForm] = useState(EMPTY_REWARD);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/admin/rewards').then(setList).catch(e => notify(e.message)); }, []);
  const toBody = f => ({ bookId: f.bookId, type: f.type, value: f.value, oneBook: f.use === 'one', targetBookId: f.use === 'course' ? f.targetBookId : '', validDays: f.validDays, active: f.active });
  const submit = async event => {
    event.preventDefault();
    if (form.use === 'course' && !form.targetBookId) { notify(t('Choose the course the voucher is for.')); return; }
    setBusy(true);
    try {
      const saved = editing
        ? await api(`/api/admin/rewards/${enc(editing)}`, { method: 'PATCH', body: toBody(form) })
        : await api('/api/admin/rewards', { method: 'POST', body: toBody(form) });
      setList(old => (editing ? old.map(r => (r.id === saved.id ? saved : r)) : [saved, ...old]));
      setForm(EMPTY_REWARD); setEditing(null);
      notify(editing ? t('Voucher updated.') : t('Finishing “{bookTitle}” now gives a voucher.', { bookTitle: saved.bookTitle }));
    } catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  const edit = r => {
    setEditing(r.id);
    setForm({ bookId: r.bookId, type: r.type, value: r.value, use: r.targetBookId ? 'course' : r.oneBook ? 'one' : 'all', targetBookId: r.targetBookId || '', validDays: r.validDays ?? '', active: r.active });
  };
  const toggle = async r => {
    try {
      const saved = await api(`/api/admin/rewards/${enc(r.id)}`, { method: 'PATCH', body: { ...toBody({ ...r, use: r.targetBookId ? 'course' : r.oneBook ? 'one' : 'all', validDays: r.validDays ?? '' }), active: !r.active } });
      setList(old => old.map(item => (item.id === saved.id ? saved : item)));
    } catch (e) { notify(e.message); }
  };
  const remove = async r => {
    if (!window.confirm(t('Stop giving a voucher for finishing “{bookTitle}”? Vouchers learners already earned keep working.', { bookTitle: r.bookTitle }))) return;
    try { await api(`/api/admin/rewards/${enc(r.id)}`, { method: 'DELETE' }); setList(old => old.filter(item => item.id !== r.id)); } catch (e) { notify(e.message); }
  };
  const taken = new Set((list || []).filter(r => r.id !== editing).map(r => r.bookId));
  return (
    <>
      <form className="panel stack" onSubmit={submit}>
        <header className="panel-head"><div>
          <h3>{editing ? t('Edit finishing voucher') : t('Voucher for finishing a course')}</h3>
          <p className="muted small">{t('When a learner finishes every lesson of the course, in either language, they get their own code. It works once, only on their account. The course page shows the offer under the price.')}</p>
        </div></header>
        <label className="field"><span className="field-label">{t('Course they finish')}</span>
          <select className="select" required value={form.bookId} onChange={e => setForm({ ...form, bookId: e.target.value })}>
            <option value="">{t('Choose a course…')}</option>
            {courses.map(book => <option key={book.id} value={book.id} disabled={taken.has(book.id)}>{book.title}{book.status !== 'published' ? ` ${t('(draft)')}` : ''}{taken.has(book.id) ? ` ${t('— already has one')}` : ''}</option>)}
          </select>
        </label>
        <div className="field-row">
          <label className="field"><span className="field-label">{t('Discount')}</span>
            <span className="inline-form one-line">
              <input className="input" required type="number" min="0.01" step="0.01" max={form.type === 'percent' ? 100 : undefined} value={form.value} onChange={e => setForm({ ...form, value: e.target.value })} />
              <select className="select" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}><option value="percent">{t('% off')}</option><option value="amount">{t('{symbol} off', { symbol: currentCurrency().symbol })}</option></select>
            </span>
          </label>
          <label className="field"><span className="field-label">{t('Days it stays valid')} <i>{t('from when they earn it · empty = always')}</i></span><input className="input" type="number" min="1" max="3650" step="1" value={form.validDays} onChange={e => setForm({ ...form, validDays: e.target.value })} /></label>
        </div>
        <div className="field-row">
          <label className="field"><span className="field-label">{t('The voucher works on')}</span>
            <select className="select" value={form.use} onChange={e => setForm({ ...form, use: e.target.value })}>
              <option value="all">{t('All courses — the whole cart')}</option>
              <option value="one">{t('Any one course — the learner picks')}</option>
              <option value="course">{t('One course I choose')}</option>
            </select>
          </label>
          {form.use === 'course' && (
            <label className="field"><span className="field-label">{t('Which course')}</span>
              <select className="select" required value={form.targetBookId} onChange={e => setForm({ ...form, targetBookId: e.target.value })}>
                <option value="">{t('Choose a course…')}</option>
                {courses.map(book => <option key={book.id} value={book.id}>{book.title}</option>)}
              </select>
            </label>
          )}
        </div>
        {form.use === 'one' && <span className="field-hint">{t(SCOPE_HINTS.one)}</span>}
        <label className="check"><input type="checkbox" checked={form.active} onChange={e => setForm({ ...form, active: e.target.checked })} /> {t('Active')}</label>
        {editing && <p className="muted small">{t('Changes apply to vouchers earned from now on. Codes already given keep their discount.')}</p>}
        <div className="inline-form">
          <button className="btn btn-primary" disabled={busy}>{editing ? t('Save changes') : t('Add voucher')}</button>
          {editing && <button type="button" className="btn btn-quiet" onClick={() => { setEditing(null); setForm(EMPTY_REWARD); }}>{t('Cancel')}</button>}
        </div>
      </form>
      <section className="panel">
        <header className="panel-head"><div><h3>{t('Finishing vouchers')}</h3></div><span className="muted small">{t('{n} courses', { n: list?.length || 0 })}</span></header>
        {list?.length ? (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>{t('Course they finish')}</th><th>{t('Voucher')}</th><th>{t('Works on')}</th><th>{t('Valid')}</th><th className="num">{t('Earned')}</th><th className="num">{t('Used')}</th><th /></tr></thead>
            <tbody>{list.map(r => (
              <tr key={r.id}>
                <td dir="auto">{r.bookTitle}{!r.active && <> <span className="badge badge-draft">{t('Off')}</span></>}</td>
                <td>{rewardOff(r)}</td>
                <td dir="auto">{rewardUse(r)}</td>
                <td>{r.validDays ? t('{validDays} days', { validDays: r.validDays }) : t('Always')}</td>
                <td className="num">{r.earned}</td>
                <td className="num">{r.used}</td>
                <td><div className="row-actions">
                  <button className="btn btn-sm btn-quiet" onClick={() => toggle(r)}>{r.active ? t('Turn off') : t('Turn on')}</button>
                  <button className="btn btn-sm btn-quiet" onClick={() => edit(r)}>{t('Edit')}</button>
                  <button className="icon-btn icon-btn-sm danger-text" onClick={() => remove(r)} aria-label={t('Delete the voucher for {bookTitle}', { bookTitle: r.bookTitle })}><Trash2 size={14} /></button>
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <EmptyState glyph="★" title={t('No finishing vouchers yet')}>{t('Pick a course above to reward learners who finish it.')}</EmptyState>}
      </section>
    </>
  );
}

// ---------------------------------------------------------------- support inbox

const KIND = { help: 'Question', problem: 'Problem report', recovery: 'Account recovery' };

export function SupportInbox({ notify }) {
  const [list, setList] = useState(null);
  const [links, setLinks] = useState({});
  useEffect(() => { api('/api/admin/support').then(setList).catch(e => notify(e.message)); }, []);
  const setStatus = async (item, status) => {
    try { await api(`/api/admin/support/${enc(item.id)}`, { method: 'PATCH', body: { status } }); setList(old => old.map(x => (x.id === item.id ? { ...x, status } : x))); } catch (e) { notify(e.message); }
  };
  const resetLink = async item => {
    try {
      const data = await api(`/api/admin/users/${enc(item.userId)}/reset-link`, { method: 'POST' });
      setLinks(old => ({ ...old, [item.id]: `${window.location.origin}${data.path}` }));
    } catch (e) { notify(e.message); }
  };
  const copy = async text => { try { await navigator.clipboard.writeText(text); notify(t('Link copied.')); } catch { notify(t('Select the link and copy it.')); } };
  if (!list) return <div className="loading"><span className="spinner" /></div>;
  const open = list.filter(item => item.status === 'open').length;
  return (
    <section className="panel">
      <header className="panel-head"><div><h3>{t('Help requests')}</h3><p className="muted small">{t('Questions, problem reports and password recovery requests from learners. Answer by email, then mark them resolved.')}</p></div><span className="muted small">{t('{open} open', { open })}</span></header>
      {list.length ? (
        <ul className="inbox">
          {list.map(item => (
            <li key={item.id} className={`inbox-item ${item.status === 'resolved' ? 'is-resolved' : ''}`}>
              <div className="inbox-head">
                <span className={`badge ${item.kind === 'problem' ? 'badge-draft' : ''}`}>{t(KIND[item.kind])}</span>
                <b dir="auto">{item.subject || t(KIND[item.kind])}</b>
                <span className="muted small">{item.userName ? `${item.userName} · ` : ''}<span dir="ltr">{item.email}</span> · {new Date(item.createdAt).toLocaleString(dateLocale())}</span>
              </div>
              {item.message && <p className="inbox-message" dir="auto">{item.message}</p>}
              {item.context && <p className="muted small">{t('Where: {context}', { context: item.context })}</p>}
              {item.kind === 'recovery' && item.userId && item.status === 'open' && (
                links[item.id]
                  ? <div className="reset-link"><input className="input" readOnly value={links[item.id]} onFocus={e => e.target.select()} dir="ltr" /><button className="btn btn-sm" onClick={() => copy(links[item.id])}><Copy size={14} /> {t('Copy')}</button><small className="muted">{t('Send this one-time link to the learner. It works for 48 hours.')}</small></div>
                  : <button className="btn btn-sm btn-primary" onClick={() => resetLink(item)}>{t('Create a password reset link')}</button>
              )}
              <div className="inline-form">
                {item.status === 'open'
                  ? <button className="btn btn-sm" onClick={() => setStatus(item, 'resolved')}><Check size={14} /> {t('Mark resolved')}</button>
                  : <button className="btn btn-sm btn-quiet" onClick={() => setStatus(item, 'open')}>{t('Reopen')}</button>}
              </div>
            </li>
          ))}
        </ul>
      ) : <EmptyState glyph="✉" title={t('No messages')}>{t('Requests sent from the Help page and “Report a problem” appear here.')}</EmptyState>}
    </section>
  );
}

// ---------------------------------------------------------------- reported reviews

const REASON_LABEL = { spam: 'Spam or advertising', offensive: 'Rude or offensive', off_topic: 'Not about the course', other: 'Something else' };

/** Course reviews learners reported. Three reports hide a review until it is kept or hidden here. */
export function ReviewReports({ notify }) {
  const [list, setList] = useState(null);
  const load = () => api('/api/admin/review-reports').then(setList).catch(e => notify(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const decide = async (item, action) => {
    try { await api(`/api/admin/reviews/${enc(item.id)}/${action}`, { method: 'POST' }); setList(old => old.filter(x => x.id !== item.id)); notify(action === 'hide' ? t('Review hidden.') : t('Review kept on the course page.')); }
    catch (e) { notify(e.message); }
  };
  if (!list) return <div className="loading"><span className="spinner" /></div>;
  return (
    <section className="panel">
      <header className="panel-head"><div><h3>{t('Reported reviews')}</h3><p className="muted small">{t('Course reviews that learners reported. A review reported by 3 people is hidden until you decide. Keep it to show it again, or hide it for good.')}</p></div><span className="muted small">{t('{n} to check', { n: list.length })}</span></header>
      {list.length ? (
        <ul className="inbox">
          {list.map(item => (
            <li key={item.id} className="inbox-item">
              <div className="inbox-head">
                <span className={`badge ${item.hidden ? 'badge-draft' : ''}`}>{item.hidden ? t('Hidden now') : t('Visible')}</span>
                <b dir="auto">{item.bookTitle}</b>
                <span className="muted small">{item.author} · {item.rating}★ · {item.reports} {item.reports === 1 ? t('report') : t('reports')}: {(item.reasons || []).map(r => t(REASON_LABEL[r] || r)).join(', ')}</span>
              </div>
              <p className="inbox-message" dir="auto">{item.body || <span className="muted">{t('(rating only, no text)')}</span>}</p>
              <div className="inline-form">
                <button className="btn btn-sm" onClick={() => decide(item, 'keep')}><Check size={14} /> {t('Keep')}</button>
                <button className="btn btn-sm btn-quiet" onClick={() => decide(item, 'hide')}><EyeOff size={14} /> {t('Hide')}</button>
              </div>
            </li>
          ))}
        </ul>
      ) : <EmptyState glyph="★" title={t('Nothing to check')}>{t('Reviews that learners report appear here.')}</EmptyState>}
    </section>
  );
}

// ---------------------------------------------------------------- payments

const ORDER_TABS = [['paid', 'Paid'], ['refunded', 'Refunded'], ['cancelled', 'Cancelled']];
const when = value => (value ? new Date(value).toLocaleString(dateLocale()) : '');

/**
 * Cards, CliQ, Google Play and every course order. Cards and Google Play unlock by themselves; a CliQ order is
 * approved here once the transfer shows in the bank app.
 */
export function PaymentsPanel({ notify }) {
  const [settings, setSettings] = useState(null);
  const [number, setNumber] = useState('');
  const [waiting, setWaiting] = useState([]);
  const [status, setStatus] = useState('paid');
  const [query, setQuery] = useState('');
  const [orders, setOrders] = useState(null);
  const [subs, setSubs] = useState([]);
  const [busy, setBusy] = useState('');
  const load = () => {
    api(`/api/admin/payments?status=${status}&q=${enc(query.trim())}`).then(setOrders).catch(e => notify(e.message));
    api('/api/admin/payments?status=pending_payment').then(setWaiting).catch(() => {});
    api('/api/admin/bot-subscriptions').then(rows => setSubs(rows.filter(s => s.status === 'pending'))).catch(() => {});
  };
  useEffect(() => { api('/api/admin/payments/settings').then(s => { setSettings(s); setNumber(s.whatsapp ? `+${s.whatsapp}` : ''); }).catch(e => notify(e.message)); }, []);
  useEffect(() => { const id = setTimeout(load, query ? 250 : 0); return () => clearTimeout(id); }, [status, query]);
  const saveNumber = async event => {
    event.preventDefault();
    try { const s = await api('/api/admin/payments/settings', { method: 'PUT', body: { whatsapp: number } }); setSettings(s); setNumber(s.whatsapp ? `+${s.whatsapp}` : ''); notify(s.whatsapp ? t('WhatsApp checkout is on.') : t('WhatsApp checkout is off.')); } catch (e) { notify(e.message); }
  };
  const review = async (order, action) => {
    if (action === 'refund' && !window.confirm(t('Take back order {reference}? Send the money back yourself first. The courses leave the buyer\'s library.', { reference: order.reference }))) return;
    if (action === 'reject' && !window.confirm(t('Reject order {reference}? The buyer gets nothing and has to check out again.', { reference: order.reference }))) return;
    setBusy(order.id);
    try { await api(`/api/admin/payments/${enc(order.id)}/${action}`, { method: 'POST' }); notify(action === 'refund' ? t('{reference} is refunded. The courses left the buyer\'s library.', { reference: order.reference }) : action === 'approve' ? t('{reference} approved. The courses are in the buyer\'s library.', { reference: order.reference }) : t('{reference} rejected.', { reference: order.reference })); load(); }
    catch (e) { notify(e.message); load(); } finally { setBusy(''); }
  };
  const reviewSub = async (sub, action) => {
    setBusy(sub.id);
    try { await api(`/api/admin/bot-subscriptions/${enc(sub.id)}`, { method: 'PATCH', body: { action } }); notify(action === 'confirm' ? t('Subscription activated.') : t('Request rejected.')); load(); }
    catch (e) { notify(e.message); } finally { setBusy(''); }
  };
  const money = (amount, code) => formatMoney(amount, code === currentCurrency().code ? currentCurrency() : { code, symbol: code, position: 'after' });
  const orderRow = o => (
    <li key={o.id} className="payment-row">
      <div className="payment-main">
        <b dir="ltr">{o.reference}</b>
        <span>{o.userName || '—'} · <span dir="ltr">{o.userEmail}</span></span>
        <small dir="auto">{o.items.map(i => i.title).join(' · ')}</small>
        <small className="muted">{when(o.createdAt)}{o.promoCode ? ` ${t('· code {promoCode} −{price}', { promoCode: o.promoCode, price: money(o.discount, o.currency) })}` : ''}{o.status === 'pending_payment' && o.expiresAt ? ` ${t('· expires {date}', { date: new Date(o.expiresAt).toLocaleDateString(dateLocale()) })}` : ''}{o.reviewedAt ? ` ${t('· reviewed {reviewedAt}', { reviewedAt: when(o.reviewedAt) })}` : ''}</small>
      </div>
      <b className="payment-total">{money(o.total, o.currency)}</b>
      {o.status === 'paid' && o.byHand && o.total > 0 && <div className="row-actions"><button className="btn btn-sm btn-quiet" disabled={busy === o.id} onClick={() => review(o, 'refund')}>{t('Mark as refunded')}</button></div>}
      {o.status === 'pending_payment' && <div className="row-actions"><button className="btn btn-sm btn-primary" disabled={busy === o.id} onClick={() => review(o, 'approve')}><Check size={14} /> {t('Approve')}</button><button className="btn btn-sm btn-quiet" disabled={busy === o.id} onClick={() => review(o, 'reject')}>{t('Reject')}</button></div>}
    </li>
  );
  return (
    <div className="studio-panel payments-admin">
      <CardPayments money={money} notify={notify} />

      <section className="panel">
        <header className="panel-head"><div><h3>{t('CliQ on WhatsApp')}</h3><p className="muted small">{t('Buyers can choose CliQ: WhatsApp opens on this number with their order number, items and total. Reply with your CliQ alias, check the transfer in your bank app, then approve the order here. Leave empty to turn CliQ off.')}</p></div>
          <span className={`badge ${settings?.whatsapp ? '' : 'badge-draft'}`}>{settings?.whatsapp ? t('On') : t('Off')}</span></header>
        <form className="inline-form" onSubmit={saveNumber}>
          <label className="field grow"><span className="field-label">{t('WhatsApp number')}</span><input className="input" dir="ltr" inputMode="tel" value={number} onChange={e => setNumber(e.target.value)} placeholder="+962 79 123 4567" maxLength={24} /></label>
          <button className="btn btn-primary" disabled={!settings || number.replace(/\D/g, '') === (settings.whatsapp || '')}>{t('Save')}</button>
        </form>
      </section>

      {waiting.length > 0 && (
        <section className="panel">
          <header className="panel-head"><div><h3>{t('CliQ orders waiting')}</h3><p className="muted small">{t('Approve only when the transfer is in your bank app. Unpaid orders expire after 7 days.')}</p></div><span className="muted small">{waiting.length}</span></header>
          <ul className="payment-list">{waiting.map(orderRow)}</ul>
        </section>
      )}

      {subs.length > 0 && (
        <section className="panel">
          <header className="panel-head"><div><h3>{t('CliQ subscriptions waiting')}</h3><p className="muted small">{t('Confirm when the transfer for the reference has arrived. A renewal starts when the current period ends.')}</p></div><span className="muted small">{subs.length}</span></header>
          <ul className="payment-list">
            {subs.map(s => (
              <li key={s.id} className="payment-row">
                <div className="payment-main"><b dir="ltr">{s.reference || '—'}</b><span>{s.userName} · <span dir="ltr">{s.userEmail}</span></span><small className="muted">{t('Bot subscription, {days} days · {createdAt}', { days: s.days, createdAt: when(s.createdAt) })}{s.promoCode ? <> {t('· code')} <code>{s.promoCode}</code>{t(', {price} off {price2}', { price: money(s.discount, s.currency), price2: money(s.listPrice, s.currency) })}</> : ''}</small></div>
                <b className="payment-total">{money(s.amount, s.currency)}</b>
                <div className="row-actions"><button className="btn btn-sm btn-primary" disabled={busy === s.id} onClick={() => reviewSub(s, 'confirm')}><Check size={14} /> {t('Approve')}</button><button className="btn btn-sm btn-quiet" disabled={busy === s.id} onClick={() => reviewSub(s, 'reject')}>{t('Reject')}</button></div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel">
        <header className="panel-head"><div><h3>{t('Course orders')}</h3><p className="muted small">{t('Every course bought on the website and in the app. Search by reference, name or email.')}</p></div>
          <button className="btn btn-sm btn-quiet" onClick={load}><RefreshCw size={14} /> {t('Refresh')}</button></header>
        <div className="payments-tools">
          <div className="segmented" role="tablist">{ORDER_TABS.map(([key, label]) => <button key={key} role="tab" aria-selected={status === key} className={status === key ? 'is-on' : ''} onClick={() => setStatus(key)}>{t(label)}</button>)}</div>
          <input className="input" type="search" dir="auto" value={query} onChange={e => setQuery(e.target.value)} placeholder={t('Reference, name or email')} aria-label={t('Search orders')} />
        </div>
        {!orders ? <div className="loading"><span className="spinner" /></div> : orders.length ? (
          <ul className="payment-list">
            {orders.map(orderRow)}
          </ul>
        ) : <EmptyState glyph={<KingGlyph />} title={t('No orders here')}>{t('Nothing matches.')}</EmptyState>}
      </section>

      <PlayPurchases money={money} notify={notify} />
    </div>
  );
}

const CARD_STATES = { revoked: 'Refunded', review: 'Needs a look' };
/** Why a card payment gave nothing and waits for an admin. */
const CARD_NOTES = {
  code: 'Nothing was given: this person already used the promo code on another payment. Refund this one in Polar, or give them the course from People.',
  owned: 'Nothing was given: this person already has the course. Refund this payment in Polar.',
  amount: 'Nothing was given: the amount paid is not the price. Check the payment in Polar.',
  account: 'Nothing was given: the account was deleted. Refund this payment in Polar.',
};
/** Card payments on the website through Polar. Hidden while they are off and there are none. */
function CardPayments({ money, notify }) {
  const [data, setData] = useState(null);
  const load = () => api('/api/admin/card-payments').then(setData).catch(e => notify(e.message));
  useEffect(() => { load(); }, []);
  if (!data || (!data.enabled && !data.payments.length)) return null;
  return (
    <section className="panel">
      <header className="panel-head"><div><h3>{data.environment === 'sandbox' ? t('Cards (Polar sandbox)') : t('Cards (Polar)')}</h3><p className="muted small">{data.environment === 'sandbox' ? t('Test payments only: no real money moves. Access is given when Polar confirms the payment, and taken back when a refund is approved. Refund in the Polar dashboard.') : t('Access is given when Polar confirms the payment, and taken back when a refund is approved. Refund in the Polar dashboard.')}</p></div>
        <button className="btn btn-sm btn-quiet" onClick={load}><RefreshCw size={14} /> {t('Refresh')}</button></header>
      {data.payments.length ? (
        <ul className="payment-list">
          {data.payments.map(p => (
            <li key={p.id} className="payment-row">
              <div className="payment-main">
                <b dir="ltr">{p.paymentId}</b>
                <span>{p.userName || t('Deleted account')}{p.userEmail ? <> · <span dir="ltr">{p.userEmail}</span></> : null}</span>
                <small dir="auto">{p.lines.map(line => line.title).join(' · ')}</small>
                <small className="muted">{when(p.grantedAt || p.createdAt)}{p.revokedAt ? ` ${t('· refunded {revokedAt}', { revokedAt: when(p.revokedAt) })}` : ''}</small>
                {p.state === 'review' && <small>{t(CARD_NOTES[p.note] || CARD_NOTES.amount)}</small>}
              </div>
              <b className="payment-total">{money(p.amount, p.currency)}</b>
              {CARD_STATES[p.state] && <span className="badge badge-draft">{t(CARD_STATES[p.state])}</span>}
            </li>
          ))}
        </ul>
      ) : <EmptyState glyph={<KingGlyph />} title={t('No card payments yet')}>{t('They appear here as soon as someone pays by card.')}</EmptyState>}
    </section>
  );
}

/** Purchases made in the Android app through Google Play. Granted at once; a refund takes access back. */
function PlayPurchases({ money, notify }) {
  const [data, setData] = useState(null);
  const load = () => api('/api/admin/play-purchases').then(setData).catch(e => notify(e.message));
  useEffect(() => { load(); }, []);
  if (!data) return null;
  if (!data.enabled && !data.purchases.length) return (
    <section className="panel">
      <header className="panel-head"><div><h3>{t('Google Play')}</h3><p className="muted small">{t('Purchases in the Android app are off until the Google Play service account is set on the server (GOOGLE_PLAY_SERVICE_ACCOUNT). The steps are in docs/android-app.md.')}</p></div><span className="badge badge-draft">{t('Off')}</span></header>
    </section>
  );
  return (
    <section className="panel">
      <header className="panel-head"><div><h3>{t('Google Play')}</h3><p className="muted small">{t('Bought in the Android app. Google takes the payment and access is given right away; a purchase Google refunds is taken back within the hour.')}</p></div>
        <button className="btn btn-sm btn-quiet" onClick={load}><RefreshCw size={14} /> {t('Refresh')}</button></header>
      {data.purchases.length ? (
        <ul className="payment-list">
          {data.purchases.map(p => (
            <li key={p.id} className="payment-row">
              <div className="payment-main">
                <b dir="ltr">{p.googleOrderId || p.productId}</b>
                <span>{p.userName || t('Deleted account')}{p.userEmail ? <> · <span dir="ltr">{p.userEmail}</span></> : null}</span>
                <small dir="auto">{p.kind === 'course' ? p.bookTitle || p.productId : t('Pass {productId}', { productId: p.productId })}</small>
                <small className="muted">{when(p.createdAt)}{p.state === 'revoked' ? ` ${t('· refunded {revokedAt}', { revokedAt: p.revokedAt ? when(p.revokedAt) : '' })}` : p.settled ? '' : ` ${t('· not yet confirmed with Google, retried hourly')}`}</small>
              </div>
              <b className="payment-total">{p.amount ? money(p.amount, p.currency) : '—'}</b>
              {p.state === 'revoked' && <span className="badge badge-draft">{t('Refunded')}</span>}
            </li>
          ))}
        </ul>
      ) : <EmptyState glyph={<KingGlyph />} title={t('No Google Play purchases yet')}>{t('They appear here as soon as someone buys in the Android app.')}</EmptyState>}
    </section>
  );
}
