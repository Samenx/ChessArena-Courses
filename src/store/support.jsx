import React, { useState } from 'react';
import { ArrowLeft, Check, LifeBuoy, Mail, MessageCircle, ShieldQuestion } from 'lucide-react';
import { api } from '../app/api.js';
import { t } from '../i18n.js';
import Prose from '../ui/Prose.jsx';
import { Dialog } from '../ui/common.jsx';

export function SupportForm({ kind = 'help', user, clientId, context = '', bookId = null, onSent, compact = false }) {
  const [form, setForm] = useState({ email: '', subject: '', message: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const submit = async event => {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      await api('/api/support', { method: 'POST', body: { kind, ...form, context, bookId, clientId } });
      setSent(true);
      onSent?.();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  if (sent) return <p className="callout callout-good" role="status"><Check size={16} /> {t('Thank you — your message was sent. We will answer you by email.')}</p>;
  return (
    <form className="stack" onSubmit={submit}>
      {!user && <label className="field"><span className="field-label">{t('Your email address')}</span><input className="input" type="email" required dir="ltr" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></label>}
      {!compact && <label className="field"><span className="field-label">{t('Subject')}</span><input className="input" maxLength={180} value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} dir="auto" /></label>}
      <label className="field">
        <span className="field-label">{kind === 'problem' ? t('What went wrong?') : t('How can we help?')}</span>
        <textarea className="input textarea" rows={compact ? 4 : 6} required minLength={5} maxLength={5000} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} dir="auto" placeholder={kind === 'problem' ? t('For example: the exercise does not accept the correct move, or my progress disappeared.') : ''} />
      </label>
      {context && <p className="muted small">{t('We will include where you were')}: {context}</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
      <div><button className="btn btn-primary" disabled={busy}>{busy ? t('Sending…') : t('Send')}</button></div>
    </form>
  );
}

export function ReportDialog({ user, clientId, context, bookId, onClose }) {
  return (
    <Dialog title={t('Report a problem')} onClose={onClose}>
      <p className="muted">{t('Something broken or confusing? Tell us and we will look at it. Your progress is saved to your account.')}</p>
      <SupportForm kind="problem" user={user} clientId={clientId} context={context} bookId={bookId} compact />
    </Dialog>
  );
}

export function HelpPage({ support, user, clientId, go }) {
  const faq = support?.faq || [];
  return (
    <div className="page page-narrow help-page">
      <header className="page-head"><div><h1><LifeBuoy size={26} /> {t('Help and support')}</h1><p className="lede">{t(support?.intro) || t('Answers to common questions, and a direct line to us when you need it.')}</p></div></header>
      <div className="help-contact">
        {support?.email && <div className="panel"><Mail size={18} /><div><b>{t('Email')}</b><span dir="ltr">{support.email}</span></div></div>}
        {support?.whatsapp && <div className="panel"><MessageCircle size={18} /><div><b>{t('WhatsApp')}</b><span dir="ltr">{support.whatsapp}</span></div></div>}
        {support?.hours && <div className="panel"><Check size={18} /><div><b>{t('When we answer')}</b><span>{support.hours}</span></div></div>}
        <div className="panel"><ShieldQuestion size={18} /><div><b>{t('Locked out?')}</b><button className="link" onClick={() => go('recover')}>{t('Recover your account')}</button></div></div>
      </div>
      {faq.length > 0 && (
        <section className="faq">
          <h2>{t('Frequently asked questions')}</h2>
          {faq.map((item, i) => <details key={i} className="faq-item"><summary dir="auto">{t(item.q)}</summary><Prose text={t(item.a)} /></details>)}
        </section>
      )}
      <section className="panel">
        <h2>{t('Send us a message')}</h2>
        <SupportForm kind="help" user={user} clientId={clientId} />
      </section>
    </div>
  );
}

/**
 * How to delete an account: a public page, so it can be linked from the Google Play listing and
 * read by people who can no longer sign in.
 */
export function DeleteAccountPage({ user, go }) {
  return (
    <div className="page page-narrow help-page">
      <header className="page-head"><div><h1>{t('Delete your account')}</h1><p className="lede">{t('You can delete your account yourself at any time, in the app or on the website.')}</p></div></header>
      <section className="panel stack-sm">
        <h2>{t('How to delete it')}</h2>
        <ol className="delete-steps">
          <li>{t('Sign in.')}</li>
          <li>{t('Open Account settings, then Sign-in and security.')}</li>
          <li>{t('Choose Delete my account and confirm with your password. If you sign in with Google, type your email address instead.')}</li>
        </ol>
        <div><button className="btn btn-primary" onClick={() => go(user ? 'account' : 'signin')}>{user ? t('Open account settings') : t('Sign in')}</button></div>
      </section>
      <section className="panel stack-sm">
        <h2>{t('What is deleted')}</h2>
        <p>{t('Your profile, the courses you bought, your progress, notes and badges, your bots and games, your subscription days and your event registrations. Events you organize are cancelled and their players are told. Payment records are kept for our accounts, without your name.')}</p>
      </section>
      <section className="panel stack-sm">
        <h2>{t('Cannot sign in?')}</h2>
        <p>{t('Send us a message from the email address of the account and we will delete it for you.')}</p>
        <div><button className="btn" onClick={() => go('help')}>{t('Help and support')}</button></div>
      </section>
    </div>
  );
}

export function RecoverPage({ go, support, language = 'en' }) {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [emailed, setEmailed] = useState(false);
  const [error, setError] = useState('');
  const submit = async event => {
    event.preventDefault();
    setBusy(true); setError('');
    try { const result = await api('/api/auth/recover', { method: 'POST', body: { email, message, language } }); setEmailed(Boolean(result?.emailed)); setDone(true); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="auth">
      <form className="auth-card" onSubmit={submit}>
        <span className="auth-glyph" aria-hidden="true">♞</span>
        <h1>{t('Recover your account')}</h1>
        {done ? (
          <>
            <p className="callout callout-good" role="status"><Check size={16} /> {emailed ? t('If an account uses this address, we have emailed it a link to choose a new password. The link works for one hour. Check your spam folder too.') : t('If an account uses this address, our team has your request. We will send you a link to choose a new password.')}</p>
            {(support?.email || support?.whatsapp) && <p className="muted small">{t('Urgent? Contact us')}: <span dir="ltr">{support.email || support.whatsapp}</span></p>}
            <button type="button" className="btn btn-block" onClick={() => go('signin')}>{t('Back to sign in')}</button>
          </>
        ) : (
          <>
            <p className="muted">{t('Enter the email address of your account. Your books and progress stay safe while you recover it.')}</p>
            {error && <p className="callout callout-bad" role="alert">{error}</p>}
            <label className="field"><span className="field-label">{t('Email address')}</span><input className="input" type="email" required dir="ltr" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
            <label className="field"><span className="field-label">{t('Anything we should know?')} <i>{t('optional')}</i></span><textarea className="input textarea" rows={2} maxLength={2000} value={message} onChange={e => setMessage(e.target.value)} dir="auto" /></label>
            <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? '…' : t('Request a reset link')}</button>
            <p className="auth-switch"><button type="button" className="link" onClick={() => go('signin')}><ArrowLeft size={13} className="flip-rtl" /> {t('Back to sign in')}</button></p>
          </>
        )}
      </form>
    </div>
  );
}

export function ResetPage({ token, onDone }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async event => {
    event.preventDefault();
    if (password !== confirm) { setError(t('The two passwords do not match.')); return; }
    setBusy(true); setError('');
    try { const result = await api('/api/auth/reset', { method: 'POST', body: { token, password } }); onDone(result.user); } catch (e) { setError(e.message); setBusy(false); }
  };
  return (
    <div className="auth">
      <form className="auth-card" onSubmit={submit}>
        <span className="auth-glyph" aria-hidden="true">♞</span>
        <h1>{t('Choose a new password')}</h1>
        {error && <p className="callout callout-bad" role="alert">{error}</p>}
        <label className="field"><span className="field-label">{t('New password')}</span><input className="input" type="password" required minLength={8} autoComplete="new-password" dir="ltr" value={password} onChange={e => setPassword(e.target.value)} /><span className="field-hint">{t('At least 8 characters')}</span></label>
        <label className="field"><span className="field-label">{t('Repeat the new password')}</span><input className="input" type="password" required minLength={8} autoComplete="new-password" dir="ltr" value={confirm} onChange={e => setConfirm(e.target.value)} /></label>
        <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? '…' : t('Save and sign in')}</button>
      </form>
    </div>
  );
}

