import React, { useEffect, useState } from 'react';
import { ArrowLeft, Banknote, RefreshCw, Undo2 } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { EmptyState, Progress } from '../ui/common.jsx';
import { instructorSteps } from '../commerce/teaching.js';
import { BOOK_FEE, feesOf } from '../commerce/instructor.js';
import { currencyOf, currentCurrency, formatMoney } from '../commerce/money.js';
import { dateLocale, t } from '../i18n.js';

/*
 * Instructors' money from sales through the store: an instructor is owed a share of what was paid for their
 * books. Admins send it by hand and record each transfer here, so both sides see what is owed. New sales
 * happen on WhatsApp and are not listed here.
 */

const money = (amount, code) => formatMoney(amount, currencyOf(code));
const day = value => new Date(value).toLocaleDateString(dateLocale());

function Totals({ totals, admin }) {
  if (!totals.length) return null;
  return totals.map(sum => (
    <dl key={sum.currency} className="stat-row earnings-totals">
      {[
        [t('Copies sold'), sum.sales],
        [t('Buyers paid'), money(sum.revenue, sum.currency)],
        [admin ? t('Their share') : t('Your share'), money(sum.earned, sum.currency)],
        [admin ? t('You sent') : t('Sent to you'), money(sum.paidOut, sum.currency)],
        [admin ? t('You still owe') : t('Still to come'), money(sum.owed, sum.currency)],
      ].map(([label, value], i) => <div key={label} className={i === 4 ? 'is-key' : ''}><dt>{t(label)}</dt><dd>{value}</dd></div>)}
    </dl>
  ));
}

/** One instructor's books, sales and transfers. `admin`: shown to an admin, who can record transfers. */
function EarningsView({ data, admin = false, onPayout, onUndo, busy }) {
  const { instructor, totals, books, recent, payouts } = data;
  const [form, setForm] = useState({ amount: '', currency: totals[0]?.currency || currentCurrency().code, note: '' });
  const owedIn = code => totals.find(sum => sum.currency === code)?.owed || 0;
  const currencies = [...new Set([...totals.map(sum => sum.currency), currentCurrency().code])];
  return (
    <div className="earnings">
      <section className="panel">
        <header className="panel-head">
          <div>
            <h3>{admin ? instructor.name || instructor.email : t('Your earnings')}</h3>
            <p className="muted small">
              {admin ? t('Sales made through the store, from before instructors sold their books themselves.') : t('Students now pay you directly on WhatsApp. This page keeps the sales made through the store before that.')}
            </p>
          </div>
        </header>
        {totals.length ? <Totals totals={totals} admin={admin} /> : <p className="muted">{admin ? t('No sales yet.') : t('No sales yet.')}</p>}
      </section>

      {admin && (
        <section className="panel">
          <header className="panel-head"><div><h3>{t('Record a transfer')}</h3><p className="muted small">{t('After you send money to {name} (bank, CliQ…), note it here so both of you see what is still owed.', { name: instructor.name || t('this instructor') })}</p></div></header>
          <form className="inline-form payout-form" onSubmit={e => { e.preventDefault(); onPayout(form, () => setForm(f => ({ ...f, amount: '', note: '' }))); }}>
            <label className="field"><span className="field-label">{t('Amount')}</span>
              <input className="input" type="number" min="0.01" step="0.01" required value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} placeholder={owedIn(form.currency) > 0 ? String(owedIn(form.currency)) : '0.00'} />
            </label>
            <label className="field"><span className="field-label">{t('Currency')}</span>
              <select className="select" value={form.currency} onChange={e => setForm({ ...form, currency: e.target.value })}>{currencies.map(c => <option key={c} value={c}>{c}</option>)}</select>
            </label>
            <label className="field payout-note"><span className="field-label">{t('Note')} <i>{t('optional')}</i></span>
              <input className="input" maxLength={300} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} placeholder={t('e.g. CliQ transfer, December')} />
            </label>
            <button className="btn btn-primary" disabled={busy}><Banknote size={15} /> {t('Record transfer')}</button>
          </form>
        </section>
      )}

      <section className="panel">
        <header className="panel-head"><div><h3>{admin ? t('Their books') : t('Your books')}</h3></div></header>
        {books.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>{t('Book title')}</th><th className="earn-opt">{t('State')}</th><th className="num earn-opt">{t('Price')}</th><th className="num">{t('Sold')}</th><th className="num">{t('Buyers paid')}</th><th className="num">{admin ? t('Their share') : t('Your share')}</th></tr></thead>
              <tbody>
                {books.map(b => {
                  const sums = Object.entries(b.byCurrency);
                  return (
                    <tr key={b.key}>
                      <td dir="auto">{b.title}</td>
                      <td className="earn-opt">{b.live ? <span className="badge badge-published">{t('Live')}</span> : <span className="badge badge-draft">{t('Draft')}</span>}</td>
                      <td className="num earn-opt">{b.price == null ? '–' : b.price > 0 ? formatMoney(b.price) : t('Free')}</td>
                      <td className="num">{b.sales}{b.freeLearners ? <small className="muted"> {t('+ {freeLearners} free', { freeLearners: b.freeLearners })}</small> : null}</td>
                      <td className="num">{sums.length ? sums.map(([c, v]) => <div key={c}>{money(v.revenue, c)}</div>) : '–'}</td>
                      <td className="num">{sums.length ? sums.map(([c, v]) => <div key={c}><b>{money(v.earned, c)}</b></div>) : '–'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="muted">{admin ? t('No books yet.') : t('You have not written a book yet. Start one under My books.')}</p>}
      </section>

      <div className="analytics-pair">
        <section className="panel">
          <header className="panel-head"><div><h3>{t('Latest sales')}</h3><p className="muted small">{t('Refunded sales are left out.')}</p></div></header>
          {recent.length ? (
            <table className="table">
              <thead><tr><th>{t('Date')}</th><th>{t('Book title')}</th><th className="num">{t('Paid')}</th><th className="num">{admin ? t('Their share') : t('Your share')}</th></tr></thead>
              <tbody>{recent.map((s, i) => <tr key={i}><td>{day(s.at)}</td><td dir="auto">{s.title}</td><td className="num">{money(s.paid, s.currency)}</td><td className="num">{money(s.earned, s.currency)} <small className="muted">{s.share}%</small></td></tr>)}</tbody>
            </table>
          ) : <p className="muted">{t('None yet.')}</p>}
        </section>
        <section className="panel">
          <header className="panel-head"><div><h3>{admin ? t('Transfers you made') : t('Money sent to you')}</h3></div></header>
          {payouts.length ? (
            <table className="table">
              <thead><tr><th>{t('Date')}</th><th className="num">{t('Amount')}</th><th>{t('Note')}</th>{admin && <th />}</tr></thead>
              <tbody>{payouts.map(p => (
                <tr key={p.id}>
                  <td>{day(p.paidAt)}</td><td className="num">{money(p.amount, p.currency)}</td><td className="muted" dir="auto">{p.note}</td>
                  {admin && <td><button className="btn btn-sm btn-quiet" disabled={busy} onClick={() => onUndo(p)} title={t('Remove this transfer, if it was recorded by mistake')}><Undo2 size={13} /> {t('Undo')}</button></td>}
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="muted">{t('None yet.')}</p>}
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
  if (error) return <p className="callout callout-bad">{t(error)} <button className="btn btn-sm" onClick={load}><RefreshCw size={13} /> {t('Try again')}</button></p>;
  if (!data) return <div className="loading"><span className="spinner" /></div>;
  return <EarningsView data={data} />;
}

/** The one-time fee of each paid instructor book: who paid, when, and the total. */
function FeesList() {
  const [fees, setFees] = useState(null);
  useEffect(() => { api('/api/admin/instructors/fees').then(setFees).catch(() => {}); }, []);
  if (!fees?.length) return null;
  const paid = fees.filter(fee => fee.paidAt).length;
  return (
    <section className="panel">
      <header className="panel-head"><div><h3>{t('Publishing fees')}</h3><p className="muted small">{t('{paid} of {n} books paid: {total}. Tick “{fee} paid” inside a book when its fee arrives.', { paid, n: fees.length, total: feesOf(paid), fee: BOOK_FEE })}</p></div></header>
      <table className="table table-cards">
        <thead><tr><th>{t('Book title')}</th><th>{t('Instructor')}</th><th>{t('State')}</th><th>{t('Fee')}</th></tr></thead>
        <tbody>{fees.map((fee, i) => (
          <tr key={i}>
            <td><b dir="auto">{fee.title}</b></td>
            <td data-label={t('Instructor')}><span dir="auto">{fee.instructor || t('No name')}</span></td>
            <td data-label={t('State')}>{fee.live ? <span className="badge badge-published">{t('Live')}</span> : <span className="badge badge-draft">{t('Draft')}</span>}</td>
            <td data-label={t('Fee')}>{fee.paidAt ? t('Paid on {date}', { date: day(fee.paidAt) }) : <span className="muted">{t('Not paid')}</span>}</td>
          </tr>
        ))}</tbody>
      </table>
    </section>
  );
}

/** Studio → People and sales → Instructors, for admins. */
export function InstructorsPanel({ notify }) {
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(null); // an instructor's earnings view
  const [busy, setBusy] = useState(false);
  const load = () => api('/api/admin/instructors').then(setList).catch(e => notify(e.message));
  useEffect(() => { load(); }, []);
  const openOne = id => api(`/api/admin/instructors/${enc(id)}`).then(setOpen).catch(e => notify(e.message));
  const verify = (person, verified) => (!verified || window.confirm(t('Did you check who {name} is? Students see “Verified coach” next to this name.', { name: person.name || person.email }))) && api(`/api/admin/instructors/${enc(person.id)}`, { method: 'PATCH', body: { verified } }).then(next => { setList(next); notify(t('Saved.')); }, e => notify(e.message));
  const act = async (fn, ok) => {
    setBusy(true);
    try { setOpen(await fn()); notify(ok); load(); return true; } catch (e) { notify(e.message); return false; } finally { setBusy(false); }
  };

  if (open) return (
    <>
      <button className="btn btn-quiet btn-sm" onClick={() => setOpen(null)}><ArrowLeft size={15} className="flip-rtl" /> {t('All instructors')}</button>
      <EarningsView
        data={open} admin busy={busy}
        onPayout={async (form, reset) => { if (await act(() => api(`/api/admin/instructors/${enc(open.instructor.id)}/payouts`, { method: 'POST', body: form }), t('Transfer recorded.'))) reset(); }}
        onUndo={p => window.confirm(t('Remove the transfer of {price} from {date}?', { price: money(p.amount, p.currency), date: day(p.paidAt) })) && act(() => api(`/api/admin/instructors/${enc(open.instructor.id)}/payouts/${enc(p.id)}`, { method: 'DELETE' }), t('Transfer removed.'))}
      />
    </>
  );
  if (!list) return <div className="loading"><span className="spinner" /></div>;
  if (!list.length) return (
    <EmptyState glyph="♗" title={t('No instructors yet')}>
      {t('To make someone an instructor, open People, then Accounts, open their account and choose Instructor in the role menu. They can then write their own books in the Studio.')}
    </EmptyState>
  );
  const owed = person => person.totals.filter(sum => sum.owed > 0).map(sum => money(sum.owed, sum.currency)).join(' + ') || '–';
  return (
    <div className="stack">
    <section className="panel">
      <header className="panel-head"><div><h3>{t('Instructors')}</h3><p className="muted small">{t('Instructors sell their paid books on WhatsApp and are paid directly. What you still owe is only from older sales made through the store. You can change someone’s role in People → Accounts.')}</p></div><span className="muted small" style={{ whiteSpace: 'nowrap' }}>{list.length} {list.length === 1 ? t('instructor') : t('instructors')}</span></header>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>{t('Instructor')}</th><th className="num">{t('Books')}</th><th className="num">{t('Sold')}</th><th className="num">{t('You still owe')}</th><th>{t('Verified coach')}</th><th /></tr></thead>
          <tbody>
            {list.map(p => (
              <tr key={p.id} className="is-clickable" onClick={() => openOne(p.id)}>
                <td><b>{p.name || t('No name')}</b> <small className="muted">{p.email}</small>{p.role !== 'instructor' &&  <span className="badge badge-off">{t('No longer an instructor')}</span>}{p.waiting > 0 && <> <span className="badge badge-review">{t('{waiting} waiting for review', { waiting: p.waiting })}</span></>}</td>
                <td className="num">{p.books}</td>
                <td className="num">{p.totals.reduce((all, sum) => all + sum.sales, p.sold)}</td>
                <td className="num"><b>{owed(p)}</b></td>
                <td onClick={e => e.stopPropagation()}>{p.role === 'instructor' && <input type="checkbox" checked={p.verified} aria-label={t('{name} is a verified coach', { name: p.name || p.email })} onChange={e => verify(p, e.target.checked)} />}</td>
                <td><button className="btn btn-sm" onClick={e => { e.stopPropagation(); openOne(p.id); }}>{t('Open it')}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
    <section className="panel">
      <header className="panel-head"><div><h3>{t('How far instructors get')}</h3><p className="muted small">{t('Where many stop is what to make easier.')}</p></div></header>
      <ol className="steps-bars">{instructorSteps(list).map((step, i, all) => <li key={step.key}><span>{t(step.label)}</span><Progress value={all[0].done ? step.done / all[0].done * 100 : 0} label={t(step.label)} /><b>{step.done}</b></li>)}</ol>
    </section>
    <FeesList />
    </div>
  );
}
