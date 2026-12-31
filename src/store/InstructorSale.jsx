import React, { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { codeForBook, forgetBookCode, saveBookCode } from '../commerce/bookCode.js';
import { soldByInstructor } from '../commerce/instructor.js';
import { Price } from '../ui/common.jsx';
import { t } from '../i18n.js';

/**
 * Buying a paid book from its instructor: a WhatsApp chat with the title, price and link already written.
 * A code lowers the price; a code that covers all of it puts the book in the library. The code is typed
 * here, or comes with the instructor's link and waits in the tab until the student has signed in.
 */
export function useInstructorSale({ book, user, language, notify, onBought }) {
  const [quote, setQuote] = useState(null);
  const [linkCode, setLinkCode] = useState(() => codeForBook(book));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const post = (action, body) => api(`/api/books/${enc(book.id)}/${action}`, { method: 'POST', body });
  const forget = () => { forgetBookCode(); setLinkCode(''); setQuote(null); };
  const refused = e => {
    setQuote(null); setError(e.message);
    // the code itself was refused; a lost connection or too many tries says nothing about it
    if ([400, 404, 409].includes(e.status)) { forgetBookCode(); setLinkCode(''); }
  };

  useEffect(() => {
    let live = true;
    const code = codeForBook(book);
    setQuote(null); setError(''); setLinkCode(code);
    if (!code) return undefined;
    if (book.owned) { forgetBookCode(); setLinkCode(''); return undefined; }
    if (!user || book.canManage || !soldByInstructor(book)) return undefined;
    setBusy(true);
    post('code', { code }).then(next => live && setQuote(next), e => live && refused(e)).finally(() => live && setBusy(false));
    return () => { live = false; setBusy(false); };
  }, [book.id, user?.id, book.owned]); // eslint-disable-line react-hooks/exhaustive-deps

  const redeem = async code => { await post('redeem', { code }); forget(); await onBought(); };
  const apply = async code => {
    setBusy(true); setError('');
    try {
      const next = await post('code', { code });
      if (next.total > 0) { saveBookCode(book.id, next.code); setLinkCode(next.code); setQuote(next); } else await redeem(code);
    } catch (e) { refused(e); } finally { setBusy(false); }
  };
  const take = async () => {
    setBusy(true); setError('');
    try { await redeem(quote.code); } catch (e) { refused(e); } finally { setBusy(false); }
  };
  // the tab is opened before the request, so the browser does not block it as a pop-up
  const buy = async () => {
    const win = window.open('', '_blank');
    setBusy(true);
    try {
      const { url, listed } = await post('whatsapp', { code: quote?.code, language });
      if (win) { win.opener = null; win.location.href = url; } else window.location.href = url;
      if (listed) notify(t('The instructor has your request. The book opens in your library after you pay.'));
    } catch (e) { win?.close(); notify(e.message); } finally { setBusy(false); }
  };
  return { quote, linkCode, error, busy, apply, take, buy, forget, shown: quote ? { ...book, price: quote.total, was: quote.subtotal } : book };
}

/** The buy box on the page of an instructor's paid book. */
export function InstructorSale({ book, sale, user, onSignIn }) {
  const [code, setCode] = useState('');
  if (sale.linkCode && !user) return (
    <>
      <Price book={book} />
      <p>{t('Your link has a code for this book:')} <code>{sale.linkCode}</code></p>
      <button className="btn btn-primary btn-lg btn-block" onClick={() => onSignIn('signin')}>{t('Sign in to use it')}</button>
      <button className="btn btn-block" onClick={() => onSignIn('signup')}>{t('Create an account')}</button>
      <button className="link sale-signin" onClick={sale.forget}>{t('Continue without the code')}</button>
    </>
  );
  if (sale.quote?.total === 0) return (
    <>
      <Price book={sale.shown} />
      <button className="btn btn-primary btn-lg btn-block" disabled={sale.busy} onClick={sale.take}>{t('Add to my library')}</button>
      <p className="muted small">{t('Your code covers the whole price. There is nothing to pay.')}</p>
      <p className="sale-code"><span>{t('Code')} <code>{sale.quote.code}</code></span><button className="link" onClick={sale.forget}>{t('Remove')}</button></p>
    </>
  );
  const typed = user && !sale.quote && (
    <form className="sale-form" onSubmit={e => { e.preventDefault(); if (code.trim()) sale.apply(code.trim()); }}>
      <label className="field-label" htmlFor="sale-code">{t('Have a code?')}</label>
      <span><input id="sale-code" className="input" dir="ltr" maxLength={40} autoComplete="off" value={code} onChange={e => setCode(e.target.value.toUpperCase())} aria-describedby={sale.error ? 'sale-error' : undefined} />
        <button className="btn" disabled={sale.busy || !code.trim()}>{t('Use code')}</button></span>
      {sale.error && <span id="sale-error" className="field-error" role="alert">{t(sale.error)}</span>}
    </form>
  );
  // a code still works when the instructor has no number any more
  if (!book.sellerReady) return <><Price book={sale.shown} /><p className="muted">{t('This book cannot be bought yet. The instructor has not added a WhatsApp number.')}</p>{typed}</>;
  return (
    <>
      <Price book={sale.shown} />
      <button className="btn btn-primary btn-lg btn-block" disabled={sale.busy} onClick={sale.buy}><MessageCircle size={17} aria-hidden="true" /> {t('Buy')}</button>
      <p className="muted small">{user
        ? t('Opens WhatsApp. The instructor sees your name and this request, and opens the book for you after you pay.')
        : t('Opens WhatsApp. You agree on the payment with the instructor, who then sends you a link that opens the book.')}</p>
      {!user && <button className="link sale-signin" onClick={() => onSignIn('signin')}>{t('Have a code? Sign in to use it')}</button>}
      {sale.quote && <p className="sale-code"><span>{t('Code')} <code>{sale.quote.code}</code></span><button className="link" onClick={sale.forget}>{t('Remove')}</button></p>}
      {typed}
    </>
  );
}

/** The same main action, at the bottom of the screen on phones. */
export function InstructorSaleBar({ book, sale, user, onSignIn }) {
  if (sale.linkCode && !user) return <><Price book={book} /><button className="btn btn-primary" onClick={() => onSignIn('signin')}>{t('Sign in to use your code')}</button></>;
  if (sale.quote?.total === 0) return <><Price book={sale.shown} /><button className="btn btn-primary" disabled={sale.busy} onClick={sale.take}>{t('Add to my library')}</button></>;
  if (!book.sellerReady) return <Price book={sale.shown} />;
  return <><Price book={sale.shown} /><button className="btn btn-primary" disabled={sale.busy} onClick={sale.buy}><MessageCircle size={16} aria-hidden="true" /> {t('Buy')}</button></>;
}
