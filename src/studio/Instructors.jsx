import React, { useEffect, useState } from 'react';
import { ArrowLeft, Banknote, RefreshCw, Undo2 } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { EmptyState } from '../ui/common.jsx';
import { currencyOf, currentCurrency, formatMoney } from '../commerce/money.js';
import { dateLocale, t } from '../i18n.js';

/*
 * Instructors' money. Buyers pay the store; an instructor earns their share of what was paid for their
 * books. Admins send that share by hand and record each transfer here, so both sides see what is owed.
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
              {admin ? instructor.role === 'instructor' ? `${t('Earns {share}% of what buyers pay for their books.', { share: instructor.share })} ` : t('Earns {share}% of what buyers pay for their books. No longer an instructor, so new sales earn nothing.', { share: instructor.share }) : t('You earn {share}% of what buyers pay for your books, after any discount code. Buyers pay the store, and the store sends your share to you.', { share: instructor.share })}
            </p>
          </div>
        </header>
        {totals.length ? <Totals totals={totals} admin={admin} /> : <p className="muted">{admin ? t('No sales yet.') : t('No sales yet. Your share appears here as soon as someone buys one of your books.')}</p>}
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
              <thead><tr><th>{t('Book')}</th><th className="earn-opt">{t('State')}</th><th className="num earn-opt">{t('Price')}</th><th className="num">{t('Sold')}</th><th className="num">{t('Buyers paid')}</th><th className="num">{admin ? t('Their share') : t('Your share')}</th></tr></thead>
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
              <thead><tr><th>{t('Date')}</th><th>{t('Book')}</th><th className="num">{t('Paid')}</th><th className="num">{admin ? t('Their share') : t('Your share')}</th></tr></thead>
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
    <section className="panel">
      <header className="panel-head"><div><h3>{t('Instructors')}</h3><p className="muted small">{t('Course payments come to you. Each instructor earns their share of what buyers paid for their books; send it to them and record the transfer here. Change someone\'s share or role in People → Accounts.')}</p></div><span className="muted small" style={{ whiteSpace: 'nowrap' }}>{list.length} {list.length === 1 ? t('instructor') : t('instructors')}</span></header>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>{t('Instructor')}</th><th className="num">{t('Share')}</th><th className="num">{t('Books')}</th><th className="num">{t('Sold')}</th><th className="num">{t('You still owe')}</th><th /></tr></thead>
          <tbody>
            {list.map(p => (
              <tr key={p.id} className="is-clickable" onClick={() => openOne(p.id)}>
                <td><b>{p.name || t('No name')}</b> <small className="muted">{p.email}</small>{p.role !== 'instructor' &&  <span className="badge badge-off">{t('No longer an instructor')}</span>}{p.waiting > 0 && <> <span className="badge badge-review">{t('{waiting} waiting for review', { waiting: p.waiting })}</span></>}</td>
                <td className="num">{p.share}%</td>
                <td className="num">{p.books}</td>
                <td className="num">{p.totals.reduce((all, sum) => all + sum.sales, 0)}</td>
                <td className="num"><b>{owed(p)}</b></td>
                <td><button className="btn btn-sm" onClick={e => { e.stopPropagation(); openOne(p.id); }}>{t('Open')}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
