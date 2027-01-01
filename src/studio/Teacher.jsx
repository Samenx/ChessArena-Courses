import React, { useEffect, useState } from 'react';
import { BadgeCheck, Circle, CircleCheck, UserRound } from 'lucide-react';
import { api, uploadFile } from '../app/api.js';
import { gettingStarted } from '../commerce/teaching.js';
import { bookReadiness } from '../courses/steps.js';
import { AutoTextarea } from './fields.jsx';
import { WhatsappForm } from './Selling.jsx';
import { t } from '../i18n.js';

/** The instructor's own page details, once for the whole Studio. */
export function useProfile(on) {
  const [profile, setProfile] = useState(null);
  useEffect(() => { if (on) api('/api/instructor/profile').then(setProfile).catch(() => {}); }, [on]);
  return [profile, setProfile];
}

const PREVIEWED = 'chessarena-previewed';
export const markPreviewed = () => { try { localStorage.setItem(PREVIEWED, '1'); } catch { /* no storage */ } };
const wasPreviewed = () => { try { return localStorage.getItem(PREVIEWED) === '1'; } catch { return false; } };

/** What is left before the first book can be published. It ticks itself and goes away when a book is live. */
export function FirstSteps({ books, sales, profile, onNew, onOpen, onArea }) {
  if (!sales || !profile) return null;
  const steps = gettingStarted(books, { whatsapp: sales.whatsapp, hasProfile: Boolean(profile.bio), previewed: wasPreviewed(), readiness: bookReadiness });
  const next = steps.find(step => !step.done);
  if (!next) return null;
  const open = step => {
    if (step.key === 'profile') onArea('profile');
    else if (step.key === 'whatsapp') onArea('selling');
    else if (step.bookId) onOpen(step.bookId);
    else onNew();
  };
  return (
    <section className="panel first-steps" aria-label={t('Your first book')}>
      <header><div><h3>{t('Your first book')}</h3><p className="muted small">{t('{n} of {total} done', { n: steps.filter(s => s.done).length, total: steps.length })}</p></div></header>
      <ol>{steps.map(step => (
        <li key={step.key} className={step.done ? 'is-done' : ''}>
          {step.done ? <CircleCheck size={20} aria-label={t('Done')} /> : <Circle size={20} aria-hidden="true" />}
          <span><b>{t(step.label)}</b>{step === next && <small>{t(step.hint)}</small>}</span>
          {step === next && <button type="button" className="btn btn-sm btn-primary" onClick={() => open(step)}>{step.key === 'lesson' && !step.bookId ? t('Start now') : t('Open it')}</button>}
        </li>
      ))}</ol>
    </section>
  );
}

/** Who the instructor is, as students read it, and the number students write to. */
export function ProfilePanel({ user, profile, onProfile, sales, onSales, notify }) {
  const [form, setForm] = useState(profile);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setForm(old => old || profile); }, [profile]);
  if (!form || !sales) return <div className="loading"><span className="spinner" /></div>;
  const pageUrl = `${window.location.origin}/instructors/${profile.handle}`;
  const set = (key, value) => setForm(old => ({ ...old, [key]: value }));
  const run = async work => { setBusy(true); setError(''); try { await work(); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  const pick = file => file && run(async () => { set('photo', (await uploadFile(file)).url); });
  const save = event => { event.preventDefault(); run(async () => { const next = await api('/api/instructor/profile', { method: 'PUT', body: form }); onProfile(next); setForm(next); notify(t('Saved.')); }); };
  return (
    <div className="stack">
      <form className="panel stack" onSubmit={save}>
        <header><h3>{t('About you')}</h3><p className="muted small">{t('Students read this on the pages of your books. It is added to your new books and to drafts that say nothing about you yet.')}</p></header>
        <div className="teacher-form">
          <div className="teacher-photo">
            <span>{form.photo ? <img src={form.photo} alt={t('Your photo')} /> : <UserRound size={44} aria-hidden="true" />}</span>
            <label className="btn btn-sm">{form.photo ? t('Change the photo') : t('Add a photo')}<input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} /></label>
          </div>
          <div className="stack">
            <p>{t('Name')}: <b dir="auto">{user.name}</b> <span className="muted small">{t('Change it in Account settings.')}</span></p>
            <label className="field"><span className="field-label">{t('Chess title, rating or role')} <i>{t('optional')}</i></span><input className="input" dir="auto" maxLength={120} value={form.title} onChange={e => set('title', e.target.value)} placeholder={t('e.g. FIDE Master, coach at the Amman club')} /></label>
            <div className="field"><label className="field-label" htmlFor="teacher-bio">{t('A few words about you')}</label><AutoTextarea id="teacher-bio" dir="auto" maxLength={3000} rows={4} value={form.bio} onChange={value => set('bio', value)} placeholder={t('Who you teach, for how long, and what your students learn with you.')} /></div>
          </div>
        </div>
        <div className="field"><label className="field-label" htmlFor="teacher-handle">{t('Address of your page')}</label>
          <span className="teacher-address" dir="ltr"><span>{window.location.host}/instructors/</span><input id="teacher-handle" className="input" maxLength={40} spellCheck="false" autoCapitalize="none" value={form.handle || ''} onChange={e => set('handle', e.target.value)} /></span>
          <span className="field-hint">{t('English letters, numbers and dashes. If you change it, the old link stops working.')}</span></div>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div><button className="btn btn-primary" disabled={busy}>{t('Save')}</button></div>
      </form>
      <section className="panel stack">
        <header><h3>{t('Your page')}</h3><p className="muted small">{profile.live ? t('It shows who you are and your published books. Send it to anyone.') : t('It opens when your first book is published.')}</p></header>
        {profile.live && <div className="made-code"><code dir="ltr">{pageUrl}</code><span className="inline-form"><a className="btn btn-sm btn-primary" href={pageUrl} target="_blank" rel="noopener">{t('Open your page')}</a><button type="button" className="btn btn-sm" onClick={() => navigator.clipboard.writeText(pageUrl).then(() => notify(t('Link copied.')), () => notify(t('The link could not be copied. Select it and copy it.')))}>{t('Copy link')}</button></span></div>}
        <p className="small">{profile.verified ? <span className="teacher-verified"><BadgeCheck size={16} aria-hidden="true" /> {t('Verified coach')}</span> : t('We can put “Verified coach” next to your name once we know who you are. Write to us from the Help page. Changing your name removes it.')}</p>
      </section>
      <section className="panel"><WhatsappForm sales={sales} onSaved={onSales} notify={notify} /></section>
    </div>
  );
}
