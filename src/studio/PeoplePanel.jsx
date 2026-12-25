import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Gift, RefreshCw, Search, UserRound } from 'lucide-react';
import { api, enc } from '../app/api.js';
import Avatar from '../ui/Avatar.jsx';
import { formatMoney } from '../commerce/money.js';
import { studioBooks } from '../courses/editions.js';
import { describe, money, TIER } from './activityText.js';

/*
 * Studio → People: who did what (the activity feed), and every account, which an admin can open
 * to see the person's courses, plans and activity, and give them a course or a plan.
 */

const GROUPS = [['', 'Everything'], ['account', 'Accounts'], ['learning', 'Learning'], ['shop', 'Buying'], ['play', 'Playing'], ['browsing', 'Browsing'], ['admin', 'Admin changes']];
const RANGES = [[1, 'Today'], [7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '12 months']];
const dayOf = at => new Date(at).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const timeOf = at => new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
const ago = at => {
  if (!at) return 'never';
  const s = (Date.now() - new Date(at).getTime()) / 1000;
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 45) return `${Math.round(s / 86400)} days ago`;
  return new Date(at).toLocaleDateString();
};

/** The feed: filters, then rows grouped by day, with "Show older" paging. */
function ActivityFeed({ userId = null, onOpenPerson, compact = false }) {
  const [days, setDays] = useState(compact ? 365 : 7);
  const [group, setGroup] = useState('');
  const [visits, setVisits] = useState(false);
  const [rows, setRows] = useState(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const query = before => `/api/admin/activity?days=${days}&group=${group}${visits ? '&visits=1' : ''}${userId ? `&user=${enc(userId)}` : ''}${before ? `&before=${enc(before)}` : ''}`;
  const load = () => { setError(''); setRows(null); api(query()).then(d => { setRows(d.rows); setMore(d.more); }).catch(e => setError(e.message)); };
  const older = () => api(query(rows[rows.length - 1].at)).then(d => { setRows(old => [...old, ...d.rows]); setMore(d.more); }).catch(e => setError(e.message));
  useEffect(load, [days, group, visits, userId]);
  const byDay = useMemo(() => {
    const out = [];
    for (const row of rows || []) {
      const day = dayOf(row.at);
      if (out[out.length - 1]?.day !== day) out.push({ day, rows: [] });
      // the same person doing the same thing several times in a row is one line with a count
      const list = out[out.length - 1].rows, last = list[list.length - 1], text = describe(row);
      if (last && last.text === text && (last.userId || last.visitor) === (row.userId || row.visitor)) { last.times += 1; last.first = row.at; }
      else list.push({ ...row, text, times: 1 });
    }
    return out;
  }, [rows]);
  return (
    <div className="activity">
      <div className="filters">
        <div className="segmented" role="radiogroup" aria-label="Time range">
          {RANGES.map(([d, label]) => <button key={d} role="radio" aria-checked={days === d} className={days === d ? 'is-on' : ''} onClick={() => setDays(d)}>{label}</button>)}
        </div>
        <select className="select select-sm" value={group} onChange={e => setGroup(e.target.value)} aria-label="Kind of action">
          {GROUPS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        {!userId && <label className="check-inline"><input type="checkbox" checked={visits} onChange={e => setVisits(e.target.checked)} /> Include site visits</label>}
        <button className="btn btn-sm btn-quiet" onClick={load}><RefreshCw size={14} /> Refresh</button>
      </div>
      {error && <p className="callout callout-bad">{error}</p>}
      {!rows && !error && <div className="loading"><span className="spinner" /></div>}
      {rows && !rows.length && <p className="muted">Nothing recorded in this period.</p>}
      {byDay.map(({ day, rows: list }) => (
        <section key={day} className="activity-day">
          <h4>{day}</h4>
          <ol>
            {list.map((row, i) => (
              <li key={`${row.at}-${i}`} className={`activity-row is-${row.group}`}>
                <time dateTime={row.at} title={row.times > 1 ? `${timeOf(row.first)} – ${timeOf(row.at)}` : undefined}>{timeOf(row.at)}</time>
                {!userId && (
                  row.userId
                    ? <button className="link activity-who" onClick={() => onOpenPerson?.(row.userId)} title={row.email || ''}>{row.name || row.email || 'Account'}</button>
                    : <span className="activity-who muted" title="Not signed in. The code is this browser's.">Visitor {row.visitor || ''}</span>
                )}
                <span className="activity-what" dir="auto">{row.text}{row.times > 1 && <span className="activity-times"> × {row.times}</span>}</span>
              </li>
            ))}
          </ol>
        </section>
      ))}
      {more && <button className="btn btn-sm" onClick={older}>Show older</button>}
    </div>
  );
}

function AccountList({ onOpen }) {
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => {
      api(`/api/admin/people?q=${enc(term)}&page=${page}`).then(setData).catch(e => setError(e.message));
    }, term ? 250 : 0);
    return () => clearTimeout(timer);
  }, [term, page]);
  return (
    <div className="people-list">
      <label className="search people-search"><Search size={15} /><input value={term} onChange={e => { setTerm(e.target.value); setPage(0); }} placeholder="Search by name or email" aria-label="Search accounts" /></label>
      {error && <p className="callout callout-bad">{error}</p>}
      {!data && !error && <div className="loading"><span className="spinner" /></div>}
      {data && (
        <>
          <p className="muted small">{data.total} account{data.total === 1 ? '' : 's'}{term ? ` match “${term}”` : ''}</p>
          <div className="table-wrap">
            <table className="table people-table">
              <thead><tr><th>Person</th><th>Plan</th><th className="num">Courses</th><th>Last active</th><th>Joined</th></tr></thead>
              <tbody>
                {data.users.map(u => (
                  <tr key={u.id} onClick={() => onOpen(u.id)} className="is-clickable">
                    <td><button className="person-cell" onClick={e => { e.stopPropagation(); onOpen(u.id); }}><Avatar avatar={u.avatar} seed={u.id} size={30} /><span><b>{u.name || 'No name'}</b><small className="muted">{u.email}</small></span>{u.role === 'admin' && <span className="badge">Admin</span>}{u.role === 'instructor' && <span className="badge badge-review">Instructor</span>}</button></td>
                    <td>{u.plan ? <span className={`badge plan-${u.plan}`}>{TIER[u.plan]}</span> : <span className="muted">Free</span>}</td>
                    <td className="num">{u.courses}</td>
                    <td>{ago(u.lastSeen)}</td>
                    <td>{new Date(u.createdAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.total > 50 && (
            <div className="inline-form">
              <button className="btn btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Newer</button>
              <span className="muted small">Page {page + 1} of {Math.ceil(data.total / 50)}</span>
              <button className="btn btn-sm" disabled={(page + 1) * 50 >= data.total} onClick={() => setPage(page + 1)}>Older</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/**
 * The account's role. An instructor writes their own books in the Studio and earns `share` percent of
 * what buyers pay for them.
 */
function RoleControl({ user, onChanged, notify }) {
  const [share, setShare] = useState(String(user.share ?? 70));
  const [busy, setBusy] = useState(false);
  useEffect(() => setShare(String(user.share ?? 70)), [user.id, user.share]);
  const save = async changes => {
    setBusy(true);
    try {
      const saved = await api(`/api/admin/users/${enc(user.id)}`, { method: 'PATCH', body: changes });
      onChanged(saved);
      notify?.(changes.role ? (changes.role === 'instructor' ? `${user.name || 'They'} can now write books in the Studio.` : 'Role updated.') : 'Share saved.');
    } catch (e) { notify?.(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="role-control">
      <label className="field"><span className="field-label">Role</span>
        <select className="select select-sm" value={user.role} disabled={busy} onChange={e => {
          const role = e.target.value;
          if (role === 'admin' && !window.confirm(`Make ${user.name || user.email} an admin? Admins can change everything on the site.`)) return;
          save({ role });
        }}>
          <option value="student">Student</option>
          <option value="instructor">Instructor</option>
          <option value="admin">Admin</option>
        </select>
      </label>
      {user.role === 'instructor' && (
        <form className="field" onSubmit={e => { e.preventDefault(); save({ share }); }}>
          <span className="field-label">Their share of each sale</span>
          <span className="inline-form">
            <span className="input-suffix"><input className="input input-sm" type="number" min="0" max="100" step="0.01" required value={share} onChange={e => setShare(e.target.value)} aria-label="Share in percent" /><span>%</span></span>
            <button className="btn btn-sm" disabled={busy || Number(share) === Number(user.share)}>Save</button>
          </span>
        </form>
      )}
      {user.role === 'instructor' && <p className="muted small">They see the Studio with only their own books, without importing. Their share counts from what buyers pay after discounts; a change applies to new sales only.</p>}
    </div>
  );
}

/** One person: profile, numbers, courses (give or take back), plans (give or end), and their activity. */
function Account({ id, books, onBack, notify }) {
  const [view, setView] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [give, setGive] = useState('');
  const [tier, setTier] = useState('pro');
  const [days, setDays] = useState(30);
  useEffect(() => { setView(null); api(`/api/admin/people/${enc(id)}`).then(setView).catch(e => setError(e.message)); }, [id]);
  const act = async (path, options, done) => {
    setBusy(true);
    try { setView(await api(path, options)); notify?.(done); return true; } catch (e) { notify?.(e.message); return false; } finally { setBusy(false); }
  };
  // one row per course: its language editions share a row
  const courses = useMemo(() => {
    const seen = new Map();
    for (const c of view?.courses || []) {
      const key = c.editionGroup || c.id, had = seen.get(key);
      if (!had) seen.set(key, { ...c, languages: [c.language] });
      else {
        had.languages.push(c.language);
        if (c.language === 'en') Object.assign(had, { title: c.title, id: c.id });
        if (c.how === 'bought') had.how = 'bought';
        had.done = Math.max(had.done, c.done);
      }
    }
    return [...seen.values()];
  }, [view]);
  const owned = new Set((view?.courses || []).flatMap(c => [c.id, c.editionGroup].filter(Boolean)));
  const canGive = studioBooks(books).filter(b => !owned.has(b.id) && !(b.editionGroup && owned.has(b.editionGroup)));

  if (error) return <><button className="btn btn-quiet btn-sm" onClick={onBack}><ArrowLeft size={15} className="flip-rtl" /> All accounts</button><p className="callout callout-bad">{error}</p></>;
  if (!view) return <div className="loading"><span className="spinner" /></div>;
  const { user, numbers: n, plan, plans, badges } = view;
  return (
    <div className="account-view">
      <button className="btn btn-quiet btn-sm" onClick={onBack}><ArrowLeft size={15} className="flip-rtl" /> All accounts</button>
      <header className="account-head">
        <Avatar avatar={user.avatar} seed={user.id} size={64} />
        <div>
          <h2>{user.name || 'No name'} {user.role === 'admin' && <span className="badge">Admin</span>}{user.role === 'instructor' && <span className="badge badge-review">Instructor</span>} {plan && <span className={`badge plan-${plan.tier}`}>{TIER[plan.tier]} until {new Date(plan.endsAt).toLocaleDateString()}</span>}</h2>
          <p className="muted">{user.email}{user.verifiedAt ? ' · email confirmed' : ' · email not confirmed'}{user.google ? ' · signs in with Google' : ''}</p>
          <p className="muted small">Joined {new Date(user.createdAt).toLocaleDateString()} · last active {ago(user.lastSeen)}{user.weeklyGoal ? ` · weekly goal ${user.weeklyGoal} lessons` : ''}{user.dailyReminder ? ' · daily reminder on' : ''}</p>
        </div>
      </header>
      <RoleControl user={user} notify={notify} onChanged={saved => setView(v => ({ ...v, user: { ...v.user, role: saved.role, share: saved.share } }))} />

      <dl className="stat-row">
        {[['Lessons finished', n.lessons], ['Puzzles', n.puzzles], ['Puzzle rating', n.puzzleRating ?? '–'], ['Bot games', n.botGames], ['Own bots', n.bots],
          ['Positions evaluated', n.evaluated], ['Evaluate rating', n.evalRating ?? '–'], ['Elodle games', n.elodle], ['Spent on courses', formatMoney(n.coursesSpent)], ['Spent on plans', formatMoney(n.plansSpent)]]
          .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>

      <div className="analytics-pair">
        <section className="panel">
          <header className="panel-head"><div><h3>Courses</h3><p className="muted small">What this person can open, and how far they got.</p></div></header>
          {courses.length ? (
            <table className="table">
              <thead><tr><th>Course</th><th>How</th><th className="num">Progress</th><th /></tr></thead>
              <tbody>
                {courses.map(c => (
                  <tr key={c.id}>
                    <td dir="auto">{c.title} <small className="muted">{c.languages.map(l => (l === 'ar' ? 'AR' : 'EN')).join(' · ')}</small></td>
                    <td>{c.how === 'bought' ? 'Bought' : c.how === 'given' ? 'Given by an admin' : 'Free course'}<small className="muted"> · {new Date(c.since).toLocaleDateString()}</small></td>
                    <td className="num">{c.done}/{c.lessons}</td>
                    <td>{c.how === 'given' && <button className="btn btn-sm btn-quiet danger-text" disabled={busy} onClick={() => window.confirm(`Take “${c.title}” back from ${user.name || user.email}?`) && act(`/api/admin/people/${enc(id)}/books/${enc(c.id)}`, { method: 'DELETE' }, 'Course taken back.')}>Take back</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="muted small">No courses yet.</p>}
          <div className="inline-form give-row">
            <select className="select" value={give} onChange={e => setGive(e.target.value)} disabled={busy || !canGive.length} aria-label="Course to give">
              <option value="">{canGive.length ? 'Choose a course to give…' : 'They have every course'}</option>
              {canGive.map(b => <option key={b.id} value={b.id}>{b.title}{b.status !== 'published' ? ` (${b.status})` : ''}</option>)}
            </select>
            <button className="btn btn-primary btn-sm" disabled={busy || !give} onClick={async () => { if (await act(`/api/admin/people/${enc(id)}/books`, { method: 'POST', body: { bookId: give } }, 'Course given. It opens in both languages.')) setGive(''); }}><Gift size={14} /> Give course</button>
          </div>
          {badges.length > 0 && <p className="muted small">Badges: {badges.map(b => b.bookTitle).join(', ')}</p>}
        </section>

        <section className="panel">
          <header className="panel-head"><div><h3>Plans</h3><p className="muted small">Pro and Premium periods, newest first. A given plan starts after any time they already have.</p></div></header>
          {plans.length ? (
            <table className="table">
              <thead><tr><th>Plan</th><th>From – to</th><th>Paid</th><th /></tr></thead>
              <tbody>
                {plans.map(p => (
                  <tr key={p.id}>
                    <td>{TIER[p.tier]} · {p.days} days {p.current && <span className="badge">Now</span>}{p.status !== 'active' && <span className="badge">{p.status}</span>}</td>
                    <td>{p.startsAt ? `${new Date(p.startsAt).toLocaleDateString()} – ${new Date(p.endsAt).toLocaleDateString()}` : '–'}</td>
                    <td>{p.gift ? 'Given by an admin' : money(p.amount, p.currency)}</td>
                    <td>{p.status === 'active' && new Date(p.endsAt) > new Date() && <button className="btn btn-sm btn-quiet danger-text" disabled={busy} onClick={() => window.confirm(`End this ${TIER[p.tier]} plan now?`) && act(`/api/admin/people/${enc(id)}/subscription/${enc(p.id)}/end`, { method: 'POST' }, 'Plan ended.')}>End now</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="muted small">Never had a plan.</p>}
          <div className="inline-form give-row">
            <select className="select" value={tier} onChange={e => setTier(e.target.value)} disabled={busy} aria-label="Plan"><option value="pro">Pro</option><option value="premium">Premium</option></select>
            <select className="select" value={days} onChange={e => setDays(Number(e.target.value))} disabled={busy} aria-label="Length">{[7, 30, 90, 365].map(d => <option key={d} value={d}>{d === 365 ? '1 year' : `${d} days`}</option>)}</select>
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => window.confirm(`Give ${user.name || user.email} ${TIER[tier]} for ${days} days, free?`) && act(`/api/admin/people/${enc(id)}/subscription`, { method: 'POST', body: { tier, days } }, `${TIER[tier]} given.`)}><Gift size={14} /> Give plan</button>
          </div>
        </section>
      </div>

      <section className="panel">
        <header className="panel-head"><div><h3>Everything {user.name || 'they'} did</h3><p className="muted small">Newest first, including what admins changed on this account.</p></div></header>
        <ActivityFeed key={view.user.id + (view.plans.length + view.courses.length)} userId={id} compact />
      </section>
    </div>
  );
}

export default function PeoplePanel({ books = [], notify }) {
  const [tab, setTab] = useState('activity');
  const [person, setPerson] = useState(null);
  if (person) return <Account id={person} books={books} notify={notify} onBack={() => setPerson(null)} />;
  return (
    <div className="people">
      <div className="segmented" role="tablist" aria-label="People">
        <button role="tab" aria-selected={tab === 'activity'} className={tab === 'activity' ? 'is-on' : ''} onClick={() => setTab('activity')}>Who did what</button>
        <button role="tab" aria-selected={tab === 'accounts'} className={tab === 'accounts' ? 'is-on' : ''} onClick={() => setTab('accounts')}><UserRound size={14} /> Accounts</button>
      </div>
      {tab === 'activity' ? <ActivityFeed onOpenPerson={setPerson} /> : <AccountList onOpen={setPerson} />}
    </div>
  );
}
