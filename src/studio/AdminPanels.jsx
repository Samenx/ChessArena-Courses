import React, { useEffect, useState } from 'react';
import { Check, Copy, EyeOff, RefreshCw, Trash2 } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { describePromo, promoProblem } from '../commerce/promo.js';
import { EmptyState } from '../ui/common.jsx';
import { currentCurrency, formatMoney } from '../commerce/money.js';
import { KingGlyph } from '../ui/pieces.jsx';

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
  if (error) return <p className="callout callout-bad">{error}</p>;
  if (!data) return <div className="loading"><span className="spinner" /></div>;
  const people = key => data.funnel[key]?.people || 0;
  const titleOf = id => data.courses.find(c => c.id === id)?.title || id;
  return (
    <div className="analytics">
      <div className="filters">
        <div className="segmented" role="radiogroup" aria-label="Time range">
          {[7, 30, 90, 365].map(d => <button key={d} className={days === d ? 'is-on' : ''} onClick={() => setDays(d)}>{d === 365 ? '12 months' : `${d} days`}</button>)}
        </div>
        <button className="btn btn-sm btn-quiet" onClick={load}><RefreshCw size={14} /> Refresh</button>
      </div>

      <section className="panel">
        <header className="panel-head"><div><h3>Learner funnel</h3><p className="muted small">Distinct people (signed-in accounts or browsers) who reached each step in the last {days} days. The percentage is the share of all visitors.</p></div></header>
        <Funnel steps={FUNNEL.map(([key, label]) => [label, people(key)])} of="visitors" />
      </section>

      {data.bots && (
        <section className="panel">
          <header className="panel-head"><div><h3>Bot funnel</h3><p className="muted small">People who reached each step with the chess bots in the last {days} days. The percentage is the share of people who started a bot.</p></div></header>
          <Funnel steps={BOT_FUNNEL.map(([key, label]) => [label, data.bots[key] || 0])} />
        </section>
      )}

      {data.app && (
        <section className="panel">
          <header className="panel-head"><div><h3>Phone app</h3><p className="muted small">The Android app, notifications and ratings. Devices and daily reminders are totals now; the rest are for the last {days} days.</p></div></header>
          <dl className="stat-row">
            {[['Opened the app', data.app.opened], ['Allowed notifications', data.app.notifications], ['Daily reminder on', data.app.daily], ['Asked to rate', data.app.ratePrompts], ['Opened the Play rating page', data.app.rateClicks], ['Reviews reported', data.app.reviewReports]].map(([label, n]) => (
              <div key={label}><dt>{label}</dt><dd>{n}</dd></div>
            ))}
          </dl>
        </section>
      )}

      {data.guess && (
        <section className="panel">
          <header className="panel-head"><div><h3>Elodle</h3><p className="muted small">Guesses in the last {days} days. Extra games are the ones Pro players take after the daily game. Games waiting is a total now.</p></div></header>
          <dl className="stat-row">
            {[['Daily guesses', data.guess.daily], ['Extra games', data.guess.extra], ['Players', data.guess.players], ['Pro players', data.guess.proPlayers], ['Average score (of 200)', data.guess.averageScore], ['Results shared', data.guess.shares], ['Games waiting', data.guess.pool]].map(([label, n]) => (
              <div key={label}><dt>{label}</dt><dd>{n}</dd></div>
            ))}
          </dl>
        </section>
      )}

      <section className="panel">
        <header className="panel-head"><div><h3>Courses</h3><p className="muted small">Which courses learners use. Learners, started and completed are all-time; views and wrong answers are for the selected period.</p></div></header>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Course</th><th className="num">Views</th><th className="num">Sample tries</th><th className="num">Learners</th><th className="num">Started</th><th className="num">Completed</th><th className="num">Avg. progress</th><th className="num">Badges</th><th className="num">Wrong answers</th></tr></thead>
            <tbody>
              {data.courses.map(c => (
                <tr key={c.id}>
                  <td>{c.title} {c.status !== 'published' && <span className="badge">{c.status}</span>}</td>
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
          <header className="panel-head"><div><h3>Where learners stop</h3><p className="muted small">The last lesson opened by learners who have not finished the course and have not been back for 7 days.</p></div></header>
          {data.stops.length ? (
            <table className="table"><thead><tr><th>Course</th><th>Lesson</th><th className="num">Learners</th></tr></thead>
              <tbody>{data.stops.slice(0, 15).map((row, i) => <tr key={i}><td>{titleOf(row.bookId)}</td><td>{row.lesson}</td><td className="num">{row.learners}</td></tr>)}</tbody></table>
          ) : <p className="muted small">No stalled learners yet.</p>}
        </section>
        <section className="panel">
          <header className="panel-head"><div><h3>Where learners struggle</h3><p className="muted small">Exercises and quizzes with the most wrong answers, skips and hints in the period.</p></div></header>
          {data.struggles.length ? (
            <table className="table"><thead><tr><th>Course · lesson</th><th>Signal</th><th className="num">Times</th><th className="num">People</th></tr></thead>
              <tbody>{data.struggles.slice(0, 15).map((row, i) => <tr key={i}><td>{titleOf(row.bookId)} · {row.lesson}</td><td>{STRUGGLE_LABEL[row.name] || row.name}</td><td className="num">{row.times}</td><td className="num">{row.people}</td></tr>)}</tbody></table>
          ) : <p className="muted small">No exercise data yet.</p>}
        </section>
      </div>

      <section className="panel">
        <header className="panel-head"><div><h3>Day by day</h3></div></header>
        {data.daily.length ? (
          <div className="table-wrap"><table className="table"><thead><tr><th>Day</th><th className="num">Visitors</th><th className="num">Sign-ups</th><th className="num">Enrolments</th><th className="num">Lessons completed</th></tr></thead>
            <tbody>{data.daily.slice().reverse().map(row => <tr key={row.day}><td>{row.day}</td><td className="num">{row.visitors}</td><td className="num">{row.signups}</td><td className="num">{row.enrollments}</td><td className="num">{row.lessons}</td></tr>)}</tbody></table></div>
        ) : <p className="muted small">No activity recorded yet. Data starts collecting from now on.</p>}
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
          <li key={label} title={`${label}: ${n} people${rate !== null ? ` (${rate}% of ${of})` : ''}`}>
            <span className="funnel-label">{label}</span>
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
  ? (promo.subTier ? `${promo.subTier === 'premium' ? 'Premium' : 'Pro'} subscriptions` : 'Bot subscriptions')
  : promo.appliesTo === 'all' ? 'Courses and subscriptions' : null);
const dateInput = iso => (iso ? new Date(iso).toISOString().slice(0, 10) : '');

export function PromoPanel({ notify, books = [] }) {
  // One entry per course: language editions share a code, so list only the main (first) edition.
  const courses = books.filter(book => !book.editionGroup || books.find(item => item.editionGroup === book.editionGroup)?.id === book.id);
  const [list, setList] = useState(null);
  const [form, setForm] = useState(EMPTY_PROMO);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/admin/promos').then(setList).catch(e => notify(e.message)); }, []);
  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    // The expiry date is inclusive: the code works until the end of that day.
    const body = { ...form, expiresAt: form.expiresAt ? `${form.expiresAt}T23:59:59` : '' };
    try {
      const saved = editing
        ? await api(`/api/admin/promos/${enc(editing)}`, { method: 'PATCH', body })
        : await api('/api/admin/promos', { method: 'POST', body });
      setList(old => (editing ? old.map(p => (p.id === saved.id ? saved : p)) : [saved, ...old]));
      setForm(EMPTY_PROMO); setEditing(null);
      notify(editing ? 'Promo code updated.' : `Promo code ${saved.code} created.`);
    } catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  const toggle = async promo => {
    try {
      const saved = await api(`/api/admin/promos/${enc(promo.id)}`, { method: 'PATCH', body: { ...promo, active: !promo.active } });
      setList(old => old.map(p => (p.id === saved.id ? saved : p)));
    } catch (e) { notify(e.message); }
  };
  const remove = async promo => {
    if (!window.confirm(`Delete the promo code ${promo.code}?`)) return;
    try { await api(`/api/admin/promos/${enc(promo.id)}`, { method: 'DELETE' }); setList(old => old.filter(p => p.id !== promo.id)); } catch (e) { notify(e.message); }
  };
  return (
    <div className="stack">
      <form className="panel stack" onSubmit={submit}>
        <header className="panel-head"><div><h3>{editing ? `Edit ${form.code}` : 'New promo code'}</h3><p className="muted small">Learners type the code in their cart, or when subscribing to the chess bots. Each account can use a code once. A 100% code makes it free.</p></div></header>
        <div className="field-row">
          <label className="field"><span className="field-label">Code</span><input className="input" required value={form.code} onChange={e => setForm({ ...form, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') })} maxLength={40} placeholder="SPRING25" dir="ltr" /></label>
          <label className="field"><span className="field-label">Discount</span>
            <span className="inline-form">
              <input className="input" required type="number" min="0.01" step="0.01" max={form.type === 'percent' ? 100 : undefined} value={form.value} onChange={e => setForm({ ...form, value: e.target.value })} />
              <select className="select" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}><option value="percent">% off</option><option value="amount">{currentCurrency().symbol} off</option></select>
            </span>
          </label>
        </div>
        <div className="field-row">
          <label className="field"><span className="field-label">Expires <i>last day it works · empty = never</i></span><input className="input" type="date" value={form.expiresAt} onChange={e => setForm({ ...form, expiresAt: e.target.value })} /></label>
          <label className="field"><span className="field-label">How many people can use it <i>empty = unlimited</i></span><input className="input" type="number" min="1" step="1" value={form.maxUses} onChange={e => setForm({ ...form, maxUses: e.target.value })} /></label>
        </div>
        <label className="field"><span className="field-label">Works on</span>
          <select className="select" value={scopeValue(form)} onChange={e => setForm({ ...form, ...fromScope(e.target.value) })}>
            <optgroup label="Courses">
              <option value="courses:">All courses — the whole cart</option>
              <option value="one:">Any one course — the learner picks</option>
              {form.bookId && !courses.some(book => book.id === form.bookId) && <option value={`courses:${form.bookId}`}>{list?.find(p => p.bookId === form.bookId)?.bookTitle || 'Selected course'}</option>}
              {courses.map(book => <option key={book.id} value={`courses:${book.id}`}>Only “{book.title}”{book.status !== 'published' ? ' (draft)' : ''}</option>)}
            </optgroup>
            <optgroup label="Chess bot subscriptions">
              <option value="subscriptions:">Any plan, Pro or Premium</option>
              <option value="subscriptions:pro">Pro plans only</option>
              <option value="subscriptions:premium">Premium plans only</option>
            </optgroup>
            <optgroup label="Both">
              <option value="all:">All courses and every subscription plan</option>
            </optgroup>
          </select>
          {(form.bookId || form.oneBook || form.appliesTo !== 'courses') && <span className="field-hint">{form.bookId ? SCOPE_HINTS.course : form.oneBook ? SCOPE_HINTS.one : SCOPE_HINTS[form.appliesTo]}</span>}
        </label>
        <label className="check"><input type="checkbox" checked={form.active} onChange={e => setForm({ ...form, active: e.target.checked })} /> Active</label>
        <div className="inline-form">
          <button className="btn btn-primary" disabled={busy}>{editing ? 'Save changes' : 'Create promo code'}</button>
          {editing && <button type="button" className="btn btn-quiet" onClick={() => { setEditing(null); setForm(EMPTY_PROMO); }}>Cancel</button>}
        </div>
      </form>
      <section className="panel">
        <header className="panel-head"><div><h3>Promo codes</h3></div><span className="muted small">{list?.length || 0} codes</span></header>
        {!list ? <span className="spinner" /> : list.length ? (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Code</th><th>Discount</th><th>Works on</th><th>Expires</th><th className="num">Used</th><th>Status</th><th /></tr></thead>
            <tbody>{list.map(promo => {
              const problem = promoProblem(promo);
              return (
                <tr key={promo.id}>
                  <td><code>{promo.code}</code></td>
                  <td>{describePromo({ ...promo, bookTitle: null, appliesTo: null })}</td>
                  <td>{scopeLabel(promo) || (promo.bookId ? <span dir="auto">{promo.bookTitle}</span> : promo.oneBook ? 'Any one course' : <span className="muted">All courses</span>)}</td>
                  <td>{promo.expiresAt ? new Date(promo.expiresAt).toLocaleDateString() : 'Never'}</td>
                  <td className="num">{promo.usedCount}{promo.maxUses ? ` / ${promo.maxUses}` : ''}</td>
                  <td>{problem ? <span className="badge badge-draft">{problem.replace('That promo code ', '').replace(/\.$/, '')}</span> : <span className="badge badge-published"><Check size={11} /> Usable</span>}</td>
                  <td className="row-actions">
                    <button className="btn btn-sm btn-quiet" onClick={() => toggle(promo)}>{promo.active ? 'Deactivate' : 'Activate'}</button>
                    <button className="btn btn-sm btn-quiet" onClick={() => { setEditing(promo.id); setForm({ code: promo.code, type: promo.type, value: promo.value, expiresAt: dateInput(promo.expiresAt), maxUses: promo.maxUses ?? '', active: promo.active, appliesTo: promo.appliesTo || 'courses', bookId: promo.bookId || '', subTier: promo.subTier || '', oneBook: promo.oneBook === true }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button>
                    <button className="icon-btn icon-btn-sm danger-text" onClick={() => remove(promo)} aria-label={`Delete ${promo.code}`}><Trash2 size={14} /></button>
                  </td>
                </tr>
              );
            })}</tbody>
          </table></div>
        ) : <EmptyState glyph="%" title="No promo codes yet">Create one above.</EmptyState>}
      </section>
      <RewardPanel notify={notify} courses={courses} />
    </div>
  );
}

// ---------------------------------------------------------------- course-finish vouchers

const EMPTY_REWARD = { bookId: '', type: 'percent', value: '', use: 'all', targetBookId: '', validDays: '', active: true };
const rewardUse = r => (r.targetBookId ? 'Only “' + (r.targetTitle || 'a course') + '”' : r.oneBook ? 'Any one course' : 'All courses in the cart');
const rewardOff = r => (r.type === 'amount' ? `${formatMoney(r.value)} off` : `${Number(r.value)}% off`);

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
    if (form.use === 'course' && !form.targetBookId) { notify('Choose the course the voucher is for.'); return; }
    setBusy(true);
    try {
      const saved = editing
        ? await api(`/api/admin/rewards/${enc(editing)}`, { method: 'PATCH', body: toBody(form) })
        : await api('/api/admin/rewards', { method: 'POST', body: toBody(form) });
      setList(old => (editing ? old.map(r => (r.id === saved.id ? saved : r)) : [saved, ...old]));
      setForm(EMPTY_REWARD); setEditing(null);
      notify(editing ? 'Voucher updated.' : `Finishing “${saved.bookTitle}” now gives a voucher.`);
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
    if (!window.confirm(`Stop giving a voucher for finishing “${r.bookTitle}”? Vouchers learners already earned keep working.`)) return;
    try { await api(`/api/admin/rewards/${enc(r.id)}`, { method: 'DELETE' }); setList(old => old.filter(item => item.id !== r.id)); } catch (e) { notify(e.message); }
  };
  const taken = new Set((list || []).filter(r => r.id !== editing).map(r => r.bookId));
  return (
    <>
      <form className="panel stack" onSubmit={submit}>
        <header className="panel-head"><div>
          <h3>{editing ? 'Edit finishing voucher' : 'Voucher for finishing a course'}</h3>
          <p className="muted small">When a learner finishes every lesson of the course, in either language, they get their own code. It works once, only on their account. The course page shows the offer under the price.</p>
        </div></header>
        <label className="field"><span className="field-label">Course they finish</span>
          <select className="select" required value={form.bookId} onChange={e => setForm({ ...form, bookId: e.target.value })}>
            <option value="">Choose a course…</option>
            {courses.map(book => <option key={book.id} value={book.id} disabled={taken.has(book.id)}>{book.title}{book.status !== 'published' ? ' (draft)' : ''}{taken.has(book.id) ? ' — already has one' : ''}</option>)}
          </select>
        </label>
        <div className="field-row">
          <label className="field"><span className="field-label">Discount</span>
            <span className="inline-form">
              <input className="input" required type="number" min="0.01" step="0.01" max={form.type === 'percent' ? 100 : undefined} value={form.value} onChange={e => setForm({ ...form, value: e.target.value })} />
              <select className="select" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}><option value="percent">% off</option><option value="amount">{currentCurrency().symbol} off</option></select>
            </span>
          </label>
          <label className="field"><span className="field-label">Days it stays valid <i>from when they earn it · empty = always</i></span><input className="input" type="number" min="1" max="3650" step="1" value={form.validDays} onChange={e => setForm({ ...form, validDays: e.target.value })} /></label>
        </div>
        <div className="field-row">
          <label className="field"><span className="field-label">The voucher works on</span>
            <select className="select" value={form.use} onChange={e => setForm({ ...form, use: e.target.value })}>
              <option value="all">All courses — the whole cart</option>
              <option value="one">Any one course — the learner picks</option>
              <option value="course">One course I choose</option>
            </select>
          </label>
          {form.use === 'course' && (
            <label className="field"><span className="field-label">Which course</span>
              <select className="select" required value={form.targetBookId} onChange={e => setForm({ ...form, targetBookId: e.target.value })}>
                <option value="">Choose a course…</option>
                {courses.map(book => <option key={book.id} value={book.id}>{book.title}</option>)}
              </select>
            </label>
          )}
        </div>
        {form.use === 'one' && <span className="field-hint">{SCOPE_HINTS.one}</span>}
        <label className="check"><input type="checkbox" checked={form.active} onChange={e => setForm({ ...form, active: e.target.checked })} /> Active</label>
        {editing && <p className="muted small">Changes apply to vouchers earned from now on. Codes already given keep their discount.</p>}
        <div className="inline-form">
          <button className="btn btn-primary" disabled={busy}>{editing ? 'Save changes' : 'Add voucher'}</button>
          {editing && <button type="button" className="btn btn-quiet" onClick={() => { setEditing(null); setForm(EMPTY_REWARD); }}>Cancel</button>}
        </div>
      </form>
      <section className="panel">
        <header className="panel-head"><div><h3>Finishing vouchers</h3></div><span className="muted small">{list?.length || 0} courses</span></header>
        {list?.length ? (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Course they finish</th><th>Voucher</th><th>Works on</th><th>Valid</th><th className="num">Earned</th><th className="num">Used</th><th /></tr></thead>
            <tbody>{list.map(r => (
              <tr key={r.id}>
                <td dir="auto">{r.bookTitle}{!r.active && <> <span className="badge badge-draft">Off</span></>}</td>
                <td>{rewardOff(r)}</td>
                <td dir="auto">{rewardUse(r)}</td>
                <td>{r.validDays ? `${r.validDays} days` : 'Always'}</td>
                <td className="num">{r.earned}</td>
                <td className="num">{r.used}</td>
                <td className="row-actions">
                  <button className="btn btn-sm btn-quiet" onClick={() => toggle(r)}>{r.active ? 'Turn off' : 'Turn on'}</button>
                  <button className="btn btn-sm btn-quiet" onClick={() => edit(r)}>Edit</button>
                  <button className="icon-btn icon-btn-sm danger-text" onClick={() => remove(r)} aria-label={`Delete the voucher for ${r.bookTitle}`}><Trash2 size={14} /></button>
                </td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <EmptyState glyph="★" title="No finishing vouchers yet">Pick a course above to reward learners who finish it.</EmptyState>}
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
  const copy = async text => { try { await navigator.clipboard.writeText(text); notify('Link copied.'); } catch { notify('Select the link and copy it.'); } };
  if (!list) return <div className="loading"><span className="spinner" /></div>;
  const open = list.filter(item => item.status === 'open').length;
  return (
    <section className="panel">
      <header className="panel-head"><div><h3>Help requests</h3><p className="muted small">Questions, problem reports and password recovery requests from learners. Answer by email, then mark them resolved.</p></div><span className="muted small">{open} open</span></header>
      {list.length ? (
        <ul className="inbox">
          {list.map(item => (
            <li key={item.id} className={`inbox-item ${item.status === 'resolved' ? 'is-resolved' : ''}`}>
              <div className="inbox-head">
                <span className={`badge ${item.kind === 'problem' ? 'badge-draft' : ''}`}>{KIND[item.kind]}</span>
                <b dir="auto">{item.subject || KIND[item.kind]}</b>
                <span className="muted small">{item.userName ? `${item.userName} · ` : ''}<span dir="ltr">{item.email}</span> · {new Date(item.createdAt).toLocaleString()}</span>
              </div>
              {item.message && <p className="inbox-message" dir="auto">{item.message}</p>}
              {item.context && <p className="muted small">Where: {item.context}</p>}
              {item.kind === 'recovery' && item.userId && item.status === 'open' && (
                links[item.id]
                  ? <div className="reset-link"><input className="input" readOnly value={links[item.id]} onFocus={e => e.target.select()} dir="ltr" /><button className="btn btn-sm" onClick={() => copy(links[item.id])}><Copy size={14} /> Copy</button><small className="muted">Send this one-time link to the learner. It works for 48 hours.</small></div>
                  : <button className="btn btn-sm btn-primary" onClick={() => resetLink(item)}>Create a password reset link</button>
              )}
              <div className="inline-form">
                {item.status === 'open'
                  ? <button className="btn btn-sm" onClick={() => setStatus(item, 'resolved')}><Check size={14} /> Mark resolved</button>
                  : <button className="btn btn-sm btn-quiet" onClick={() => setStatus(item, 'open')}>Reopen</button>}
              </div>
            </li>
          ))}
        </ul>
      ) : <EmptyState glyph="✉" title="No messages">Requests sent from the Help page and “Report a problem” appear here.</EmptyState>}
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
    try { await api(`/api/admin/reviews/${enc(item.id)}/${action}`, { method: 'POST' }); setList(old => old.filter(x => x.id !== item.id)); notify(action === 'hide' ? 'Review hidden.' : 'Review kept on the course page.'); }
    catch (e) { notify(e.message); }
  };
  if (!list) return <div className="loading"><span className="spinner" /></div>;
  return (
    <section className="panel">
      <header className="panel-head"><div><h3>Reported reviews</h3><p className="muted small">Course reviews that learners reported. A review reported by 3 people is hidden until you decide. Keep it to show it again, or hide it for good.</p></div><span className="muted small">{list.length} to check</span></header>
      {list.length ? (
        <ul className="inbox">
          {list.map(item => (
            <li key={item.id} className="inbox-item">
              <div className="inbox-head">
                <span className={`badge ${item.hidden ? 'badge-draft' : ''}`}>{item.hidden ? 'Hidden now' : 'Visible'}</span>
                <b dir="auto">{item.bookTitle}</b>
                <span className="muted small">{item.author} · {item.rating}★ · {item.reports} {item.reports === 1 ? 'report' : 'reports'}: {(item.reasons || []).map(r => REASON_LABEL[r] || r).join(', ')}</span>
              </div>
              <p className="inbox-message" dir="auto">{item.body || <span className="muted">(rating only, no text)</span>}</p>
              <div className="inline-form">
                <button className="btn btn-sm" onClick={() => decide(item, 'keep')}><Check size={14} /> Keep</button>
                <button className="btn btn-sm btn-quiet" onClick={() => decide(item, 'hide')}><EyeOff size={14} /> Hide</button>
              </div>
            </li>
          ))}
        </ul>
      ) : <EmptyState glyph="★" title="Nothing to check">Reviews that learners report appear here.</EmptyState>}
    </section>
  );
}

// ---------------------------------------------------------------- payments

const ORDER_TABS = [['paid', 'Paid'], ['refunded', 'Refunded'], ['cancelled', 'Cancelled']];
const when = value => (value ? new Date(value).toLocaleString() : '');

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
    try { const s = await api('/api/admin/payments/settings', { method: 'PUT', body: { whatsapp: number } }); setSettings(s); setNumber(s.whatsapp ? `+${s.whatsapp}` : ''); notify(s.whatsapp ? 'WhatsApp checkout is on.' : 'WhatsApp checkout is off.'); } catch (e) { notify(e.message); }
  };
  const review = async (order, action) => {
    if (action === 'reject' && !window.confirm(`Reject order ${order.reference}? The buyer gets nothing and has to check out again.`)) return;
    setBusy(order.id);
    try { await api(`/api/admin/payments/${enc(order.id)}/${action}`, { method: 'POST' }); notify(action === 'approve' ? `${order.reference} approved. The courses are in the buyer's library.` : `${order.reference} rejected.`); load(); }
    catch (e) { notify(e.message); load(); } finally { setBusy(''); }
  };
  const reviewSub = async (sub, action) => {
    setBusy(sub.id);
    try { await api(`/api/admin/bot-subscriptions/${enc(sub.id)}`, { method: 'PATCH', body: { action } }); notify(action === 'confirm' ? 'Subscription activated.' : 'Request rejected.'); load(); }
    catch (e) { notify(e.message); } finally { setBusy(''); }
  };
  const money = (amount, code) => formatMoney(amount, code === currentCurrency().code ? currentCurrency() : { code, symbol: code, position: 'after' });
  const orderRow = o => (
    <li key={o.id} className="payment-row">
      <div className="payment-main">
        <b dir="ltr">{o.reference}</b>
        <span>{o.userName || '—'} · <span dir="ltr">{o.userEmail}</span></span>
        <small dir="auto">{o.items.map(i => i.title).join(' · ')}</small>
        <small className="muted">{when(o.createdAt)}{o.promoCode ? ` · code ${o.promoCode} −${money(o.discount, o.currency)}` : ''}{o.status === 'pending_payment' && o.expiresAt ? ` · expires ${new Date(o.expiresAt).toLocaleDateString()}` : ''}{o.reviewedAt ? ` · reviewed ${when(o.reviewedAt)}` : ''}</small>
      </div>
      <b className="payment-total">{money(o.total, o.currency)}</b>
      {o.status === 'pending_payment' && <div className="row-actions"><button className="btn btn-sm btn-primary" disabled={busy === o.id} onClick={() => review(o, 'approve')}><Check size={14} /> Approve</button><button className="btn btn-sm btn-quiet" disabled={busy === o.id} onClick={() => review(o, 'reject')}>Reject</button></div>}
    </li>
  );
  return (
    <div className="studio-panel payments-admin">
      <CardPayments money={money} notify={notify} />

      <section className="panel">
        <header className="panel-head"><div><h3>CliQ on WhatsApp</h3><p className="muted small">Buyers can choose CliQ: WhatsApp opens on this number with their order number, items and total. Reply with your CliQ alias, check the transfer in your bank app, then approve the order here. Leave empty to turn CliQ off.</p></div>
          <span className={`badge ${settings?.whatsapp ? '' : 'badge-draft'}`}>{settings?.whatsapp ? 'On' : 'Off'}</span></header>
        <form className="inline-form" onSubmit={saveNumber}>
          <label className="field grow"><span className="field-label">WhatsApp number</span><input className="input" dir="ltr" inputMode="tel" value={number} onChange={e => setNumber(e.target.value)} placeholder="+962 79 123 4567" maxLength={24} /></label>
          <button className="btn btn-primary" disabled={!settings || number.replace(/\D/g, '') === (settings.whatsapp || '')}>Save</button>
        </form>
      </section>

      {waiting.length > 0 && (
        <section className="panel">
          <header className="panel-head"><div><h3>CliQ orders waiting</h3><p className="muted small">Approve only when the transfer is in your bank app. Unpaid orders expire after 7 days.</p></div><span className="muted small">{waiting.length}</span></header>
          <ul className="payment-list">{waiting.map(orderRow)}</ul>
        </section>
      )}

      {subs.length > 0 && (
        <section className="panel">
          <header className="panel-head"><div><h3>CliQ subscriptions waiting</h3><p className="muted small">Confirm when the transfer for the reference has arrived. A renewal starts when the current period ends.</p></div><span className="muted small">{subs.length}</span></header>
          <ul className="payment-list">
            {subs.map(s => (
              <li key={s.id} className="payment-row">
                <div className="payment-main"><b dir="ltr">{s.reference || '—'}</b><span>{s.userName} · <span dir="ltr">{s.userEmail}</span></span><small className="muted">Bot subscription, {s.days} days · {when(s.createdAt)}{s.promoCode ? <> · code <code>{s.promoCode}</code>, {money(s.discount, s.currency)} off {money(s.listPrice, s.currency)}</> : ''}</small></div>
                <b className="payment-total">{money(s.amount, s.currency)}</b>
                <div className="row-actions"><button className="btn btn-sm btn-primary" disabled={busy === s.id} onClick={() => reviewSub(s, 'confirm')}><Check size={14} /> Approve</button><button className="btn btn-sm btn-quiet" disabled={busy === s.id} onClick={() => reviewSub(s, 'reject')}>Reject</button></div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel">
        <header className="panel-head"><div><h3>Course orders</h3><p className="muted small">Every course bought on the website and in the app. Search by reference, name or email.</p></div>
          <button className="btn btn-sm btn-quiet" onClick={load}><RefreshCw size={14} /> Refresh</button></header>
        <div className="payments-tools">
          <div className="segmented" role="tablist">{ORDER_TABS.map(([key, label]) => <button key={key} role="tab" aria-selected={status === key} className={status === key ? 'is-on' : ''} onClick={() => setStatus(key)}>{label}</button>)}</div>
          <input className="input" type="search" dir="auto" value={query} onChange={e => setQuery(e.target.value)} placeholder="Reference, name or email" aria-label="Search orders" />
        </div>
        {!orders ? <div className="loading"><span className="spinner" /></div> : orders.length ? (
          <ul className="payment-list">
            {orders.map(orderRow)}
          </ul>
        ) : <EmptyState glyph={<KingGlyph />} title="No orders here">Nothing matches.</EmptyState>}
      </section>

      <PlayPurchases money={money} notify={notify} />
    </div>
  );
}

const CARD_STATES = { revoked: 'Refunded', review: 'Needs a look' };
/** Card payments on the website through Polar. Hidden while they are off and there are none. */
function CardPayments({ money, notify }) {
  const [data, setData] = useState(null);
  const load = () => api('/api/admin/card-payments').then(setData).catch(e => notify(e.message));
  useEffect(() => { load(); }, []);
  if (!data || (!data.enabled && !data.payments.length)) return null;
  return (
    <section className="panel">
      <header className="panel-head"><div><h3>{data.environment === 'sandbox' ? 'Cards (Polar sandbox)' : 'Cards (Polar)'}</h3><p className="muted small">{data.environment === 'sandbox' ? 'Test payments only: no real money moves. ' : ''}Access is given when Polar confirms the payment, and taken back when a refund is approved. Refund in the Polar dashboard.</p></div>
        <button className="btn btn-sm btn-quiet" onClick={load}><RefreshCw size={14} /> Refresh</button></header>
      {data.payments.length ? (
        <ul className="payment-list">
          {data.payments.map(p => (
            <li key={p.id} className="payment-row">
              <div className="payment-main">
                <b dir="ltr">{p.paymentId}</b>
                <span>{p.userName || 'Deleted account'}{p.userEmail ? <> · <span dir="ltr">{p.userEmail}</span></> : null}</span>
                <small dir="auto">{p.lines.map(line => line.title).join(' · ')}</small>
                <small className="muted">{when(p.grantedAt || p.createdAt)}{p.revokedAt ? ` · refunded ${when(p.revokedAt)}` : ''}</small>
              </div>
              <b className="payment-total">{money(p.amount, p.currency)}</b>
              {CARD_STATES[p.state] && <span className="badge badge-draft">{CARD_STATES[p.state]}</span>}
            </li>
          ))}
        </ul>
      ) : <EmptyState glyph={<KingGlyph />} title="No card payments yet">They appear here as soon as someone pays by card.</EmptyState>}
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
      <header className="panel-head"><div><h3>Google Play</h3><p className="muted small">Purchases in the Android app are off until the Google Play service account is set on the server (GOOGLE_PLAY_SERVICE_ACCOUNT). The steps are in docs/android-app.md.</p></div><span className="badge badge-draft">Off</span></header>
    </section>
  );
  return (
    <section className="panel">
      <header className="panel-head"><div><h3>Google Play</h3><p className="muted small">Bought in the Android app. Google takes the payment and access is given right away; a purchase Google refunds is taken back within the hour.</p></div>
        <button className="btn btn-sm btn-quiet" onClick={load}><RefreshCw size={14} /> Refresh</button></header>
      {data.purchases.length ? (
        <ul className="payment-list">
          {data.purchases.map(p => (
            <li key={p.id} className="payment-row">
              <div className="payment-main">
                <b dir="ltr">{p.googleOrderId || p.productId}</b>
                <span>{p.userName || 'Deleted account'}{p.userEmail ? <> · <span dir="ltr">{p.userEmail}</span></> : null}</span>
                <small dir="auto">{p.kind === 'course' ? (p.bookTitle || p.productId) : `Pass ${p.productId}`}</small>
                <small className="muted">{when(p.createdAt)}{p.state === 'revoked' ? ` · refunded ${p.revokedAt ? when(p.revokedAt) : ''}` : p.settled ? '' : ' · not yet confirmed with Google, retried hourly'}</small>
              </div>
              <b className="payment-total">{p.amount ? money(p.amount, p.currency) : '—'}</b>
              {p.state === 'revoked' && <span className="badge badge-draft">Refunded</span>}
            </li>
          ))}
        </ul>
      ) : <EmptyState glyph={<KingGlyph />} title="No Google Play purchases yet">They appear here as soon as someone buys in the Android app.</EmptyState>}
    </section>
  );
}
