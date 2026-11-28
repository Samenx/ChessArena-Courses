import React, { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw, Trash2 } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { describePromo, promoProblem } from '../commerce/promo.js';
import { EmptyState } from '../ui/common.jsx';
import { currentCurrency } from '../commerce/money.js';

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
  const top = Math.max(1, ...FUNNEL.map(([key]) => people(key)));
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
        <header className="panel-head"><div><h3>Learner funnel</h3><p className="muted small">Distinct people (signed-in accounts or browsers) who reached each step in the last {days} days. The percentage compares with the step above, so a low number shows where people stop.</p></div></header>
        <ol className="funnel">
          {FUNNEL.map(([key, label], i) => {
            const n = people(key);
            const prev = i ? people(FUNNEL[i - 1][0]) : 0;
            const rate = i && prev ? Math.round(n / prev * 100) : null;
            return (
              <li key={key} title={`${label}: ${n} people${rate !== null ? ` (${rate}% of the step above)` : ''}`}>
                <span className="funnel-label">{label}</span>
                <span className="funnel-track"><span className="funnel-bar" style={{ width: `${Math.max(n ? 1.5 : 0, n / top * 100)}%` }} /></span>
                <span className="funnel-value"><b>{n}</b>{rate !== null && <small className={rate < 30 ? 'is-low' : ''}>{rate}%</small>}</span>
              </li>
            );
          })}
        </ol>
      </section>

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

// ---------------------------------------------------------------- promo codes

const EMPTY_PROMO = { code: '', type: 'percent', value: '', expiresAt: '', maxUses: '', active: true, bookId: '' };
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
        <header className="panel-head"><div><h3>{editing ? `Edit ${form.code}` : 'New promo code'}</h3><p className="muted small">Learners type the code in their cart. Each account can use a code once. A 100% code gives the courses for free.</p></div></header>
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
        <label className="field"><span className="field-label">Works on <i>choose a course to limit the code to it</i></span>
          <select className="select" value={form.bookId || ''} onChange={e => setForm({ ...form, bookId: e.target.value })}>
            <option value="">All courses — the whole cart</option>
            {form.bookId && !courses.some(book => book.id === form.bookId) && <option value={form.bookId}>{list?.find(p => p.bookId === form.bookId)?.bookTitle || 'Selected course'}</option>}
            {courses.map(book => <option key={book.id} value={book.id}>Only “{book.title}”{book.status !== 'published' ? ' (draft)' : ''}</option>)}
          </select>
          {form.bookId && <span className="field-hint">The discount applies only to this course (in either language). In a cart without it, the code is declined.</span>}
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
                  <td>{describePromo({ ...promo, bookTitle: null })}</td>
                  <td>{promo.bookId ? <span dir="auto">{promo.bookTitle}</span> : <span className="muted">All courses</span>}</td>
                  <td>{promo.expiresAt ? new Date(promo.expiresAt).toLocaleDateString() : 'Never'}</td>
                  <td className="num">{promo.usedCount}{promo.maxUses ? ` / ${promo.maxUses}` : ''}</td>
                  <td>{problem ? <span className="badge badge-draft">{problem.replace('That promo code ', '').replace(/\.$/, '')}</span> : <span className="badge badge-published"><Check size={11} /> Usable</span>}</td>
                  <td className="row-actions">
                    <button className="btn btn-sm btn-quiet" onClick={() => toggle(promo)}>{promo.active ? 'Deactivate' : 'Activate'}</button>
                    <button className="btn btn-sm btn-quiet" onClick={() => { setEditing(promo.id); setForm({ code: promo.code, type: promo.type, value: promo.value, expiresAt: dateInput(promo.expiresAt), maxUses: promo.maxUses ?? '', active: promo.active, bookId: promo.bookId || '' }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button>
                    <button className="icon-btn icon-btn-sm danger-text" onClick={() => remove(promo)} aria-label={`Delete ${promo.code}`}><Trash2 size={14} /></button>
                  </td>
                </tr>
              );
            })}</tbody>
          </table></div>
        ) : <EmptyState glyph="%" title="No promo codes yet">Create one above.</EmptyState>}
      </section>
    </div>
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
