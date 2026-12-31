import React, { useEffect, useState } from 'react';
import { Check, Copy, MessageCircle } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { bookLink } from '../commerce/bookCode.js';
import { currencyOf, formatMoney } from '../commerce/money.js';
import { BOOK_FEE } from '../commerce/instructor.js';
import { usePlay } from '../commerce/playBilling.js';
import { chatLink, feeMessage, giftMessage, shareLink } from '../commerce/whatsapp.js';
import { PromoPanel } from './AdminPanels.jsx';
import { dateLocale, t } from '../i18n.js';

/** The instructor's own number, where students write to buy a book. */
export function WhatsappForm({ sales, onSaved, notify }) {
  const [number, setNumber] = useState(sales.whatsapp ? `+${sales.whatsapp}` : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async event => {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const next = await api('/api/instructor/sales', { method: 'PUT', body: { whatsapp: number } });
      onSaved(next); setNumber(`+${next.whatsapp}`); notify(t('WhatsApp number saved.'));
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <form className="field" onSubmit={save}>
      <label className="field-label" htmlFor="seller-whatsapp">{t('Your WhatsApp number')}</label>
      <span className="inline-form">
        <input id="seller-whatsapp" className="input selling-number" type="tel" dir="ltr" required maxLength={24} placeholder="+962 7X XXX XXXX" value={number} onChange={e => setNumber(e.target.value)} />
        <button className="btn btn-primary" disabled={busy}>{t('Save')}</button>
      </span>
      {error ? <span className="field-error" role="alert">{t(error)}</span> : <span className="field-hint">{t('With the country code. Students who press Buy write to this number.')}</span>}
    </form>
  );
}

/** The one-time fee, with a chat to the store to pay it. Hidden in the Android app (Google Play's payment rules). */
export function FeeNote({ book, sales }) {
  const { checked, inApp } = usePlay();
  if (!checked || inApp) return null;
  if (book.feePaid) return <p className="callout callout-good"><Check size={16} aria-hidden="true" /> {t('The {fee} fee for this book is paid.', { fee: BOOK_FEE })}</p>;
  const link = chatLink(sales?.storeWhatsapp, feeMessage(book.title, BOOK_FEE, document.documentElement.lang));
  return (
    <div className="callout fee-note">
      <div>
        <b>{t('Publishing fee: {fee}, once for this book', { fee: BOOK_FEE })}</b>
        <span>{t('Pay it to Chess Arena on WhatsApp. We publish the book after the review and the fee. What students pay for the book is all yours.')}</span>
        {link && <a className="btn btn-sm" href={link} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} aria-hidden="true" /> {t('Pay the fee on WhatsApp')}</a>}
      </div>
    </div>
  );
}

/** For admins: the fee was received. A paid instructor book cannot be published without it. */
export function FeeCheck({ book, onChange, busy }) {
  return (
    <label className="check fee-check"><input type="checkbox" checked={book.feePaid === true} disabled={busy} onChange={e => onChange(e.target.checked)} />
      <span><b>{t('{fee} paid', { fee: BOOK_FEE })}</b> <small className="muted">{t('Tick it when the instructor has sent you the fee. The book cannot be published without it.')}</small></span></label>
  );
}

const linkFor = promo => bookLink(window.location.origin, promo.bookId, promo.code);
const copyLink = (link, notify) => navigator.clipboard.writeText(link).then(() => notify(t('Link copied.')), () => notify(t('The link could not be copied. Select it and copy it.')));
const day = value => new Date(value).toLocaleDateString(dateLocale());
const studentName = row => (row.studentGone ? <span className="muted">{t('Deleted account')}</span> : <b dir="auto">{row.student || t('No name')}</b>);

/** Students who pressed Buy and wait for their book. */
function WaitingList({ rows, onChange, notify }) {
  const [busy, setBusy] = useState('');
  const act = async (row, question, request, done) => {
    if (!window.confirm(question)) return;
    setBusy(row.id);
    try { onChange(await request()); notify(done); } catch (e) { notify(e.message); if (e.status === 404) api('/api/instructor/sales').then(onChange).catch(() => {}); } finally { setBusy(''); }
  };
  const student = row => row.student || t('this student');
  const give = row => act(row, t('Did {student} pay you {price}? This opens “{title}” in their library.', { student: student(row), price: formatMoney(row.price, currencyOf(row.currency)), title: row.title }), () => api(`/api/instructor/sales/${enc(row.id)}/give`, { method: 'POST', body: {} }), t('{student} has the book now.', { student: student(row) }));
  const remove = row => act(row, t('Take {student} off this list? They do not get the book. They can press Buy again.', { student: student(row) }), () => api(`/api/instructor/sales/${enc(row.id)}`, { method: 'DELETE' }), t('Removed from the list.'));
  return (
    <section className="panel">
      <header className="panel-head"><div><h3>{t('Waiting for payment')}</h3><p className="muted small">{t('Students who signed in and pressed Buy. When one has paid you, give them the book here.')}</p></div></header>
      {rows.length ? (
        <table className="table table-cards">
          <thead><tr><th>{t('Student')}</th><th>{t('Book title')}</th><th>{t('Price')}</th><th>{t('Date')}</th><th /></tr></thead>
          <tbody>{rows.map(row => (
            <tr key={row.id}>
              <td>{studentName(row)}</td>
              <td data-label={t('Book title')}><span dir="auto">{row.title}</span></td>
              <td data-label={t('Price')}>{formatMoney(row.price, currencyOf(row.currency))}{row.code && <> <small className="muted">{t('with')} <code>{row.code}</code></small></>}{row.codeProblem && <small className="is-warn sale-note">{t('This code has ended since. You decide the price.')}</small>}</td>
              <td data-label={t('Date')}>{day(row.createdAt)}</td>
              <td><div className="row-actions">
                <button type="button" className="btn btn-sm btn-primary" disabled={Boolean(busy)} onClick={() => give(row)}>{t('Paid, give the book')}</button>
                <button type="button" className="btn btn-sm btn-quiet" disabled={Boolean(busy)} onClick={() => remove(row)}>{t('Remove')}</button>
              </div></td>
            </tr>
          ))}</tbody>
        </table>
      ) : <p className="muted">{t('Nobody is waiting.')}</p>}
    </section>
  );
}

/** Which student got which book, and when. */
function SalesList({ sales }) {
  const copies = sales.totals.reduce((sum, row) => sum + row.copies, 0);
  return (
    <section className="panel">
      <header className="panel-head"><div><h3>{t('Your sales')}</h3><p className="muted small">{copies ? t('{n} books given, {total} in all. The price is what each student was shown.', { n: copies, total: sales.totals.map(row => formatMoney(row.total, currencyOf(row.currency))).join(' + ') }) : t('Every book you give to a student is listed here.')}</p></div></header>
      {sales.sold.length ? (
        <>
          <table className="table table-cards">
            <thead><tr><th>{t('Student')}</th><th>{t('Book title')}</th><th>{t('Price')}</th><th>{t('Code')}</th><th>{t('Date')}</th></tr></thead>
            <tbody>{sales.sold.map(row => (
              <tr key={row.id}>
                <td>{studentName(row)}</td>
                <td data-label={t('Book title')}><span dir="auto">{row.title}</span></td>
                <td data-label={t('Price')}>{row.price ? formatMoney(row.price, currencyOf(row.currency)) : t('Free')}</td>
                <td data-label={t('Code')}>{row.code ? <code>{row.code}</code> : '–'}</td>
                <td data-label={t('Date')}>{day(row.soldAt)}</td>
              </tr>
            ))}</tbody>
          </table>
          {copies > sales.sold.length && <p className="muted small">{t('The latest {n} are shown.', { n: sales.sold.length })}</p>}
        </>
      ) : <p className="muted">{t('No sales yet.')}</p>}
    </section>
  );
}

/** For a student who paid but is not on the waiting list: a link that gives the book once. */
function PaidStudentCode({ courses, onCreated, notify }) {
  const [bookId, setBookId] = useState(courses[0].id);
  const [made, setMade] = useState(null);
  const [busy, setBusy] = useState(false);
  const make = async () => {
    setBusy(true);
    try { const promo = await api('/api/instructor/promos', { method: 'POST', body: { paidStudent: true, bookId } }); setMade(promo); onCreated(promo); } catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  const link = made && linkFor(made);
  return (
    <section className="panel stack">
      <header className="panel-head"><div><h3>{t('Link for a paid student')}</h3><p className="muted small">{t('Is a student who paid you not on the list above? Send them a link. It opens the book for one person, once they sign in.')}</p></div></header>
      <span className="inline-form one-line">
        <select className="select" aria-label={t('Works on this book')} value={bookId} onChange={e => { setBookId(e.target.value); setMade(null); }}>{courses.map(b => <option key={b.id} value={b.id}>{b.title}</option>)}</select>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={make}>{made ? t('Make another link') : t('Make a link')}</button>
      </span>
      {made && (
        <div className="made-code" role="status">
          <code dir="ltr">{link}</code>
          <span className="inline-form">
            <a className="btn btn-sm btn-primary" href={shareLink(giftMessage({ title: courses.find(b => b.id === bookId)?.title || '', url: link }, document.documentElement.lang))} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} aria-hidden="true" /> {t('Send on WhatsApp')}</a>
            <button type="button" className="btn btn-sm" onClick={() => copyLink(link, notify)}><Copy size={14} aria-hidden="true" /> {t('Copy link')}</button>
          </span>
        </div>
      )}
    </section>
  );
}

/** Studio, for an instructor: the WhatsApp number, who waits for a book, the codes and the sales. */
export default function SellingPanel({ books, sales, onSales, notify }) {
  const [added, setAdded] = useState(null);
  const courses = books.filter(b => Number(b.price) > 0 && (!b.editionGroup || books.find(o => o.editionGroup === b.editionGroup && Number(o.price) > 0)?.id === b.id));
  const update = next => onSales(old => ({ ...old, ...next }));
  // new requests since the Studio was opened
  useEffect(() => { api('/api/instructor/sales').then(update).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!sales) return <div className="loading"><span className="spinner" /></div>;
  return (
    <div className="stack">
      <section className="panel stack">
        <header className="panel-head"><div><h3>{t('How students buy your books')}</h3><p className="muted small">{t('They press Buy, write to you on WhatsApp and pay you directly. Then you give them the book on this page.')}</p></div></header>
        <WhatsappForm sales={sales} onSaved={onSales} notify={notify} />
      </section>
      {(courses.length > 0 || sales.waiting.length > 0) && <WaitingList rows={sales.waiting} onChange={update} notify={notify} />}
      {courses.length ? (
        <>
          <PaidStudentCode courses={courses} onCreated={setAdded} notify={notify} />
          <PromoPanel notify={notify} books={courses} mine added={added} changes={sales.totals.reduce((sum, row) => sum + row.copies, 0)} onCopyLink={promo => copyLink(linkFor(promo), notify)} />
        </>
      ) : <section className="panel"><p className="muted">{t('Codes appear here when one of your books has a price.')}</p></section>}
      {(courses.length > 0 || sales.sold.length > 0) && <SalesList sales={sales} />}
    </div>
  );
}

/** The instructor's selling details, once for the whole Studio. */
export function useSales(on, notify) {
  const [sales, setSales] = useState(null);
  useEffect(() => { if (on) api('/api/instructor/sales').then(setSales).catch(e => notify(e.message)); }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  return [sales, setSales];
}
