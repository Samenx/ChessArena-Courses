import React, { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { Price } from '../ui/common.jsx';
import { t } from '../i18n.js';

/**
 * Buying a paid book from its instructor: a WhatsApp chat with the title, price and link already written.
 * A code lowers the price; a code that covers all of it puts the book in the library at once.
 */
export function useInstructorSale({ book, user, language, notify, onBought }) {
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setQuote(null); setError(''); }, [book.id, user?.id]);
  const post = (action, body) => api(`/api/books/${enc(book.id)}/${action}`, { method: 'POST', body });

  const apply = async code => {
    setBusy(true); setError('');
    try {
      const next = await post('code', { code });
      if (next.total > 0) setQuote(next);
      else { await post('redeem', { code }); await onBought(); }
    } catch (e) { setQuote(null); setError(e.message); } finally { setBusy(false); }
  };
  // the tab is opened before the request, so the browser does not block it as a pop-up
  const buy = async () => {
    const win = window.open('', '_blank');
    setBusy(true);
    try {
      const { url } = await post('whatsapp', { code: quote?.code, language });
      if (win) { win.opener = null; win.location.href = url; } else window.location.href = url;
    } catch (e) { win?.close(); notify(e.message); } finally { setBusy(false); }
  };
  return { quote, error, busy, apply, buy, clear: () => setQuote(null), shown: quote ? { ...book, price: quote.total, was: quote.subtotal } : book };
}

/** The buy box on the page of an instructor's paid book. */
export function InstructorSale({ book, sale, user, onSignIn }) {
  const [code, setCode] = useState('');
  if (!book.sellerReady) return <><Price book={book} /><p className="muted">{t('This book cannot be bought yet. The instructor has not added a WhatsApp number.')}</p></>;
  return (
    <>
      <Price book={sale.shown} />
      <button className="btn btn-primary btn-lg btn-block" disabled={sale.busy} onClick={sale.buy}><MessageCircle size={17} aria-hidden="true" /> {t('Buy')}</button>
      <p className="muted small">{t('Opens WhatsApp. You agree on the payment with the instructor, who then sends you a code for the book.')}</p>
      {!user ? <button className="link sale-signin" onClick={onSignIn}>{t('Have a code? Sign in to use it')}</button>
        : sale.quote ? (
          <p className="sale-code"><span>{t('Code')} <code>{sale.quote.code}</code></span><button className="link" onClick={sale.clear}>{t('Remove')}</button></p>
        ) : (
          <form className="sale-form" onSubmit={e => { e.preventDefault(); if (code.trim()) sale.apply(code.trim()); }}>
            <label className="field-label" htmlFor="sale-code">{t('Have a code?')}</label>
            <span><input id="sale-code" className="input" dir="ltr" maxLength={40} autoComplete="off" value={code} onChange={e => setCode(e.target.value.toUpperCase())} aria-describedby={sale.error ? 'sale-error' : undefined} />
              <button className="btn" disabled={sale.busy || !code.trim()}>{t('Use code')}</button></span>
            {sale.error && <span id="sale-error" className="field-error" role="alert">{t(sale.error)}</span>}
          </form>
        )}
    </>
  );
}
