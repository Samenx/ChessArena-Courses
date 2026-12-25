import React, { useEffect, useState } from 'react';
import { ArrowLeft, Banknote, RefreshCw, Undo2 } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { EmptyState } from '../ui/common.jsx';
import { currencyOf, currentCurrency, formatMoney } from '../commerce/money.js';

/*
 * Instructors' money. Buyers pay the store; an instructor earns their share of what was paid for their
 * books. Admins send that share by hand and record each transfer here, so both sides see what is owed.
 */

const money = (amount, code) => formatMoney(amount, currencyOf(code));
const day = value => new Date(value).toLocaleDateString();

function Totals({ totals, admin }) {
  if (!totals.length) return null;
  return totals.map(t => (
    <dl key={t.currency} className="stat-row earnings-totals">
      {[
        ['Copies sold', t.sales],
        ['Buyers paid', money(t.revenue, t.currency)],
        [admin ? 'Their share' : 'Your share', money(t.earned, t.currency)],
        [admin ? 'You sent' : 'Sent to you', money(t.paidOut, t.currency)],
        [admin ? 'You still owe' : 'Still to come', money(t.owed, t.currency)],
      ].map(([label, value], i) => <div key={label} className={i === 4 ? 'is-key' : ''}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  ));
}

/** One instructor's books, sales and transfers. `admin`: shown to an admin, who can record transfers. */
function EarningsView({ data, admin = false, onPayout, onUndo, busy }) {
  const { instructor, totals, books, recent, payouts } = data;
  const [form, setForm] = useState({ amount: '', currency: totals[0]?.currency || currentCurrency().code, note: '' });
  const owedIn = code => totals.find(t => t.currency === code)?.owed || 0;
  const currencies = [...new Set([...totals.map(t => t.currency), currentCurrency().code])];
  return (
    <div className="earnings">
      <section className="panel">
        <header className="panel-head">
          <div>
            <h3>{admin ? instructor.name || instructor.email : 'Your earnings'}</h3>
            <p className="muted small">
              {admin
                ? `Earns ${instructor.share}% of what buyers pay for their books. ${instructor.role === 'instructor' ? '' : 'No longer an instructor, so new sales earn nothing.'}`
                : `You earn ${instructor.share}% of what buyers pay for your books, after any discount code. Buyers pay the store, and the store sends your share to you.`}
            </p>
          </div>
        </header>
        {totals.length ? <Totals totals={totals} admin={admin} /> : <p className="muted">{admin ? 'No sales yet.' : 'No sales yet. Your share appears here as soon as someone buys one of your books.'}</p>}
      </section>

      {admin && (
        <section className="panel">
          <header className="panel-head"><div><h3>Record a transfer</h3><p className="muted small">After you send money to {instructor.name || 'this instructor'} (bank, CliQ…), note it here so both of you see what is still owed.</p></div></header>
          <form className="inline-form payout-form" onSubmit={e => { e.preventDefault(); onPayout(form, () => setForm(f => ({ ...f, amount: '', note: '' }))); }}>
            <label className="field"><span className="field-label">Amount</span>
              <input className="input" type="number" min="0.01" step="0.01" required value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} placeholder={owedIn(form.currency) > 0 ? String(owedIn(form.currency)) : '0.00'} />
            </label>
            <label className="field"><span className="field-label">Currency</span>
              <select className="select" value={form.currency} onChange={e => setForm({ ...form, currency: e.target.value })}>{currencies.map(c => <option key={c} value={c}>{c}</option>)}</select>
            </label>
            <label className="field payout-note"><span className="field-label">Note <i>optional</i></span>
              <input className="input" maxLength={300} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} placeholder="e.g. CliQ transfer, December" />
            </label>
            <button className="btn btn-primary" disabled={busy}><Banknote size={15} /> Record transfer</button>
          </form>
        </section>
      )}

      <section className="panel">
        <header className="panel-head"><div><h3>{admin ? 'Their books' : 'Your books'}</h3></div></header>
        {books.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Book</th><th className="earn-opt">State</th><th className="num earn-opt">Price</th><th className="num">Sold</th><th className="num">Buyers paid</th><th className="num">{admin ? 'Their share' : 'Your share'}</th></tr></thead>
              <tbody>
                {books.map(b => {
                  const sums = Object.entries(b.byCurrency);
                  return (
                    <tr key={b.key}>
                      <td dir="auto">{b.title}</td>
                      <td className="earn-opt">{b.live ? <span className="badge badge-published">Live</span> : <span className="badge badge-draft">Draft</span>}</td>
                      <td className="num earn-opt">{b.price == null ? '–' : b.price > 0 ? formatMoney(b.price) : 'Free'}</td>
                      <td className="num">{b.sales}{b.freeLearners ? <small className="muted"> + {b.freeLearners} free</small> : null}</td>
                      <td className="num">{sums.length ? sums.map(([c, v]) => <div key={c}>{money(v.revenue, c)}</div>) : '–'}</td>
                      <td className="num">{sums.length ? sums.map(([c, v]) => <div key={c}><b>{money(v.earned, c)}</b></div>) : '–'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="muted">{admin ? 'No books yet.' : 'You have not written a book yet. Start one under My books.'}</p>}
      </section>

      <div className="analytics-pair">
        <section className="panel">
          <header className="panel-head"><div><h3>Latest sales</h3><p className="muted small">Refunded sales are left out.</p></div></header>
          {recent.length ? (
            <table className="table">
              <thead><tr><th>Date</th><th>Book</th><th className="num">Paid</th><th className="num">{admin ? 'Their share' : 'Your share'}</th></tr></thead>
              <tbody>{recent.map((s, i) => <tr key={i}><td>{day(s.at)}</td><td dir="auto">{s.title}</td><td className="num">{money(s.paid, s.currency)}</td><td className="num">{money(s.earned, s.currency)} <small className="muted">{s.share}%</small></td></tr>)}</tbody>
            </table>
          ) : <p className="muted">None yet.</p>}
        </section>
        <section className="panel">
          <header className="panel-head"><div><h3>{admin ? 'Transfers you made' : 'Money sent to you'}</h3></div></header>
          {payouts.length ? (
            <table className="table">
              <thead><tr><th>Date</th><th className="num">Amount</th><th>Note</th>{admin && <th />}</tr></thead>
              <tbody>{payouts.map(p => (
                <tr key={p.id}>
                  <td>{day(p.paidAt)}</td><td className="num">{money(p.amount, p.currency)}</td><td className="muted" dir="auto">{p.note}</td>
                  {admin && <td><button className="btn btn-sm btn-quiet" disabled={busy} onClick={() => onUndo(p)} title="Remove this transfer, if it was recorded by mistake"><Undo2 size={13} /> Undo</button></td>}
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="muted">None yet.</p>}
        </section>
      </div>
    </div>
  );
}

/** Studio → Earnings, for an instructor. */
export function InstructorEarnings() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = () => { setError(''); api('/api/instructor/earnings').then(setData).catch(e => setError(e.message)); };
  useEffect(load, []);
  if (error) return <p className="callout callout-bad">{error} <button className="btn btn-sm" onClick={load}><RefreshCw size={13} /> Try again</button></p>;
  if (!data) return <div className="loading"><span className="spinner" /></div>;
  return <EarningsView data={data} />;
}

/** Studio → People and sales → Instructors, for admins. */
export function InstructorsPanel({ notify }) {
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(null); // an instructor's earnings view
  const [busy, setBusy] = useState(false);
  const load = () => api('/api/admin/instructors').then(setList).catch(e => notify(e.message));
  useEffect(() => { load(); }, []);
  const openOne = id => api(`/api/admin/instructors/${enc(id)}`).then(setOpen).catch(e => notify(e.message));
  const act = async (fn, ok) => {
    setBusy(true);
    try { setOpen(await fn()); notify(ok); load(); return true; } catch (e) { notify(e.message); return false; } finally { setBusy(false); }
  };

  if (open) return (
    <>
      <button className="btn btn-quiet btn-sm" onClick={() => setOpen(null)}><ArrowLeft size={15} className="flip-rtl" /> All instructors</button>
      <EarningsView
        data={open} admin busy={busy}
        onPayout={async (form, reset) => { if (await act(() => api(`/api/admin/instructors/${enc(open.instructor.id)}/payouts`, { method: 'POST', body: form }), 'Transfer recorded.')) reset(); }}
        onUndo={p => window.confirm(`Remove the transfer of ${money(p.amount, p.currency)} from ${day(p.paidAt)}?`) && act(() => api(`/api/admin/instructors/${enc(open.instructor.id)}/payouts/${enc(p.id)}`, { method: 'DELETE' }), 'Transfer removed.')}
      />
    </>
  );
  if (!list) return <div className="loading"><span className="spinner" /></div>;
  if (!list.length) return (
    <EmptyState glyph="♗" title="No instructors yet">
      To make someone an instructor, open People, then Accounts, open their account and choose Instructor in the role menu. They can then write their own books in the Studio.
    </EmptyState>
  );
  const owed = person => person.totals.filter(t => t.owed > 0).map(t => money(t.owed, t.currency)).join(' + ') || '–';
  return (
    <section className="panel">
      <header className="panel-head"><div><h3>Instructors</h3><p className="muted small">Course payments come to you. Each instructor earns their share of what buyers paid for their books; send it to them and record the transfer here. Change someone's share or role in People → Accounts.</p></div><span className="muted small" style={{ whiteSpace: 'nowrap' }}>{list.length} {list.length === 1 ? 'instructor' : 'instructors'}</span></header>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Instructor</th><th className="num">Share</th><th className="num">Books</th><th className="num">Sold</th><th className="num">You still owe</th><th /></tr></thead>
          <tbody>
            {list.map(p => (
              <tr key={p.id} className="is-clickable" onClick={() => openOne(p.id)}>
                <td><b>{p.name || 'No name'}</b> <small className="muted">{p.email}</small>{p.role !== 'instructor' &&  <span className="badge badge-off">No longer an instructor</span>}{p.waiting > 0 && <> <span className="badge badge-review">{p.waiting} waiting for review</span></>}</td>
                <td className="num">{p.share}%</td>
                <td className="num">{p.books}</td>
                <td className="num">{p.totals.reduce((s, t) => s + t.sales, 0)}</td>
                <td className="num"><b>{owed(p)}</b></td>
                <td><button className="btn btn-sm" onClick={e => { e.stopPropagation(); openOne(p.id); }}>Open</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
