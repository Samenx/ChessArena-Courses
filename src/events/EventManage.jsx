import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowUp, Copy, Download, PencilLine, Search, UserPlus, UserX } from 'lucide-react';
import { api, enc } from '../app/api.js';
import { t, tn } from '../i18n.js';
import { Dialog, EmptyState } from '../ui/common.jsx';
import useConfirm from '../ui/useConfirm.jsx';
import { FORM_FIELD_LABEL } from './validate.js';
import { dateRange, money } from './format.js';
import { PhaseBadge } from './EventCard.jsx';
import Sticker from './Illustrations.jsx';
import AnswerFields from './AnswerFields.jsx';

const emptyPerson = () => ({ name: '', phone: '', email: '', answers: {} });

/**
 * Add someone by hand: a player who signed up by WhatsApp, phone or at the club. Only the name is
 * needed. The dialog stays open after each person, so a list can be typed in one go.
 */
function AddPersonDialog({ event, mailOn, full, onAdded, onClose, notify }) {
  const [form, setForm] = useState(emptyPerson);
  const [place, setPlace] = useState(full && event.waitlist ? 'waitlisted' : 'confirmed');
  const [paid, setPaid] = useState(false);
  const [tell, setTell] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(0);
  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const paidEvent = Number(event.price) > 0;
  const canEmail = mailOn && event.reviewStatus === 'approved' && form.email.trim();
  const submit = async e => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const row = await api(`/api/chess-events/${enc(event.id)}/registrations`, {
        method: 'POST', body: { ...form, state: place, paid: place === 'confirmed' && paid, notify: Boolean(canEmail && tell) },
      });
      onAdded(row);
      notify(t('{name} added.', { name: row.name }));
      setAdded(n => n + 1);
      setForm(emptyPerson()); setPaid(false);
      e.target.querySelector('input')?.focus();
    } catch (err) {
      setError({ field: err.data?.field, message: err.message });
    } finally { setBusy(false); }
  };
  const fieldError = name => (error?.field === name ? <span className="field-error">{error.message}</span> : null);
  return (
    <Dialog title={t('Add a person')} onClose={onClose}
      footer={<><button className="btn btn-quiet" type="button" onClick={onClose}>{added ? t('Done') : t('Cancel')}</button><button className="btn btn-primary" form="ev-add-person" disabled={busy || !form.name.trim()}><UserPlus size={15} /> {busy ? t('Adding…') : t('Add to the list')}</button></>}>
      <form id="ev-add-person" className="ev-register" onSubmit={submit}>
        <p className="field-hint">{t('For people who signed up by WhatsApp, phone or in person. Only the name is needed.')}</p>
        <label className="field"><span className="field-label">{t('Full name')}</span><input className="input" dir="auto" required maxLength={100} value={form.name} onChange={e => set('name', e.target.value)} />{fieldError('name')}</label>
        <div className="field-row">
          <label className="field"><span className="field-label">{t('Phone')} <i>{t('optional')}</i></span><input className="input" type="tel" dir="ltr" maxLength={40} placeholder="+962 7…" value={form.phone} onChange={e => set('phone', e.target.value)} />{fieldError('phone')}</label>
          <label className="field"><span className="field-label">{t('Email')} <i>{t('optional')}</i></span><input className="input" type="email" dir="ltr" maxLength={254} value={form.email} onChange={e => set('email', e.target.value)} />{fieldError('email')}</label>
        </div>
        <AnswerFields fields={event.formFields} answers={form.answers} onAnswer={(key, value) => setForm(f => ({ ...f, answers: { ...f.answers, [key]: value } }))} fieldError={fieldError} />
        {event.maxParticipants ? (
          <div className="field">
            <span className="field-label">{t('Place')}</span>
            <div className="segmented" role="radiogroup" aria-label={t('Place')}>
              <button type="button" role="radio" aria-checked={place === 'confirmed'} className={place === 'confirmed' ? 'is-on' : ''} onClick={() => setPlace('confirmed')}>{t('Registered')}</button>
              <button type="button" role="radio" aria-checked={place === 'waitlisted'} className={place === 'waitlisted' ? 'is-on' : ''} onClick={() => setPlace('waitlisted')}>{t('Waitlist')}</button>
            </div>
            {full && place === 'confirmed' && <span className="field-hint">{t('All places are taken: raise the maximum in the event settings first, or add them to the waitlist.')}</span>}
            {fieldError('state')}
          </div>
        ) : null}
        {paidEvent && place === 'confirmed' && (
          <label className="check"><input type="checkbox" checked={paid} onChange={e => setPaid(e.target.checked)} /> {t('Already paid the entry fee')}</label>
        )}
        {canEmail && (
          <label className="check"><input type="checkbox" checked={tell} onChange={e => setTell(e.target.checked)} /> {t('Email them a confirmation')}</label>
        )}
        {error && !['name', 'email', 'phone', 'state', ...(event.formFields || [])].includes(error.field) && <p className="field-error" role="alert">{error.message}</p>}
      </form>
    </Dialog>
  );
}

/** The organizer's desk: who is coming, who paid, who arrived, and the waitlist. */
export default function EventManage({ slug, mailOn = false, go, notify, openEvent, openEdit, setTitle }) {
  const [event, setEvent] = useState(null);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [show, setShow] = useState('all');
  const [adding, setAdding] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  const load = async () => {
    try {
      const e = await api(`/api/chess-events/${enc(slug)}`);
      if (!e.canManage) { setError(t('Only the organizer can see registrations.')); return; }
      setEvent(e); setTitle?.(e.title);
      setRows((await api(`/api/chess-events/${enc(e.id)}/registrations`)).registrations);
    } catch (e) { setError(e.message); }
  };
  useEffect(() => { load(); }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  const active = useMemo(() => (rows || []).filter(r => r.state !== 'cancelled'), [rows]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return active.filter(r => (show === 'all' || (show === 'waitlist' ? r.state === 'waitlisted' : show === 'unpaid' ? r.state === 'confirmed' && !r.paid : r.state === 'confirmed'))
      && (!q || [r.name, r.email, r.phone, ...Object.values(r.answers || {})].some(v => String(v).toLowerCase().includes(q))));
  }, [active, query, show]);

  if (error) return <div className="page"><p className="field-error" role="alert">{error}</p><button className="btn" onClick={() => go('myEvents')}>{t('My events')}</button></div>;
  if (!event || !rows) return <div className="page loading" aria-busy="true"><span className="spinner" /></div>;

  const confirmed = active.filter(r => r.state === 'confirmed');
  const waiting = active.filter(r => r.state === 'waitlisted');
  const paid = confirmed.filter(r => r.paid).length;
  const arrived = confirmed.filter(r => r.checkedIn).length;
  const paidEvent = Number(event.price) > 0;
  const change = async (row, body, message) => {
    try {
      const updated = await api(`/api/chess-events/${enc(event.id)}/registrations/${row.id}`, { method: 'PATCH', body });
      setRows(list => list.map(r => (r.id === row.id ? updated : r)));
      if (message) notify(message);
      if (body.state) load();
    } catch (e) { notify(e.message); }
  };
  const remove = async row => {
    const ok = await confirm({ title: t('Remove {name}?', { name: row.name }), message: t('They lose their place. If someone is on the waitlist, the first person moves up. Let them both know.'), action: t('Remove'), danger: true });
    if (ok) change(row, { state: 'cancelled' }, t('Removed.'));
  };
  const copyEmails = async () => {
    try { await navigator.clipboard.writeText(confirmed.map(r => r.email).filter(Boolean).join(', ')); notify(t('Emails copied.')); } catch { notify(t('Could not copy.')); }
  };
  const extra = event.formFields || [];

  return (
    <div className="page ev-manage">
      {confirmDialog}
      {adding && (
        <AddPersonDialog mailOn={mailOn} event={event} notify={notify} full={Boolean(event.maxParticipants) && confirmed.length >= event.maxParticipants}
          onClose={() => setAdding(false)} onAdded={row => setRows(list => [...list, row])} />
      )}
      <header className="ev-form-head">
        <button className="link-quiet" onClick={() => openEvent(event.slug)}><ArrowLeft size={14} className="flip-rtl" /> {t('Back to the event')}</button>
        <h1 dir="auto">{event.title}</h1>
        <PhaseBadge phase={event.phase} />
        <button className="btn btn-sm" onClick={() => openEdit(event.slug)}><PencilLine size={14} /> {t('Edit event')}</button>
      </header>
      <p className="muted">{dateRange(event)}{paidEvent ? ` · ${money(event.price, event.currency)}` : ''}</p>

      <dl className="ev-stats">
        <div><dt>{t('Registered')}</dt><dd>{confirmed.length}{event.maxParticipants ? <small> / {event.maxParticipants}</small> : null}</dd></div>
        <div><dt>{t('Waitlist')}</dt><dd>{waiting.length}</dd></div>
        {paidEvent && <div><dt>{t('Paid')}</dt><dd>{paid}<small> / {confirmed.length}</small></dd></div>}
        <div><dt>{t('Checked in')}</dt><dd>{arrived}<small> / {confirmed.length}</small></dd></div>
      </dl>

      <div className="ev-manage-bar">
        <div className="segmented ev-manage-tabs" role="tablist">
          {[['all', t('Everyone')], ['confirmed', t('Registered')], ['waitlist', t('Waitlist')], ...(paidEvent ? [['unpaid', t('Not paid')]] : [])].map(([key, label]) => (
            <button key={key} role="tab" aria-selected={show === key} className={show === key ? 'is-on' : ''} onClick={() => setShow(key)}>{label}</button>
          ))}
        </div>
        <label className="ev-search"><Search size={15} aria-hidden="true" /><input className="input" type="search" placeholder={t('Search names, emails, phones')} aria-label={t('Search registrations')} value={query} onChange={e => setQuery(e.target.value)} /></label>
        <span className="ev-manage-tools">
          <button className="btn btn-sm btn-primary" onClick={() => setAdding(true)}><UserPlus size={14} /> {t('Add a person')}</button>
          <button className="btn btn-sm btn-quiet" onClick={copyEmails} disabled={!confirmed.length}><Copy size={14} /> {t('Copy emails')}</button>
          <a className="btn btn-sm" href={`/api/chess-events/${enc(event.id)}/registrations?format=csv`} download><Download size={14} /> {t('Export CSV')}</a>
        </span>
      </div>

      {active.length === 0 ? (
        <EmptyState glyph={<Sticker name="register" size={96} play="loop" />} title={t('No registrations yet')}
          action={<button className="btn btn-primary" onClick={() => setAdding(true)}><UserPlus size={15} /> {t('Add a person')}</button>}>
          {event.joinMode === 'register' ? t('Share the event page: people who register show up here. You can also add people yourself.') : t('Add the people who contact you, so your list stays in one place.')}
        </EmptyState>
      ) : (
        <div className="ev-table-wrap">
          <table className="ev-table">
            <thead>
              <tr>
                <th>#</th><th>{t('Player')}</th><th>{t('Contact')}</th>
                {extra.map(f => <th key={f}>{t(FORM_FIELD_LABEL[f])}</th>)}
                {paidEvent && <th>{t('Paid')}</th>}<th>{t('Arrived')}</th><th><span className="sr-only">{t('Actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map(row => (
                <tr key={row.id} className={row.state === 'waitlisted' ? 'is-waiting' : ''}>
                  <td className="muted">{row.state === 'waitlisted' ? <span className="ev-review is-pending">{t('Waiting #{n}', { n: waiting.indexOf(row) + 1 })}</span> : confirmed.indexOf(row) + 1}</td>
                  <td><b dir="auto">{row.name}</b><small className="muted">{new Date(row.createdAt).toLocaleDateString(document.documentElement.lang || 'en', { day: 'numeric', month: 'short' })}{row.manual ? ` · ${t('added by you')}` : ''}</small></td>
                  <td dir="ltr">{row.email && <a href={`mailto:${row.email}`}>{row.email}</a>}{row.phone && <small><a href={`tel:${row.phone.replace(/[^\d+]/g, '')}`}>{row.phone}</a></small>}{!row.email && !row.phone && <span className="muted">—</span>}</td>
                  {extra.map(f => <td key={f} dir="auto" data-label={t(FORM_FIELD_LABEL[f])} className={row.answers?.[f] ? '' : 'is-blank'}>{row.answers?.[f] ?? ''}</td>)}
                  {paidEvent && <td className="ev-cell-check" data-label={t('Paid')}><input type="checkbox" aria-label={t('Paid')} disabled={row.state !== 'confirmed'} checked={row.paid} onChange={e => change(row, { paid: e.target.checked })} /></td>}
                  <td className="ev-cell-check" data-label={t('Arrived')}><input type="checkbox" aria-label={t('Arrived')} disabled={row.state !== 'confirmed'} checked={row.checkedIn} onChange={e => change(row, { checkedIn: e.target.checked })} /></td>
                  <td className="ev-row-actions">
                    {row.state === 'waitlisted' && <button className="btn btn-sm" onClick={() => change(row, { state: 'confirmed' }, t('{name} has a place now. Let them know.', { name: row.name }))}><ArrowUp size={13} /> {t('Give a place')}</button>}
                    <button className="icon-btn" aria-label={t('Remove {name}', { name: row.name })} title={t('Remove')} onClick={() => remove(row)}><UserX size={15} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length === 0 && <p className="muted ev-table-empty">{t('Nobody matches.')}</p>}
        </div>
      )}
      <p className="field-hint">{tn(confirmed.length, '{n} person is registered.', '{n} people are registered.')} {t('Their details are only for running this event.')}</p>
    </div>
  );
}
