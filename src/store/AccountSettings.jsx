import React, { useEffect, useState } from 'react';
import { Banknote, Bell, Flame, LifeBuoy, LogOut, Shield, ShoppingBag, Trash2, UserRound } from 'lucide-react';
import { api } from '../app/api.js';
import { t } from '../i18n.js';
import Avatar from '../ui/Avatar.jsx';
import { Dialog } from '../ui/common.jsx';
import AvatarEditor from '../ui/AvatarEditor.jsx';
import LearningStats from './LearningStats.jsx';
import { CURRENCIES, RATES_PER_USD } from '../commerce/money.js';
import { usePlay } from '../commerce/playBilling.js';
import { notificationPermission, turnOnNotifications } from '../app/push.js';

const SECTIONS = [
  ['profile', UserRound, 'Profile'],
  ['security', Shield, 'Sign-in and security'],
  ['learning', Flame, 'Learning'],
  ['currency', Banknote, 'Currency'],
  ['notifications', Bell, 'Notifications'],
];

/** One setting: what it is on the start side, its control on the end side. */
function Row({ label, hint, children }) {
  return (
    <div className="acct-row">
      <div className="acct-row-label"><b>{label}</b>{hint && <small>{hint}</small>}</div>
      <div className="acct-row-control">{children}</div>
    </div>
  );
}

function Section({ id, title, hint, children }) {
  return (
    <section id={`settings-${id}`} className="acct-section" aria-labelledby={`settings-${id}-title`}>
      <header><h2 id={`settings-${id}-title`}>{title}</h2>{hint && <p>{hint}</p>}</header>
      {children}
    </section>
  );
}

function NameForm({ user, onUser, notify }) {
  const [name, setName] = useState(user.name || '');
  const [busy, setBusy] = useState(false);
  const clean = name.replace(/\s+/g, ' ').trim();
  const ready = clean.length >= 2 && clean.length <= 100 && clean !== user.name;
  const submit = async event => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    try { const { user: next } = await api('/api/account/name', { method: 'PUT', body: { name: clean } }); onUser?.(next); setName(next.name); notify(t('Your name was saved.')); }
    catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  return (
    <form className="acct-inline" onSubmit={submit}>
      <input className="input" aria-label={t('Name')} autoComplete="name" dir="auto" minLength={2} maxLength={100} value={name} onChange={e => setName(e.target.value)} />
      <button className="btn btn-primary" disabled={busy || !ready}>{busy ? t('Saving…') : t('Save')}</button>
    </form>
  );
}

function PasswordForm({ notify }) {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const mismatch = form.confirm.length > 0 && form.confirm !== form.next;
  const ready = form.current && form.next.length >= 8 && form.confirm === form.next;
  const submit = async event => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    try { await api('/api/auth/password', { method: 'POST', body: { current: form.current, next: form.next } }); setForm({ current: '', next: '', confirm: '' }); notify(t('Your password was changed.')); }
    catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  const type = show ? 'text' : 'password';
  return (
    <form className="acct-form" onSubmit={submit}>
      <label className="field"><span className="field-label">{t('Current password')}</span><input className="input" type={type} autoComplete="current-password" dir="ltr" value={form.current} onChange={e => setForm({ ...form, current: e.target.value })} /></label>
      <label className="field"><span className="field-label">{t('New password')}</span><input className="input" type={type} minLength={8} autoComplete="new-password" dir="ltr" value={form.next} onChange={e => setForm({ ...form, next: e.target.value })} />
        {form.next && form.next.length < 8 && <span className="field-hint">{t('{n} more characters needed.', { n: 8 - form.next.length })}</span>}</label>
      <label className="field"><span className="field-label">{t('Repeat the new password')}</span><input className="input" type={type} autoComplete="new-password" dir="ltr" value={form.confirm} aria-invalid={mismatch} onChange={e => setForm({ ...form, confirm: e.target.value })} />
        {mismatch && <span className="field-error">{t('The two new passwords are different.')}</span>}</label>
      <div className="acct-actions">
        <label className="check"><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} /> {t('Show passwords')}</label>
        <button className="btn btn-primary" disabled={busy || !ready}>{busy ? t('Saving…') : t('Change password')}</button>
      </div>
    </form>
  );
}

/** Deleting the account for good, after the password (or, for Google sign-in, the email address). */
function DeleteAccount({ user, onDeleted, onClose, notify }) {
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const remove = async event => {
    event.preventDefault();
    setBusy(true); setError('');
    try { await api('/api/account', { method: 'DELETE', body: { confirm } }); onDeleted(); }
    catch (e) { setError(e.message); setBusy(false); }
  };
  return (
    <Dialog title={t('Delete your account?')} onClose={onClose} footer={<>
      <button className="btn btn-quiet" type="button" onClick={onClose}>{t('Keep my account')}</button>
      <button className="btn btn-danger" type="submit" form="delete-account" disabled={busy || !confirm}><Trash2 size={15} aria-hidden="true" /> {busy ? t('Deleting…') : t('Delete my account')}</button>
    </>}>
      <form id="delete-account" className="stack-sm" onSubmit={remove}>
        <p>{t('This deletes {email} and everything in it. It cannot be undone.', { email: user.email })}</p>
        <ul className="acct-loss">
          <li>{t('The courses you bought, your progress, notes and badges')}</li>
          <li>{t('Your bots, your games and your subscription days')}</li>
          <li>{t('Your event registrations. Events you organize are cancelled and their players are told.')}</li>
        </ul>
        <label className="field"><span className="field-label">{t('Your password')}</span>
          <input className="input" type="password" autoComplete="current-password" dir="ltr" value={confirm} onChange={e => { setConfirm(e.target.value); setError(''); }} aria-invalid={Boolean(error)} aria-describedby="delete-account-hint" />
          <span className="field-hint" id="delete-account-hint">{t('Signed in with Google? Type your email address instead.')}</span>
          {error && <span className="field-error" role="alert">{t(error)}</span>}
        </label>
      </form>
    </Dialog>
  );
}

/** This device's permission, and the daily reminder (sent to every device that allowed notifications). */
function NotificationSettings({ notify }) {
  const [permission, setPermission] = useState(notificationPermission);
  const [settings, setSettings] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/push/settings').then(setSettings).catch(() => {}); }, []);
  const allow = async daily => {
    setBusy(true);
    try {
      const result = await turnOnNotifications(typeof daily === 'boolean' ? { daily } : {});
      setPermission(result.permission);
      if (result.settings) setSettings(result.settings);
      if (result.permission === 'denied') notify(t('Notifications are blocked. You can allow them in your phone settings.'));
    } catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  const setDaily = async daily => {
    if (daily && permission !== 'granted') { await allow(true); return; }
    setBusy(true);
    try { setSettings(await api('/api/push/settings', { method: 'PUT', body: { daily } })); } catch (e) { notify(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="acct-card">
      <Row label={t('On this device')} hint={t('Needed for the daily reminder and to hear when your bot is ready.')}>
        <div className="acct-value">
          {permission === 'granted' && <span className="acct-pill is-good">{t('Allowed')}</span>}
          {permission === 'default' && <button className="btn" type="button" disabled={busy} onClick={() => allow()}><Bell size={15} aria-hidden="true" /> {t('Allow notifications')}</button>}
          {permission === 'denied' && <span className="acct-pill is-warn">{t('Blocked')}</span>}
          {permission === 'unsupported' && <span className="acct-pill">{t('Not available on this device')}</span>}
        </div>
        {permission === 'denied' && <p className="acct-note">{t('Notifications are blocked. You can allow them in your phone settings.')}</p>}
      </Row>
      <Row label={t('Daily reminder')} hint={t('One notification each evening with your puzzle or your next lesson, skipped on days you already studied. On Sundays, a summary of your week.')}>
        <label className="acct-check">
          <input type="checkbox" checked={Boolean(settings?.daily)} disabled={busy || !settings || permission === 'unsupported' || permission === 'denied'} onChange={e => setDaily(e.target.checked)} />
          {t('Send me a daily reminder')}
        </label>
      </Row>
    </div>
  );
}

/** Account settings: profile, sign-in and learning, one section under another with a menu beside them. */
export default function AccountSettings({ user, go, signOut, notify, onUser, mailOn = false, language = 'en', currency }) {
  const { inApp } = usePlay(); // the Android app has no cart
  const [editingAvatar, setEditingAvatar] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [resent, setResent] = useState(false);
  const [current, setCurrent] = useState('profile');
  const [deleting, setDeleting] = useState(false);

  // The menu follows the section being read.
  useEffect(() => {
    const onScroll = () => {
      // At the end of the page the last section is current, even when it is too short to reach the top.
      const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      let id = SECTIONS[0][0];
      for (const [key] of SECTIONS) {
        const node = document.getElementById(`settings-${key}`);
        if (node && (atEnd || node.getBoundingClientRect().top <= 160)) id = key;
      }
      setCurrent(id);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const jump = id => {
    setCurrent(id);
    document.getElementById(`settings-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const saveAvatar = async avatar => {
    setSavingAvatar(true);
    try { const { user: next } = await api('/api/account/avatar', { method: 'PUT', body: { avatar } }); onUser?.(next); setEditingAvatar(false); notify(t('Avatar saved.')); }
    catch (e) { notify(e.message); } finally { setSavingAvatar(false); }
  };
  const resend = async () => {
    try { await api('/api/auth/verify/resend', { method: 'POST', body: { language } }); setResent(true); notify(t('We sent you a new confirmation email.')); } catch (e) { notify(e.message); }
  };
  const unconfirmed = mailOn && user.emailVerified === false;

  return (
    <div className="page acct-page">
      <header className="acct-head">
        <h1>{t('Account settings')}</h1>
        <p>{t('Manage your profile, how you sign in and your learning goal.')}</p>
      </header>

      <div className="acct-layout">
        <nav className="acct-nav" aria-label={t('Settings')}>
          {SECTIONS.map(([id, Icon, label]) => (
            <button key={id} type="button" className={current === id ? 'is-on' : ''} aria-current={current === id ? 'true' : undefined} onClick={() => jump(id)}>
              <Icon size={16} aria-hidden="true" /> {t(label)}
            </button>
          ))}
          <span className="acct-nav-sep" role="separator" />
          {!inApp && <button type="button" className="acct-nav-extra" onClick={() => go('cart')}><ShoppingBag size={16} aria-hidden="true" /> {t('Cart and orders')}</button>}
          <button type="button" className="acct-nav-extra" onClick={() => go('help')}><LifeBuoy size={16} aria-hidden="true" /> {t('Help and support')}</button>
        </nav>

        <div className="acct-main">
          <Section id="profile" title={t('Profile')} hint={t('How you appear on Chess Arena.')}>
            <div className="acct-card">
              <Row label={t('Avatar')} hint={t('Shown in the top bar and next to your name.')}>
                <div className="acct-avatar">
                  <Avatar avatar={user.avatar} seed={user.id} size={56} />
                  <button className="btn" type="button" onClick={() => setEditingAvatar(true)}>{t('Change avatar')}</button>
                </div>
              </Row>
              <Row label={t('Name')} hint={t('Shown on your account and on the completion badges you earn from now on.')}>
                <NameForm user={user} onUser={onUser} notify={notify} />
              </Row>
              <Row label={t('Email address')} hint={t('You sign in with this address.')}>
                <div className="acct-value">
                  <span dir="ltr">{user.email}</span>
                  {mailOn && <span className={`acct-pill ${unconfirmed ? 'is-warn' : 'is-good'}`}>{unconfirmed ? t('Not confirmed') : t('Confirmed')}</span>}
                </div>
                {unconfirmed && (
                  <p className="acct-note">
                    {t('Confirm your email address so you can always recover your account. Open the link we emailed to {email}.', { email: user.email })}{' '}
                    <button type="button" className="link" onClick={resend} disabled={resent}>{resent ? t('Email sent') : t('Send the email again')}</button>
                  </p>
                )}
              </Row>
              <Row label={t('Account type')}>
                <div className="acct-value"><span className="acct-pill">{t(user.role === 'admin' ? 'Admin' : 'Student')}</span></div>
              </Row>
            </div>
          </Section>

          <Section id="security" title={t('Sign-in and security')} hint={t('Keep your account safe.')}>
            <div className="acct-card">
              <Row label={t('Password')} hint={t('Use at least 8 characters. You stay signed in on this device after changing it.')}>
                <PasswordForm notify={notify} />
              </Row>
              <Row label={t('Sign out')} hint={t('Sign out of Chess Arena on this device.')}>
                <button className="btn" type="button" onClick={signOut}><LogOut size={15} className="flip-rtl" /> {t('Sign out')}</button>
              </Row>
              {user.role !== 'admin' && (
                <Row label={t('Delete account')} hint={t('Deletes your account and everything in it. This cannot be undone.')}>
                  <button className="btn btn-danger-quiet" type="button" onClick={() => setDeleting(true)}><Trash2 size={15} aria-hidden="true" /> {t('Delete my account')}</button>
                </Row>
              )}
            </div>
          </Section>

          <Section id="learning" title={t('Learning')} hint={t('Your streak, your weekly goal and everything you have done so far.')}>
            <LearningStats notify={notify} />
          </Section>

          {currency && (
            <Section id="currency" title={t('Currency')} hint={t('Prices on the site are shown in this currency.')}>
              <Row label={t('Show prices in')} hint={t('Cards are always charged in US dollars, and the amount is shown before you pay.')}>
                <select className="input" aria-label={t('Show prices in')} value={currency.chosen} onChange={e => currency.choose(e.target.value)}>
                  <option value="">{t('Automatic, by my country')}</option>
                  {CURRENCIES.filter(item => RATES_PER_USD[item.code]).map(item => <option key={item.code} value={item.code}>{item.code} · {item.name}</option>)}
                </select>
              </Row>
            </Section>
          )}

          <Section id="notifications" title={t('Notifications')} hint={t('A daily reminder, and a message when your bot is ready.')}>
            <NotificationSettings notify={notify} />
          </Section>
        </div>
      </div>
      {deleting && <DeleteAccount user={user} notify={notify} onClose={() => setDeleting(false)} onDeleted={async () => { setDeleting(false); await signOut(); notify(t('Your account was deleted.')); }} />}
      {editingAvatar && <AvatarEditor value={user.avatar} seed={user.id} onClose={() => setEditingAvatar(false)} onSave={saveAvatar} busy={savingAvatar} />}
    </div>
  );
}
