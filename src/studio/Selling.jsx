import React, { useEffect, useState } from 'react';
import { Check, Copy, MessageCircle } from 'lucide-react';
import { api } from '../app/api.js';
import { BOOK_FEE } from '../commerce/instructor.js';
import { usePlay } from '../commerce/playBilling.js';
import { chatLink, feeMessage } from '../commerce/whatsapp.js';
import { PromoPanel } from './AdminPanels.jsx';
import { t } from '../i18n.js';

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

/** The shortcut for a student who has paid: a random code that gives the book once. */
function PaidStudentCode({ courses, onCreated, notify }) {
  const [bookId, setBookId] = useState(courses[0].id);
  const [made, setMade] = useState(null);
  const [busy, setBusy] = useState(false);
  const make = async () => {
    setBusy(true);
    try { const promo = await api('/api/instructor/promos', { method: 'POST', body: { paidStudent: true, bookId } }); setMade(promo); onCreated(promo); } catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  const copy = () => navigator.clipboard.writeText(made.code).then(() => notify(t('Code copied.')), () => notify(t('The code could not be copied. Select it and copy it.')));
  return (
    <section className="panel stack">
      <header className="panel-head"><div><h3>{t('Code for a paid student')}</h3><p className="muted small">{t('A student paid you? Make a code and send it to them. It gives them the book for free and works once.')}</p></div></header>
      <span className="inline-form one-line">
        <select className="select" aria-label={t('Works on this book')} value={bookId} onChange={e => { setBookId(e.target.value); setMade(null); }}>{courses.map(b => <option key={b.id} value={b.id}>{b.title}</option>)}</select>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={make}>{made ? t('Make another code') : t('Make a code')}</button>
      </span>
      {made && <p className="made-code" role="status"><code>{made.code}</code><button type="button" className="btn btn-sm" onClick={copy}><Copy size={14} aria-hidden="true" /> {t('Copy')}</button></p>}
    </section>
  );
}

/** Studio, for an instructor: the WhatsApp number and the codes for their books. */
export default function SellingPanel({ books, sales, onSales, notify }) {
  const [added, setAdded] = useState(null);
  const courses = books.filter(b => Number(b.price) > 0 && (!b.editionGroup || books.find(o => o.editionGroup === b.editionGroup && Number(o.price) > 0)?.id === b.id));
  if (!sales) return <div className="loading"><span className="spinner" /></div>;
  return (
    <div className="stack">
      <section className="panel stack">
        <header className="panel-head"><div><h3>{t('How students buy your books')}</h3><p className="muted small">{t('They press Buy, write to you on WhatsApp and pay you directly. Then you send them a code for the book.')}</p></div></header>
        <WhatsappForm sales={sales} onSaved={onSales} notify={notify} />
      </section>
      {courses.length ? (
        <>
          <PaidStudentCode courses={courses} onCreated={setAdded} notify={notify} />
          <PromoPanel notify={notify} books={courses} mine added={added} />
        </>
      ) : <section className="panel"><p className="muted">{t('Codes appear here when one of your books has a price.')}</p></section>}
    </div>
  );
}

/** The instructor's selling details, once for the whole Studio. */
export function useSales(on, notify) {
  const [sales, setSales] = useState(null);
  useEffect(() => { if (on) api('/api/instructor/sales').then(setSales).catch(e => notify(e.message)); }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  return [sales, setSales];
}
